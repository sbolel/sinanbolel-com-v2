import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import type { User } from 'firebase/auth'
import { auth } from '@/firebase'
import useFirebaseAuth from './useFirebaseAuth'
import {
  confirmRestoredChatUser,
  currentChatSignup,
  startAnonymousChat,
} from '@/firebase/auth'

let mockUser: Pick<User, 'uid'> | null
let mockObserve: () => void
let mockRestoreError: (error: Error) => void
const mockUnsubscribe = jest.fn()

jest.mock('@/firebase/auth', () => ({
  restoredChatUser: () => mockUser,
  confirmRestoredChatUser: jest.fn(async () => mockUser),
  startAnonymousChat: jest.fn(),
  currentChatSignup: jest.fn(),
}))

beforeEach(() => {
  mockUser = null
  Object.assign(auth, { currentUser: null })
  jest
    .mocked(confirmRestoredChatUser)
    .mockImplementation(async () => mockUser as User | null)
  jest
    .mocked(auth.onAuthStateChanged)
    .mockImplementation((callback, onError) => {
      mockObserve = callback as () => void
      mockRestoreError = onError as (error: Error) => void
      return mockUnsubscribe
    })
})

test('restores an existing user without creating a new account', async () => {
  const { result, unmount } = renderHook(useFirebaseAuth)
  expect(result.current.status).toBe('initializing')
  mockUser = { uid: 'existing' }
  await act(async () => mockObserve())
  expect(result.current).toMatchObject({ status: 'ready', user: mockUser })
  expect(startAnonymousChat).not.toHaveBeenCalled()
  unmount()
  expect(mockUnsubscribe).toHaveBeenCalled()
})

test('consent is required for a new user and temporary SDK users cannot make chat ready', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  let reject!: (error: unknown) => void
  jest.mocked(startAnonymousChat).mockReturnValueOnce(
    new Promise((_resolve, failed) => {
      reject = failed
    })
  )
  mockUser = null
  const { result } = renderHook(useFirebaseAuth)
  await act(async () => mockObserve())
  expect(result.current.status).toBe('consent')
  expect(startAnonymousChat).not.toHaveBeenCalled()
  act(() => result.current.connect())
  expect(result.current.status).toBe('connecting')
  await act(async () => mockObserve())
  expect(result.current.status).toBe('connecting')
  await act(async () => reject({ code: 'chat/signup-unconfirmed' }))
  expect(result.current).toMatchObject({ status: 'error', user: null })
  jest.restoreAllMocks()
})

test('a dialog reopened during signup observes the existing attempt', async () => {
  let complete!: (user: User) => void
  const pending = new Promise<User>((resolve) => {
    complete = resolve
  })
  jest.mocked(currentChatSignup).mockReturnValue(pending)
  mockUser = null
  const { result } = renderHook(useFirebaseAuth)
  expect(result.current.status).toBe('connecting')
  await act(async () => mockObserve())
  expect(result.current.status).toBe('connecting')
  mockUser = { uid: 'persisted' }
  await act(async () => complete(mockUser as User))
  expect(result.current).toMatchObject({ user: mockUser, status: 'ready' })
  expect(startAnonymousChat).not.toHaveBeenCalled()
})

test('pauses on a failed Firebase startup without allowing an anonymous retry', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const { result } = renderHook(useFirebaseAuth, { wrapper: StrictMode })
    act(() =>
      mockRestoreError(new Error('Firebase Auth initialization failed'))
    )
    expect(result.current).toMatchObject({
      status: 'restore-error',
      user: null,
    })
    act(() => result.current.connect())
    expect(startAnonymousChat).not.toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

test('coalesces explicit connect calls and asks for consent after sign-out', async () => {
  const signup = Promise.withResolvers<User>()
  jest.mocked(startAnonymousChat).mockReturnValue(signup.promise)
  const { result } = renderHook(useFirebaseAuth, { wrapper: StrictMode })
  await act(async () => mockObserve())
  act(() => {
    result.current.connect()
    result.current.connect()
  })
  expect(startAnonymousChat).toHaveBeenCalledTimes(1)
  mockUser = { uid: 'persisted' }
  await act(async () => signup.resolve(mockUser as User))
  expect(result.current).toMatchObject({ status: 'ready', user: mockUser })

  mockUser = null
  await act(async () => mockObserve())
  expect(result.current).toMatchObject({ status: 'consent', user: null })
  expect(startAnonymousChat).toHaveBeenCalledTimes(1)
})

test('ignores obsolete signup rejection after an observed identity and after unmount', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  try {
    for (const change of ['supersede', 'unmount']) {
      mockUser = null
      const signup = Promise.withResolvers<User>()
      jest.mocked(startAnonymousChat).mockReturnValueOnce(signup.promise)
      const { result, unmount } = renderHook(useFirebaseAuth)
      await act(async () => mockObserve())
      act(() => result.current.connect())
      if (change === 'supersede') {
        mockUser = { uid: 'peer-uid' }
        await act(async () => mockObserve())
      } else {
        unmount()
      }
      await act(async () => signup.reject({ code: 'chat/signup-unconfirmed' }))
      if (change === 'supersede') {
        expect(result.current).toMatchObject({
          status: 'ready',
          user: mockUser,
        })
        unmount()
      }
    }
    expect(log).not.toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

test('hides the old conversation while confirming a replacement UID and ignores stale confirmation', async () => {
  const { result } = renderHook(useFirebaseAuth)
  mockUser = { uid: 'previous' }
  Object.assign(auth, { currentUser: mockUser })
  await act(async () => mockObserve())
  expect(result.current).toMatchObject({ status: 'ready', user: mockUser })

  const delayed = Promise.withResolvers<User | null>()
  jest.mocked(confirmRestoredChatUser).mockReturnValueOnce(delayed.promise)
  Object.assign(auth, { currentUser: { uid: 'candidate' } })
  act(mockObserve)
  expect(result.current).toMatchObject({ status: 'initializing', user: null })

  mockUser = { uid: 'replacement' }
  Object.assign(auth, { currentUser: mockUser })
  await act(async () => mockObserve())
  await act(async () => delayed.resolve({ uid: 'candidate' } as User))
  expect(result.current).toMatchObject({ status: 'ready', user: mockUser })
})
