import type { Auth, User } from 'firebase/auth'

const signup = jest.fn()
const writeSession = jest.fn()
jest.mock('firebase/auth', () => ({
  signInAnonymously: (auth: Auth) => signup(auth),
  getAdditionalUserInfo: () => ({ isNewUser: true }),
}))
jest.mock('@/firebase/firestore', () => ({
  createSession: (uid: string) => writeSession(uid),
}))

function openTab() {
  const listeners = new Set<(user: User | null) => void>()
  const listening = Promise.withResolvers<void>()
  const auth = {
    currentUser: null as User | null,
    authStateReady: async () => {},
    onAuthStateChanged(notify: (user: User | null) => void) {
      listeners.add(notify)
      listening.resolve()
      queueMicrotask(() => {
        if (listeners.has(notify)) notify(auth.currentUser)
      })
      return () => listeners.delete(notify)
    },
  }
  let client!: typeof import('./auth')
  jest.resetModules()
  jest.isolateModules(() => {
    jest.doMock('@/firebase', () => ({ auth }))
    client = jest.requireActual<typeof import('./auth')>('./auth')
  })

  return {
    auth,
    startAnonymousChat: client.startAnonymousChat,
    listening: listening.promise,
    receiveUser(user: User) {
      auth.currentUser = user
      listeners.forEach((notify) => notify(user))
    },
  }
}

test('simultaneous opt-ins use one signup and session when Firebase sync arrives after the lock handoff', async () => {
  const first = openTab()
  const second = openTab()
  const holdSignup = Promise.withResolvers<void>()
  signup.mockImplementation(
    async (auth: ReturnType<typeof openTab>['auth']) => {
      const uid = auth === first.auth ? 'shared-uid' : 'duplicate-uid'
      await holdSignup.promise
      const user = { uid } as User
      if (auth === first.auth) first.receiveUser(user)
      else second.receiveUser(user)
      return { user }
    }
  )
  writeSession.mockResolvedValue(undefined)

  const a = first.startAnonymousChat()
  const b = second.startAnonymousChat()
  holdSignup.resolve()
  const user = await a
  // The waiting tab still has no current user when the signup lock is freed.
  await Promise.race([second.listening, b])
  expect(second.auth.currentUser).toBeNull()
  second.receiveUser(user)
  await expect(b).resolves.toMatchObject({ uid: 'shared-uid' })
  expect(first.auth.currentUser?.uid).toBe('shared-uid')
  expect(second.auth.currentUser?.uid).toBe('shared-uid')
  expect(signup).toHaveBeenCalledTimes(1)
  expect(writeSession).toHaveBeenCalledTimes(1)
  expect(writeSession).toHaveBeenCalledWith('shared-uid')
})
