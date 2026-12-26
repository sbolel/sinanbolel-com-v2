import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, Timestamp } from 'firebase/firestore'
import { chromium } from 'playwright'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const projectId = 'demo-sinan-chat-tests'
const apiKey = 'local-browser-regression-fixture'
const idp = 'browser-fixture.auth.us-east-1.amazoncognito.com'
const regionService = 'cognito-idp.us-east-1.amazonaws.com'
const authEmulator = 'http://127.0.0.1:9099'
const firestoreEmulator = 'http://127.0.0.1:8080'
const fileTypes = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.js': 'application/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

let browser
let server
let outDir
let origin

function emulatorPlugin() {
  const firebaseEntry = join(root, 'src/firebase/index.ts')

  return {
    name: 'browser-regression-demo-firebase',
    enforce: 'pre',
    transform(source, id) {
      if (id !== firebaseEntry) return null
      return `${source}
import { connectAuthEmulator, signOut } from 'firebase/auth'
import { collection, connectFirestoreEmulator, getDocsFromServer, query, where } from 'firebase/firestore'
connectAuthEmulator(auth, '${authEmulator}', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)
window.browserRegression = {
  uid: () => auth.currentUser?.uid,
  signOut: () => signOut(auth),
  threads: async () => {
    const chats = await getDocsFromServer(query(collection(db, 'chats'), where('userId', '==', auth.currentUser.uid)))
    return Promise.all(chats.docs.map(async chat =>
      (await getDocsFromServer(collection(chat.ref, 'messages'))).docs.map(message => message.data().body)
    ))
  },
}
`
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace(
          'connect-src ',
          `connect-src ${authEmulator} ${firestoreEmulator} `
        )
      },
    },
  }
}

before(async () => {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099')
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080')
  outDir = await mkdtemp(join(tmpdir(), 'site-browser-regression-'))
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, origin).pathname
    const buildRoot =
      request.headers['x-fixture-build'] === 'public-only'
        ? join(outDir, 'public-only')
        : outDir
    const asset = pathname.startsWith('/assets/') || !!extname(pathname)
    const file = asset
      ? resolve(buildRoot, `.${pathname}`)
      : join(buildRoot, 'index.html')
    try {
      assert.ok(file.startsWith(buildRoot + sep))
      const body = await readFile(file)
      response.writeHead(200, {
        'Content-Type': fileTypes[extname(file)] || 'application/octet-stream',
      })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = `http://127.0.0.1:${server.address().port}`
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('VITE_')) delete process.env[key]
  }
  Object.assign(process.env, {
    NODE_ENV: 'production',
    VITE_AWS_REGION: 'us-east-1',
    VITE_COGNITO_DOMAIN: idp,
    VITE_COGNITO_REDIRECT_SIGN_IN: `${origin}/auth/login`,
    VITE_COGNITO_REDIRECT_SIGN_OUT: `${origin}/auth/login`,
    VITE_FIREBASE_API_KEY: apiKey,
    VITE_FIREBASE_FIRESTORE_CHAT: '(default)',
    VITE_FIREBASE_PROJECT_ID: projectId,
    VITE_IDP_ENABLED: 'true',
    VITE_USER_POOL_CLIENT_ID: '12345678901234567890123456',
    VITE_USER_POOL_ID: 'us-east-1_ReviewPool',
  })
  await build({
    root,
    configFile: join(root, 'vite.config.ts'),
    mode: 'production',
    build: { outDir, emptyOutDir: false },
    plugins: [emulatorPlugin()],
  })
  browser = await chromium.launch(
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : { channel: 'chrome' }
  )
})

after(async () => {
  if (server?.listening) {
    server.closeAllConnections()
    await new Promise((resolveClose) => server.close(resolveClose))
  }
  await browser?.close()
  if (outDir) await rm(outDir, { recursive: true, force: true })
})

async function newContext(t, options = {}) {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    ...options,
  })
  context.setDefaultTimeout(12000)
  t.after(() => context.close())
  const local = new Set([origin, authEmulator, firestoreEmulator])
  await context.route('**/*', (route) =>
    local.has(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort('blockedbyclient')
  )
  return context
}

