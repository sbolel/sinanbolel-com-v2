import { act, renderHook } from '@testing-library/react'
import type { User } from 'firebase/auth'
import useFirebaseAuth from './useFirebaseAuth'
import { auth } from '@/firebase'
import { startAnonymousChat } from '@/firebase/auth'
import { CHAT_SIGNUP_STORAGE_UNAVAILABLE } from '@/firebase/errors'

jest.mock('@/firebase/auth', () => ({ startAnonymousChat: jest.fn() }))

const connect = jest.mocked(startAnonymousChat)
const visitor = { uid: 'visitor' } as User
const returningVisitor = { uid: 'returning-visitor' } as User
const networkError = { code: 'auth/network-request-failed' }
let notify: (user: User | null) => void
let failRestoration: (error: Error) => void
let unsubscribe: jest.Mock
let logError: jest.SpyInstance

function observeUser(user: User | null) {
  Object.assign(auth, { currentUser: user })
  notify(user)
}

beforeEach(() => {
  logError = jest.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(auth, { currentUser: null })
  unsubscribe = jest.fn()
  jest
    .mocked(auth.onAuthStateChanged)
    .mockImplementation((callback, onError) => {
      if (typeof callback !== 'function')
        throw new Error('Expected a user callback')
      notify = callback
      failRestoration = (error) => onError?.(error)
      return unsubscribe
    })
  connect.mockImplementation(async () => {
    observeUser(visitor)
    return visitor
  })
})

afterEach(() => logError.mockRestore())

test('waits for restored auth and requests consent when Firebase has no user', () => {
  const { result, unmount } = renderHook(() => useFirebaseAuth())

  expect(result.current.status).toBe('initializing')
  expect(connect).not.toHaveBeenCalled()
  act(() => observeUser(null))
  expect(result.current.status).toBe('consent-required')
  expect(connect).not.toHaveBeenCalled()
  unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(1)
})

test('restores the saved user passively and asks for consent again if that user signs out', () => {
  const { result } = renderHook(() => useFirebaseAuth())

  act(() => observeUser(returningVisitor))
  expect(result.current).toMatchObject({
    status: 'ready',
    user: returningVisitor,
  })
  act(() => observeUser(null))
  expect(result.current).toMatchObject({
    status: 'consent-required',
    user: null,
  })
  act(() => result.current.retry())
  expect(connect).not.toHaveBeenCalled()
})

test('reload restarts a permanently failed restore and waits for consent', () => {
  const reload = jest.fn()
  const { result, unmount } = renderHook(() => useFirebaseAuth(reload))
  const failure = new Error('Could not restore authentication')

  act(() => failRestoration(failure))
  expect(result.current.status).toBe('restore-error')
  act(() => result.current.retry())
  expect(reload).toHaveBeenCalledTimes(1)
  act(() => failRestoration(failure))
  expect(result.current.status).toBe('restore-error')
  expect(auth.onAuthStateChanged).toHaveBeenCalledTimes(1)
  expect(connect).not.toHaveBeenCalled()
  unmount()

  const restarted = renderHook(() => useFirebaseAuth(reload))
  expect(auth.onAuthStateChanged).toHaveBeenCalledTimes(2)
  act(() => observeUser(null))
  expect(restarted.result.current.status).toBe('consent-required')
  expect(connect).not.toHaveBeenCalled()
})

test('keeps an approved attempt pending until Firebase signs in', async () => {
  const signup = Promise.withResolvers<User>()
  connect.mockReturnValue(signup.promise)
  const { result } = renderHook(() => useFirebaseAuth())
  act(() => observeUser(null))

  act(() => result.current.startChat())
  expect(result.current.status).toBe('connecting')
  act(() => observeUser(null))
  expect(result.current.status).toBe('connecting')
  await act(async () => {
    observeUser(visitor)
    signup.resolve(visitor)
  })
  expect(result.current).toMatchObject({ status: 'ready', user: visitor })
  expect(connect).toHaveBeenCalledTimes(1)
})

test('storage recovery reloads the page without retrying signup', async () => {
  const reload = jest.fn()
  connect.mockRejectedValueOnce({ code: CHAT_SIGNUP_STORAGE_UNAVAILABLE })
  const { result, unmount } = renderHook(() => useFirebaseAuth(reload))
  act(() => observeUser(null))

  await act(async () => result.current.startChat())
  expect(result.current.error).toBe(CHAT_SIGNUP_STORAGE_UNAVAILABLE)
  act(() => result.current.retry())
  expect(reload).toHaveBeenCalledTimes(1)
  expect(connect).toHaveBeenCalledTimes(1)
  unmount()

  const restarted = renderHook(() => useFirebaseAuth(reload))
  act(() => observeUser(null))
  expect(restarted.result.current.status).toBe('consent-required')
  expect(connect).toHaveBeenCalledTimes(1)
})

test('retries only an approved attempt that failed', async () => {
  connect.mockRejectedValueOnce(networkError)
  const { result } = renderHook(() => useFirebaseAuth())
  act(() => result.current.retry())
  act(() => observeUser(null))
  act(() => result.current.retry())
  expect(connect).not.toHaveBeenCalled()

  await act(async () => result.current.startChat())
  expect(result.current).toMatchObject({
    status: 'error',
    error: networkError.code,
  })
  act(() => observeUser(null))
  expect(result.current.status).toBe('error')
  expect(connect).toHaveBeenCalledTimes(1)

  await act(async () => result.current.retry())
  expect(result.current).toMatchObject({
    status: 'ready',
    user: visitor,
    error: null,
  })
  expect(connect).toHaveBeenCalledTimes(2)
})

test('reuses a Firebase user that appeared before the retry', async () => {
  connect.mockRejectedValueOnce(networkError)
  const { result } = renderHook(() => useFirebaseAuth())
  act(() => observeUser(null))
  await act(async () => result.current.startChat())

  Object.assign(auth, { currentUser: returningVisitor })
  await act(async () => result.current.retry())
  expect(result.current).toMatchObject({
    status: 'ready',
    user: returningVisitor,
  })
  expect(connect).toHaveBeenCalledTimes(1)
})

test('ignores an obsolete attempt failure after the Firebase user changes', async () => {
  const signup = Promise.withResolvers<User>()
  connect.mockReturnValue(signup.promise)
  const { result } = renderHook(() => useFirebaseAuth())
  act(() => observeUser(null))
  act(() => result.current.startChat())
  act(() => observeUser(returningVisitor))

  await act(async () => signup.reject(networkError))
  expect(result.current).toMatchObject({
    status: 'ready',
    user: returningVisitor,
  })
  expect(logError).not.toHaveBeenCalled()
})

test('ignores a late attempt failure after unmount', async () => {
  const signup = Promise.withResolvers<User>()
  connect.mockReturnValue(signup.promise)
  const { result, unmount } = renderHook(() => useFirebaseAuth())
  act(() => observeUser(null))
  act(() => result.current.startChat())

  unmount()
  await act(async () => signup.reject(networkError))
  expect(logError).not.toHaveBeenCalled()
})
