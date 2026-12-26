import { setPersistence, signInAnonymously, signOut } from 'firebase/auth'
import { auth } from '@/firebase'
import {
  confirmRestoredChatUser,
  restoredChatUser,
  startAnonymousChat,
} from './auth'
import { readCommittedChatUid } from './authPersistence'

const claimKey = 'sinan-chat-signup-v1'
const mockAuth = auth as unknown as {
  currentUser: { uid: string } | null
  authStateReady: jest.Mock
  onAuthStateChanged: jest.Mock
}
const lock = jest.fn<Promise<unknown>, [string, () => Promise<unknown>]>()
jest.mock('firebase/auth', () => ({
  indexedDBLocalPersistence: {},
  setPersistence: jest.fn(),
  signInAnonymously: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('./authPersistence')
const mockPersisted = jest.mocked(readCommittedChatUid)

const mockSignIn = jest.mocked(signInAnonymously)

beforeEach(() => {
  jest.clearAllMocks()
  localStorage.clear()
  lock.mockImplementation((_name, callback) => callback())
  mockAuth.currentUser = null
  mockAuth.authStateReady.mockResolvedValue(undefined)
  mockPersisted.mockImplementation(async (_auth, probeWrite) =>
    probeWrite ? null : (mockAuth.currentUser?.uid ?? null)
  )
  mockSignIn.mockImplementation(async () => {
    mockAuth.currentUser = { uid: 'new-user' }
    return { user: mockAuth.currentUser } as Awaited<
      ReturnType<typeof signInAnonymously>
    >
  })
  jest.mocked(setPersistence).mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: lock },
  })
})

afterEach(() => jest.restoreAllMocks())

test('preserves an existing persisted identity without signup storage or a session write', async () => {
  mockAuth.currentUser = { uid: 'returning' }
  await expect(startAnonymousChat()).resolves.toBe(mockAuth.currentUser)
  expect(setPersistence).not.toHaveBeenCalled()
  expect(mockSignIn).not.toHaveBeenCalled()
  expect(localStorage.getItem(claimKey)).toBeNull()
})

test('reserves a nonempty handoff before signup and never grows it to publish a UID', async () => {
  const setItem = jest.spyOn(Storage.prototype, 'setItem')
  mockSignIn.mockImplementationOnce(async () => {
    expect(localStorage.getItem(claimKey)).toBe('claimed')
    setItem.mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    mockAuth.currentUser = { uid: 'durable' }
    return { user: mockAuth.currentUser } as Awaited<
      ReturnType<typeof signInAnonymously>
    >
  })
  const pending = startAnonymousChat()
  expect(startAnonymousChat()).toBe(pending)
  await expect(pending).resolves.toEqual({ uid: 'durable' })
  expect(setItem).toHaveBeenCalledTimes(1)
  expect(mockSignIn).toHaveBeenCalledTimes(1)
})

test('fails before signup if claim storage rejects the reservation', async () => {
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-storage',
  })
  expect(mockSignIn).not.toHaveBeenCalled()
})

test('fails closed with a transient SDK identity and keeps the claim for a peer or reload', async () => {
  mockSignIn.mockImplementationOnce(async () => {
    mockAuth.currentUser = { uid: 'transient' }
    expect(restoredChatUser()).toBeNull()
    throw new DOMException('Full', 'QuotaExceededError')
  })
  jest
    .mocked(signOut)
    .mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-unconfirmed',
  })
  expect(signOut).toHaveBeenCalledTimes(1)
  expect(restoredChatUser()).toBeNull()
  expect(localStorage.getItem(claimKey)).toBe('claimed')

  let observer!: () => void
  mockAuth.onAuthStateChanged.mockImplementationOnce((callback: () => void) => {
    observer = callback
    return jest.fn()
  })
  mockAuth.currentUser = null
  const pending = startAnonymousChat()
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  expect(mockSignIn).toHaveBeenCalledTimes(1)
  mockAuth.currentUser = { uid: 'restored' }
  observer()
  await expect(pending).resolves.toMatchObject({ uid: 'restored' })
})