const openChat = (page) =>
  page.getByRole('button', { name: 'open chat' }).click()
const composer = (page) => page.getByRole('textbox', { name: 'Message input' })
const send = (page) =>
  page.getByRole('button', { name: 'send message' }).click()
const sent = (page) =>
  page
    .getByRole('status')
    .filter({ hasText: 'Your message has been sent' })
    .waitFor()

test(
  'passive and declined chat do not connect, and concurrent opt-ins and sends share one conversation',
  { timeout: 45000 },
  async (t) => {
    const context = await newContext(t)
    const first = await context.newPage()
    const second = await context.newPage()
    let signups = 0
    let firestoreRequests = 0
    const accepted = Promise.withResolvers()
    context.on('request', (request) => {
      if (new URL(request.url()).origin === firestoreEmulator)
        firestoreRequests++
    })
    await context.route(
      (url) =>
        url.origin === authEmulator &&
        url.pathname.endsWith('/accounts:signUp'),
      async (route) => {
        if (route.request().method() === 'POST') {
          signups++
          await accepted.promise
        }
        await route.continue()
      }
    )

    await Promise.all([first.goto(origin), second.goto(origin)])
    assert.equal(signups, 0)
    assert.equal(firestoreRequests, 0)
    await openChat(first)
    await first.getByRole('button', { name: 'Start chat' }).waitFor()
    await first.keyboard.press('Escape')
    await first.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.equal(signups, 0)
    assert.equal(firestoreRequests, 0)

    await Promise.all([openChat(first), openChat(second)])
    try {
      await Promise.all(
        [first, second].map((page) =>
          page.getByRole('button', { name: 'Start chat' }).click()
        )
      )
    } finally {
      accepted.resolve()
    }
    await Promise.all([composer(first).waitFor(), composer(second).waitFor()])
    assert.equal(signups, 1)
    const uid = await first.evaluate(() => window.browserRegression.uid())
    assert.ok(uid)
    assert.equal(
      await second.evaluate(() => window.browserRegression.uid()),
      uid
    )

    const plainText = 'Compare <filename> with &copy;\nthen continue.'
    await Promise.all([
      composer(first).fill(plainText),
      composer(second).fill('Another tab'),
    ])
    await Promise.all([send(first), send(second)])
    await Promise.all([sent(first), sent(second)])
    const threads = await first.evaluate(() =>
      window.browserRegression.threads()
    )
    assert.equal(threads.length, 1)
    assert.deepEqual(threads[0].sort(), ['Another tab', plainText].sort())

    await first.reload()
    await openChat(first)
    await first.getByText('Another tab', { exact: true }).waitFor()
    assert.equal(
      await first.evaluate(() => window.browserRegression.uid()),
      uid
    )
    assert.equal(signups, 1)

    const pendingText = 'Confirm delivery after closing the dialog'
    const releaseCommit = Promise.withResolvers()
    const pendingCommit = (url) =>
      url.origin === firestoreEmulator && url.pathname.endsWith(':commit')
    await context.route(pendingCommit, async (route) => {
      if (route.request().postData()?.includes(pendingText)) {
        const response = await route.fetch({ maxRedirects: 0 })
        await releaseCommit.promise
        await route.fulfill({ response })
      } else {
        await route.continue()
      }
    })
    try {
      await composer(first).fill(pendingText)
      const commitRequest = first.waitForRequest(
        (request) =>
          pendingCommit(new URL(request.url())) &&
          !!request.postData()?.includes(pendingText)
      )
      await send(first)
      await commitRequest
      await first.getByRole('button', { name: 'Close chat dialog' }).click()
      await first.getByRole('dialog').waitFor({ state: 'hidden' })
      await openChat(first)
      await first
        .getByRole('status')
        .filter({ hasText: 'Sending your message' })
        .waitFor()
      assert.equal(
        await first.getByRole('button', { name: 'send message' }).isDisabled(),
        true
      )
    } finally {
      releaseCommit.resolve()
    }
    await sent(first)
    assert.equal(
      (await first.evaluate(() => window.browserRegression.threads()))
        .flat()
        .filter((message) => message === pendingText).length,
      1
    )

    await composer(first).fill('Draft for the previous Firebase identity')
    await first.evaluate(() => window.browserRegression.signOut())
    const optIn = first.getByRole('button', { name: 'Start chat' })
    await optIn.waitFor()
    assert.equal(await composer(first).count(), 0)
    await first.evaluate(() => localStorage.removeItem('sinan-chat-signup-v1'))
    await optIn.click()
    await composer(first).waitFor()
    assert.notEqual(
      await first.evaluate(() => window.browserRegression.uid()),
      uid
    )
    assert.equal(await composer(first).inputValue(), '')
  }
)

