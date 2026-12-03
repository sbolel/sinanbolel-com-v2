import { startAnonymousChat } from './auth'
import { auth } from '@/firebase'
import {
  getAdditionalUserInfo,
  signInAnonymously,
  type User,
} from 'firebase/auth'
import { createSession } from './firestore'
import { createElement, StrictMode, type PropsWithChildren } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import useFirebaseAuth from '@/hooks/useFirebaseAuth'

jest.mock('firebase/auth', () => ({
  getAdditionalUserInfo: jest.fn(),
  signInAnonymously: jest.fn(),
}))
jest.mock('./firestore', () => ({ createSession: jest.fn() }))

const user = { uid: 'visitor' } as User
const mockSignIn = jest.mocked(signInAnonymously)
const mockSession = jest.mocked(createSession)
const mockReady = jest.mocked(auth.authStateReady)

beforeEach(() => {
  Object.assign(auth, { currentUser: null })
  mockReady.mockResolvedValue(undefined)
  mockSession.mockResolvedValue(undefined)
  mockSignIn.mockImplementation(async () => {
    Object.assign(auth, { currentUser: user })
    return { user, providerId: null, operationType: 'signIn' }
  })
  jest.mocked(getAdditionalUserInfo).mockReturnValue({
    isNewUser: true,
    profile: null,
    providerId: null,
  })
})

test('waits for restored auth and reuses the existing user', async () => {
  let resolveReady!: () => void
  mockReady.mockReturnValue(
    new Promise<void>((resolve) => {
      resolveReady = resolve
    })
  )
  const pending = startAnonymousChat()
  expect(mockSignIn).not.toHaveBeenCalled()
  Object.assign(auth, { currentUser: user })
  resolveReady()
  await expect(pending).resolves.toBe(user)
  expect(mockSignIn).not.toHaveBeenCalled()
  expect(mockSession).not.toHaveBeenCalled()
})

test('skips session bookkeeping when anonymous sign-in returns an existing user', async () => {
  jest.mocked(getAdditionalUserInfo).mockReturnValue({
    isNewUser: false,
    profile: null,
    providerId: null,
  })

  await expect(startAnonymousChat()).resolves.toBe(user)
  expect(mockSession).not.toHaveBeenCalled()
})

test('concurrent initialization shares one anonymous sign-in and session', async () => {
  const first = startAnonymousChat()
  const second = startAnonymousChat()
  expect(first).toBe(second)
  await expect(first).resolves.toBe(user)
  expect(mockSignIn).toHaveBeenCalledTimes(1)
  expect(mockSession).toHaveBeenCalledTimes(1)
  expect(mockSession).toHaveBeenCalledWith('visitor')
})

test('rejected initialization clears the pending promise for retry', async () => {
  mockSignIn.mockRejectedValueOnce({ code: 'auth/network-request-failed' })
  await expect(startAnonymousChat()).rejects.toMatchObject({
    code: 'auth/network-request-failed',
  })
  await expect(startAnonymousChat()).resolves.toBe(user)
  expect(mockSignIn).toHaveBeenCalledTimes(2)
})

test('Strict Mode waits for approval and shares overlapping start requests', async () => {
  jest.mocked(auth.onAuthStateChanged).mockImplementation((notify) => {
    if (typeof notify !== 'function')
      throw new Error('Expected a user callback')
    notify(null)
    return jest.fn()
  })
  const { result } = renderHook(() => useFirebaseAuth(), {
    wrapper: ({ children }: PropsWithChildren) =>
      createElement(StrictMode, null, children),
  })
  expect(mockSignIn).not.toHaveBeenCalled()
  act(() => {
    result.current.startChat()
    result.current.startChat()
  })
  await waitFor(() => expect(result.current.status).toBe('ready'))
  expect(mockSignIn).toHaveBeenCalledTimes(1)
  expect(mockSession).toHaveBeenCalledTimes(1)
})

test('a pending session write does not hold authentication open', async () => {
  mockSession.mockReturnValue(new Promise<void>(() => {}))
  await expect(startAnonymousChat()).resolves.toBe(user)
})

test('a failed session write does not block authentication', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockSession.mockRejectedValueOnce(
    Object.assign(new Error('private diagnostic'), {
      code: 'permission-denied',
    })
  )
  await expect(startAnonymousChat()).resolves.toBe(user)
  await Promise.resolve()
  expect(log).toHaveBeenCalledWith('create-session', 'permission-denied')
  log.mockRestore()
})