test('leaves signup retryable if persistence fails before the reservation', async () => {
  jest
    .mocked(setPersistence)
    .mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-storage',
  })
  expect(localStorage.getItem(claimKey)).toBeNull()
  expect(mockSignIn).not.toHaveBeenCalled()
  await expect(startAnonymousChat()).resolves.toMatchObject({ uid: 'new-user' })
})

test('requires working IndexedDB before signup even if the SDK accepted the persistence setting', async () => {
  mockPersisted.mockRejectedValueOnce(
    new DOMException('Denied', 'SecurityError')
  )
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-storage',
  })
  expect(setPersistence).toHaveBeenCalledTimes(1)
  expect(mockPersisted).toHaveBeenCalledWith(auth, true)
  expect(mockSignIn).not.toHaveBeenCalled()
  expect(localStorage.getItem(claimKey)).toBeNull()
})

test('checks the committed credential after a successful SDK result and can recover a later restored copy', async () => {
  mockPersisted.mockResolvedValue(null)
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-unconfirmed',
  })
  expect(mockSignIn).toHaveBeenCalledTimes(1)
  expect(restoredChatUser()).toBeNull()
  expect(localStorage.getItem(claimKey)).toBe('claimed')
  await expect(confirmRestoredChatUser()).rejects.toMatchObject({
    code: 'chat/signup-unconfirmed',
  })

  mockPersisted.mockResolvedValue('new-user')
  await expect(startAnonymousChat()).resolves.toMatchObject({ uid: 'new-user' })
  expect(restoredChatUser()).toMatchObject({ uid: 'new-user' })
  expect(mockSignIn).toHaveBeenCalledTimes(1)
})

test('a peer or fresh page with a claim requires a matching committed credential', async () => {
  mockAuth.currentUser = { uid: 'from-peer' }
  localStorage.setItem(claimKey, 'claimed')
  mockPersisted.mockResolvedValueOnce(null)
  await expect(confirmRestoredChatUser()).rejects.toMatchObject({
    code: 'chat/signup-unconfirmed',
  })
  expect(restoredChatUser()).toBeNull()
  await expect(confirmRestoredChatUser()).resolves.toMatchObject({
    uid: 'from-peer',
  })
  expect(restoredChatUser()).toMatchObject({ uid: 'from-peer' })
  expect(mockSignIn).not.toHaveBeenCalled()
})

test('releases the claim after a definitive provider refusal without a UID', async () => {
  mockSignIn.mockRejectedValueOnce({ code: 'auth/admin-restricted-operation' })
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-rejected',
  })
  expect(localStorage.getItem(claimKey)).toBeNull()
  await expect(startAnonymousChat()).resolves.toMatchObject({ uid: 'new-user' })
  expect(mockSignIn).toHaveBeenCalledTimes(2)
})

test('keeps the claim after a network failure with an unknown signup outcome', async () => {
  mockSignIn.mockRejectedValueOnce({ code: 'auth/network-request-failed' })
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'chat/signup-unconfirmed',
  })
  expect(localStorage.getItem(claimKey)).toBe('claimed')
  expect(restoredChatUser()).toBeNull()
})

test.each(['missing', 'denied'] as const)(
  'leaves auth and local storage untouched when Web Locks are %s',
  async (mode) => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value:
        mode === 'missing'
          ? undefined
          : {
              request: async () => {
                throw new DOMException('Denied', 'SecurityError')
              },
            },
    })
    await expect(startAnonymousChat()).rejects.toMatchObject({
      code: 'chat/signup-lock',
    })
    expect(mockSignIn).not.toHaveBeenCalled()
    expect(setPersistence).not.toHaveBeenCalled()
    expect(localStorage.getItem(claimKey)).toBeNull()
  }
)