test(
  'unavailable IndexedDB keeps anonymous signup off the network',
  { timeout: 45000 },
  async (t) => {
    const context = await newContext(t)
    await context.addInitScript(() => {
      const open = IDBFactory.prototype.open
      IDBFactory.prototype.open = function (name, ...options) {
        if (name === 'firebaseLocalStorageDb') {
          throw new DOMException(
            'Fixture blocked Firebase storage',
            'SecurityError'
          )
        }
        return open.call(this, name, ...options)
      }
    })
    let signups = 0
    context.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/accounts:signUp'))
        signups++
    })
    const page = await context.newPage()
    await page.goto(origin)
    await openChat(page)
    await page.getByRole('button', { name: 'Start chat' }).click()
    await page
      .getByRole('alert')
      .filter({ hasText: /needs browser storage/i })
      .waitFor()
    assert.equal(signups, 0)
    assert.equal(await composer(page).count(), 0)
    assert.equal(
      await page.evaluate(() => localStorage.getItem('sinan-chat-signup-v1')),
      null
    )
  }
)

test(
  'an aborted credential commit never enables chat or retries anonymous signup',
  { timeout: 45000 },
  async (t) => {
    const context = await newContext(t)
    await context.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (data, ...keys) {
        const request = put.call(this, data, ...keys)
        if (
          this.name === 'firebaseLocalStorage' &&
          data?.fbase_key?.startsWith('firebase:authUser:') &&
          data.value?.uid
        ) {
          request.addEventListener('success', () => this.transaction.abort(), {
            once: true,
          })
        }
        return request
      }
    })
    let signups = 0
    let firestoreRequests = 0
    context.on('request', (request) => {
      const url = new URL(request.url())
      if (url.pathname.endsWith('/accounts:signUp')) signups++
      if (url.origin === firestoreEmulator) firestoreRequests++
    })
    const page = await context.newPage()
    await page.goto(origin)
    await openChat(page)
    await page.getByRole('button', { name: 'Start chat' }).click()
    const storageError = page
      .getByRole('alert')
      .filter({ hasText: /could not confirm your saved identity/i })
    await storageError.waitFor()
    assert.equal(signups, 1)
    assert.equal(firestoreRequests, 0)
    assert.equal(await composer(page).count(), 0)

    await page.reload()
    await openChat(page)
    await page.getByRole('button', { name: 'Start chat' }).click()
    await storageError.waitFor()
    assert.equal(signups, 1)
    assert.equal(firestoreRequests, 0)
    assert.equal(await composer(page).count(), 0)
  }
)

function fixtureTokens(scope) {
  const issuedAt = Math.floor(Date.now() / 1000)
  const claims = {
    sub: 'browser-regression-user',
    username: 'fixture-user',
    preferred_username: 'Fixture Visitor',
    email: 'fixture@example.test',
    iat: issuedAt,
    exp: issuedAt + 3600,
  }
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'RS256' })
  const token = (type, extra = {}) =>
    `${header}.${encode({ ...claims, token_use: type, ...extra })}.local-fixture`
  return {
    AccessToken: token('access', { scope }),
    IdToken: token('id'),
    RefreshToken: 'local-fixture',
    ExpiresIn: 3600,
    TokenType: 'Bearer',
  }
}

