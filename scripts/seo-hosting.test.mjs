import assert from 'node:assert/strict'
import { test } from 'node:test'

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

const routes = {
  '/app': 'noindex',
  '/app/nested': 'noindex',
  '/auth/login': 'noindex',
  '/auth/logout': 'noindex',
  '/AUTH/login': 'noindex',
  '/404': 'noindex',
  '/': null,
  '/author': null,
  '/robots.txt': null,
  '/sitemap.xml': null,
  '/sinan-bolel-resume.pdf': null,
  '/sinan-bolel-social.jpg': null,
}

for (const [path, expectedHeader] of Object.entries(routes)) {
  test(`Hosting response for ${path} has X-Robots-Tag ${expectedHeader ?? 'absent'}`, async () => {
    const response = await fetch(new URL(path, origin), {
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    })
    await response.body?.cancel()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('x-robots-tag'), expectedHeader)
  })
}
