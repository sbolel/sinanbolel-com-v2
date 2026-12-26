import assert from 'node:assert/strict'
import process from 'node:process'
import { test } from 'node:test'
import { loadEnv } from 'vite'
import { normalizeCognitoDomain } from '../src/utils/normalizeCognitoDomain.ts'

const hub = process.env.FIREBASE_EMULATOR_HUB
assert(hub, 'Run this test through the Firebase emulator suite')

const hubResponse = await fetch(`http://${hub}/emulators`, {
  signal: AbortSignal.timeout(5000),
})
assert.equal(hubResponse.status, 200, 'Firebase emulator hub response')
const { hosting } = await hubResponse.json()
assert(hosting, 'Firebase Hosting emulator must be running')
const host = hosting.host.includes(':') ? `[${hosting.host}]` : hosting.host
const origin = `http://${host}:${hosting.port}`

function fetchPath(path) {
  return fetch(new URL(path, origin), {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  })
}

function assertFramingProtection(response) {
  assert.equal(
    response.headers.get('content-security-policy'),
    "frame-ancestors 'none'"
  )
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
}

const appPaths = {
  '/': null,
  '/index.html': null,
  '/app': 'noindex',
  '/auth': 'noindex',
  '/auth/login': 'noindex',
  '/auth/logout': 'noindex',
  '/AUTH/login': 'noindex',
  '/app?code=test-code&state=test-state': 'noindex',
}

const env = loadEnv('production', process.cwd(), 'VITE_')
const managedLogin = normalizeCognitoDomain(env.VITE_COGNITO_DOMAIN ?? '')
const managedLoginOrigin =
  env.VITE_IDP_ENABLED === 'true' && managedLogin
    ? `https://${managedLogin}`
    : undefined

for (const [path, robotsTag] of Object.entries(appPaths)) {
  test(`Hosting serves the app at ${path} with the expected policies`, async () => {
    const response = await fetchPath(path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('x-robots-tag'), robotsTag)
    assertFramingProtection(response)
    const candidate = response.headers.get(
      'content-security-policy-report-only'
    )
    assert(candidate)
    assert.doesNotMatch(candidate, /\b(default|connect)-src\b/)

    const html = await response.text()
    assert.match(html, /<div id="root">/)
    const meta = [
      ...html.matchAll(
        /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/gi
      ),
    ]
    assert.equal(meta.length, 1)
    const policy = meta[0][1].replaceAll('&#39;', "'")
    const connect = policy.match(/\bconnect-src ([^;]+)/)?.[1].split(' ')
    assert(connect, 'Enforcing meta policy declares connect-src')
    assert.match(
      connect[1] ?? '',
      /^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com(?:\.cn)?$/
    )
    const expectedSources = new Set([
      "'self'",
      connect[1],
      'https://firestore.googleapis.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
    ])
    if (managedLoginOrigin) expectedSources.add(managedLoginOrigin)
    assert.deepEqual(connect, [...expectedSources])
  })
}

const missingPaths = [
  '/404',
  '/app/nested',
  '/auth/unknown',
  '/author',
  '/unknown/page',
  '/missing.js',
]

for (const path of missingPaths) {
  test(`Hosting returns the custom HTTP 404 at ${path}`, async () => {
    const response = await fetchPath(path)
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('x-robots-tag'), 'noindex')
    assertFramingProtection(response)
    const html = await response.text()
    assert.match(html, /<h1>Page not found<\/h1>/)
    assert.match(html, /<meta name="robots" content="noindex"/)
    assert.match(html, /<a href="\/">Return to the homepage<\/a>/)
    assert.doesNotMatch(html, /<link rel="canonical"|<div id="root">/)
  })
}

const publicAssets = {
  '/robots.txt': ['text/plain', null],
  '/sitemap.xml': [/(application|text)\/xml/, null],
  '/sinan-bolel-resume.pdf': [
    'application/pdf',
    'no-cache, no-store, must-revalidate',
  ],
  '/sinan-bolel-social.jpg': ['image/jpeg', 'max-age=2592000'],
}

for (const [path, [contentType, cacheControl]] of Object.entries(
  publicAssets
)) {
  test(`Hosting serves the public asset at ${path}`, async () => {
    const response = await fetchPath(path)
    await response.body?.cancel()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('x-robots-tag'), null)
    assert.match(
      response.headers.get('content-type') ?? '',
      new RegExp(contentType)
    )
    if (cacheControl) {
      assert.equal(response.headers.get('cache-control'), cacheControl)
    }
  })
}

const redirects = [
  [['/home'], 'https://sinanbolel.com/', 302],
  [
    ['/git', '/github', '/code', '/url/github'],
    'https://github.com/sbolel',
    302,
  ],
  [
    ['/linkedin', '/li', '/in', '/url/linkedin'],
    'https://www.linkedin.com/in/sinanbolel/',
    302,
  ],
  [
    ['/resume', '/cv', '/url/cv'],
    'https://sinanbolel.com/sinan-bolel-resume.pdf',
    302,
  ],
  [['/resume.pdf'], 'https://sinanbolel.com/sinan-bolel-resume.pdf', 301],
  [
    ['/stackoverflow', '/so', '/url/stackoverflow'],
    'https://stackoverflow.com/users/1526037/sbolel',
    302,
  ],
  [
    ['/cal', '/calendar', '/meet', '/book', '/url/cal'],
    'https://calendly.com/sinanbolel/',
    302,
  ],
  [['/twitter', '/url/twitter'], 'https://twitter.com/sinbols', 302],
]

for (const [paths, destination, status] of redirects) {
  test(`Hosting aliases ${paths.join(', ')} point to ${destination} with or without a trailing slash`, async () => {
    for (const path of paths.flatMap((alias) => [alias, `${alias}/`])) {
      const response = await fetchPath(path)
      await response.body?.cancel()
      assert.equal(response.status, status, path)
      const location = response.headers.get('location')
      assert(location, path)
      assert.equal(
        new URL(location, origin).href,
        new URL(destination, origin).href,
        path
      )
    }
  })
}