async function stubCognito(
  context,
  behavior,
  scope = 'aws.cognito.signin.user.admin'
) {
  const tokens = fixtureTokens(scope)
  await context.route(
    (url) => url.hostname === regionService,
    async (route) => {
      const request = route.request()
      const cors = {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers':
          request.headers()['access-control-request-headers'] || '*',
      }
      if (request.method() === 'OPTIONS') {
        return route.fulfill({ headers: cors, status: 204 })
      }
      const target = request.headers()['x-amz-target']?.split('.').at(-1)
      if (target === 'GetUser') {
        behavior.getUserCalls = (behavior.getUserCalls ?? 0) + 1
        await behavior.waitForAttributes
        return route.fulfill({
          headers: cors,
          json: {
            Username: 'fixture-user',
            UserAttributes: [
              { Name: 'preferred_username', Value: 'Fixture Visitor' },
            ],
          },
        })
      }
      if (behavior.reject && target === 'InitiateAuth') {
        return route.fulfill({
          headers: cors,
          status: 400,
          json: {
            __type: 'NotAuthorizedException',
            message: 'Fixture rejection',
          },
        })
      }
      if (behavior.challenge && target === 'InitiateAuth') {
        return route.fulfill({
          headers: cors,
          json: {
            Session: 'local-fixture-challenge',
            ...behavior.challenge,
          },
        })
      }
      if (target === 'RespondToAuthChallenge') {
        behavior.response = request.postDataJSON()
      }
      return route.fulfill({
        headers: cors,
        json: { AuthenticationResult: tokens },
      })
    }
  )
  return tokens
}

for (const launcher of ['Home', 'Dashboard']) {
  test(
    `${launcher} chat can send a multiline draft at 568×320 with earlier history`,
    { timeout: 45000 },
    async (t) => {
      const context = await newContext(t, {
        viewport: { width: 568, height: 700 },
      })
      const page = await context.newPage()
      if (launcher === 'Dashboard') {
        await stubCognito(context, {})
        await page.goto(`${origin}/auth/login`)
        await page
          .getByRole('textbox', { name: 'Email' })
          .fill('fixture@example.test')
        await page.getByLabel(/^Password/).fill('fixture-password')
        await page.getByRole('button', { name: /^sign in$/i }).click()
        await page.waitForURL(`${origin}/app`)
      } else {
        await page.goto(origin)
      }

      await openChat(page)
      await page.getByRole('button', { name: 'Start chat' }).click()
      await composer(page).fill('Current conversation')
      await send(page)
      await sent(page)
      const uid = await page.evaluate(() => window.browserRegression.uid())
      const fixture = await initializeTestEnvironment({ projectId })
      t.after(() => fixture.cleanup())
      await fixture.withSecurityRulesDisabled(async (admin) => {
        const db = admin.firestore()
        await setDoc(doc(db, 'chats', `earlier-${uid}`), {
          userId: uid,
          createdAt: Timestamp.fromMillis(0),
        })
      })

      await page.reload()
      await openChat(page)
      const history = page.getByRole('combobox', { name: 'Conversation' })
      await history.waitFor()
      const body = 'Draft line one\nDraft line two\nDraft line three'
      await composer(page).fill(body)
      await composer(page).blur()
      await page.setViewportSize({ width: 568, height: 320 })

      // A real scroll and pointer click exercise reachability. Locator.click()
      // can scroll a clipped ancestor programmatically and miss this regression.
      const picker = await history.boundingBox()
      assert.ok(picker)
      await page.mouse.move(
        picker.x + picker.width / 2,
        picker.y + picker.height / 2
      )
      await page.mouse.wheel(0, 500)
      const target = await page.waitForFunction(
        () => {
          const button = document.querySelector(
            '[role="dialog"] button[aria-label="Send message"]'
          )
          if (!button || button.disabled) return
          const { x, y, width, height } = button.getBoundingClientRect()
          const center = { x: x + width / 2, y: y + height / 2 }
          if (button.contains(document.elementFromPoint(center.x, center.y)))
            return center
        },
        undefined,
        { timeout: 5000 }
      )
      const { x, y } = await target.jsonValue()
      await target.dispose()
      await page.mouse.click(x, y)
      await sent(page)
      const threads = await page.evaluate(() =>
        window.browserRegression.threads()
      )
      const current = threads.find((thread) =>
        thread.includes('Current conversation')
      )
      assert.deepEqual(current?.sort(), ['Current conversation', body].sort())
    }
  )
}

test(
  'password rejection, MFA, dashboard reload, and credential logout work in the built app',
  { timeout: 45000 },
  async (t) => {
    const context = await newContext(t)
    const behavior = { reject: true }
    await stubCognito(context, behavior)
    const page = await context.newPage()
    await page.goto(`${origin}/auth/login`)
    await page
      .getByRole('textbox', { name: 'Email' })
      .fill('fixture@example.test')
    await page.getByLabel(/^Password/).fill('password-fixture')
    const login = page.getByRole('button', { name: /^sign in$/i })
    await login.click()
    await page
      .getByRole('alert')
      .filter({ hasText: /error|sign/i })
      .waitFor()
    assert.equal(new URL(page.url()).pathname, '/auth/login')
    behavior.reject = false
    behavior.challenge = {
      ChallengeName: 'SMS_MFA',
      ChallengeParameters: {
        CODE_DELIVERY_DESTINATION: '***0000',
        CODE_DELIVERY_DELIVERY_MEDIUM: 'SMS',
      },
    }
    await page.getByLabel(/^Password/).fill('password-fixture')
    await login.click()
    await page
      .getByRole('textbox', { name: 'Verification code' })
      .fill('123456')
    const attributes = Promise.withResolvers()
    behavior.waitForAttributes = attributes.promise
    const continueButton = page.getByRole('button', {
      name: 'Continue',
      exact: true,
    })
    await continueButton.click()
    await page
      .getByRole('status')
      .filter({ hasText: 'Loading page…' })
      .waitFor({ state: 'attached' })
    assert.equal(
      await continueButton.evaluate(
        (button) => button === document.activeElement
      ),
      true
    )
    attributes.resolve()
    await page.waitForURL(`${origin}/app`)
    const dashboard = page.getByRole('heading', {
      name: 'Welcome User Fixture Visitor',
    })
    await dashboard.waitFor()
    assert.equal(
      await dashboard.evaluate((heading) => heading === document.activeElement),
      true
    )
    await page.reload()
    assert.equal(new URL(page.url()).pathname, '/app')
    await dashboard.waitFor()

    let firebaseSignups = 0
    context.on('request', (request) => {
      const url = new URL(request.url())
      if (
        url.origin === authEmulator &&
        url.pathname.endsWith('/accounts:signUp')
      ) {
        firebaseSignups++
      }
    })
    await openChat(page)
    const dialog = page.getByRole('dialog', { name: 'Chat with Sinan' })
    await dialog.getByRole('button', { name: 'Start chat' }).waitFor()
    await dialog.getByRole('button', { name: 'Close chat dialog' }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(firebaseSignups, 0)

    await page.getByRole('link', { name: 'Logout' }).click()
    await page.waitForURL(`${origin}/auth/login`)
    const previousGetUserCalls = behavior.getUserCalls
    await page.goto(`${origin}/app`)
    await page.waitForURL(`${origin}/auth/login`)
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
    assert.equal(behavior.getUserCalls, previousGetUserCalls)
  }
)

test('a required password change completes before the dashboard opens at 320 CSS pixels', async (t) => {
  const context = await newContext(t, {
    viewport: { width: 320, height: 540 },
  })
  const behavior = {
    challenge: {
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      ChallengeParameters: {
        requiredAttributes: JSON.stringify(['userAttributes.given_name']),
      },
    },
  }
  await stubCognito(context, behavior)
  const page = await context.newPage()
  await page.goto(`${origin}/auth/login`)
  await page
    .getByRole('textbox', { name: 'Email' })
    .fill('fixture@example.test')
  await page.getByLabel(/^Password/).fill('temporary-fixture-password')
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.getByRole('heading', { name: 'Set a new password' }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/auth/login')
  assert.equal(behavior.getUserCalls ?? 0, 0)

  const nextPassword = 'replacement-fixture-password'
  await page.getByLabel(/^New password/).fill(nextPassword)
  await page.getByRole('textbox', { name: /given name/i }).fill('Fixture')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.waitForURL(`${origin}/app`)
  assert.equal(behavior.response?.ChallengeName, 'NEW_PASSWORD_REQUIRED')
  assert.equal(
    behavior.response?.ChallengeResponses?.NEW_PASSWORD === nextPassword,
    true
  )
  assert.equal(
    behavior.response?.ChallengeResponses?.['userAttributes.given_name'],
    'Fixture'
  )

  const main = page.getByRole('main')
  const skip = page.getByRole('link', { name: 'Skip to main content' })
  await skip.press('Enter')
  assert.equal(
    await main.evaluate((element) => element === document.activeElement),
    true
  )

  const toggle = page.getByRole('button', {
    name: 'Toggle dashboard navigation',
  })
  const dashboardLink = page.getByRole('link', {
    name: 'Dashboard',
    exact: true,
  })
  for (const expanded of ['true', 'false']) {
    assert.equal(await toggle.getAttribute('aria-expanded'), expanded)
    for (const control of [toggle, dashboardLink]) {
      const box = await control.boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= 320)
    }
    await toggle.press('Enter')
  }
  await dashboardLink.press('Escape')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(
    await toggle.evaluate((element) => element === document.activeElement),
    true
  )
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320
  )
})

test(
  'the built CSP permits the configured Cognito token exchange and managed logout',
  { timeout: 45000 },
  async (t) => {
    const context = await newContext(t)
    const tokens = await stubCognito(context, {}, 'openid email profile')
    const tokenRequest = Promise.withResolvers()
    const logoutRequest = Promise.withResolvers()
    await context.route(
      (url) => url.hostname === idp,
      async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === '/oauth2/authorize') {
          const callback = new URL(url.searchParams.get('redirect_uri'))
          assert.equal(callback.origin, origin)
          callback.searchParams.set('code', 'local-fixture')
          callback.searchParams.set('state', url.searchParams.get('state'))
          return route.fulfill({
            status: 302,
            headers: { location: callback.href },
          })
        }
        if (url.pathname === '/logout') {
          const callback = url.searchParams.get('logout_uri')
          assert.equal(callback, `${origin}/auth/login`)
          await route.fulfill({
            status: 302,
            headers: { location: callback },
          })
          logoutRequest.resolve()
          return
        }
        assert.equal(url.pathname, '/oauth2/token')
        await route.fulfill({
          headers: { 'access-control-allow-origin': origin },
          json: {
            access_token: tokens.AccessToken,
            id_token: tokens.IdToken,
            refresh_token: tokens.RefreshToken,
            token_type: 'Bearer',
          },
        })
        tokenRequest.resolve()
      }
    )
    const page = await context.newPage()
    await page.goto(`${origin}/auth/login`)
    await page.getByRole('button', { name: /login with idp/i }).click()
    await tokenRequest.promise
    await page.waitForURL(`${origin}/app`)
    await page.getByText('Fixture Visitor', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Logout' }).click()
    await logoutRequest.promise
    await page.waitForURL(`${origin}/auth/login`)
    await page.goto(`${origin}/app`)
    await page.waitForURL(`${origin}/auth/login`)
  }
)

test('the Cognito error callback shows safe feedback and preserves a retry', async (t) => {
  const context = await newContext(t)
  const confidentialDetail = 'Fixture provider detail'
  let attempts = 0
  await context.route(
    (url) => url.hostname === idp && url.pathname === '/oauth2/authorize',
    (route) => {
      attempts++
      const url = new URL(route.request().url())
      const callback = new URL(url.searchParams.get('redirect_uri'))
      assert.equal(callback.origin, origin)
      callback.searchParams.set('error', 'access_denied')
      callback.searchParams.set('error_description', confidentialDetail)
      callback.searchParams.set('state', url.searchParams.get('state'))
      return route.fulfill({
        status: 302,
        headers: { location: callback.href },
      })
    }
  )
  const page = await context.newPage()
  await page.goto(`${origin}/auth/login`)
  const idpButton = page.getByRole('button', { name: /login with idp/i })
  const feedback = page.getByRole('alert').filter({
    hasText: 'There was an error with the identity provider. Please try again.',
  })
  await idpButton.click()
  await feedback.waitFor()
  assert.equal(page.url(), `${origin}/auth/login`)
  assert.equal(await page.getByText(confidentialDetail).count(), 0)
  await idpButton.click()
  await feedback.waitFor()
  assert.equal(attempts, 2)
})

async function verifyPublicKeyboard(t, viewport) {
  const context = await newContext(t, { viewport })
  const page = await context.newPage()
  await page.goto(origin)
  const names = ['Resume', 'LinkedIn', 'GitHub', 'Stack Overflow']
  for (const name of names) {
    const link = page.getByRole('link', { name, exact: true })
    await link.waitFor()
    const box = await link.boundingBox()
    assert.ok(
      box && box.x >= 0 && box.x + box.width <= viewport.width,
      `${name} must fit`
    )
    await page.keyboard.press('Tab')
    assert.deepEqual(
      await link.evaluate((element) => ({
        focused: element === document.activeElement,
        visibleOutline:
          getComputedStyle(element).outlineStyle === 'solid' &&
          parseFloat(getComputedStyle(element).outlineWidth) >= 2,
      })),
      { focused: true, visibleOutline: true }
    )
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    viewport.width
  )
  for (const name of names.slice(0, -1).reverse()) {
    await page.keyboard.press('Shift+Tab')
    const link = page.getByRole('link', { name, exact: true })
    assert.equal(
      await link.evaluate((element) => element === document.activeElement),
      true
    )
  }
}

test('public contact links fit and support visible keyboard focus at 320 CSS pixels and in short landscape', async (t) => {
  await verifyPublicKeyboard(t, { width: 320, height: 540 })
  await verifyPublicKeyboard(t, { width: 568, height: 240 })
})

test('a production build without either backend keeps the public site and recovery routes usable', async (t) => {
  const configuredEnv = Object.entries(process.env).filter(([key]) =>
    key.startsWith('VITE_')
  )
  try {
    for (const [key] of configuredEnv) delete process.env[key]
    await build({
      root,
      configFile: join(root, 'vite.config.ts'),
      mode: 'production',
      build: { outDir: join(outDir, 'public-only'), emptyOutDir: false },
    })
  } finally {
    Object.assign(process.env, Object.fromEntries(configuredEnv))
  }

  const context = await newContext(t, {
    extraHTTPHeaders: { 'x-fixture-build': 'public-only' },
  })
  const externalRequests = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== origin && /^https?:$/.test(url.protocol)) {
      externalRequests.push(url.origin)
    }
  })
  const page = await context.newPage()
  await page.goto(origin)
  await page
    .getByRole('heading', { name: 'Sinan Bolel', exact: true })
    .waitFor()
  await openChat(page)
  const dialog = page.getByRole('dialog', { name: 'Chat with Sinan' })
  await dialog
    .getByRole('alert')
    .filter({ hasText: 'Chat is unavailable' })
    .waitFor()
  await dialog.getByRole('button', { name: 'Close chat dialog' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/app`)
  await page.waitForURL(`${origin}/auth/login`)
  await page.getByText('Sign-in is unavailable.').waitFor()
  await page.getByRole('link', { name: 'Back to home' }).click()
  await page
    .getByRole('heading', { name: 'Sinan Bolel', exact: true })
    .waitFor()
  assert.deepEqual(externalRequests, [])
})
