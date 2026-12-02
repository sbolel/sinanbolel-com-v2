import { act, renderHook } from '@testing-library/react'
import useChatMessages from './useChatMessages'
import { onSnapshot } from 'firebase/firestore'
import { useLayoutEffect } from 'react'

jest.mock('firebase/firestore', () => ({
  onSnapshot: jest.fn(),
  query: jest.fn(() => 'query'),
  collection: jest.fn(),
  orderBy: jest.fn(),
}))

let listeners: {
  next: (snapshot: any) => void
  error: (error: unknown) => void
  unsubscribe: jest.Mock
}[]
beforeEach(() => {
  listeners = []
  ;(onSnapshot as jest.Mock).mockImplementation((_query, next, error) => {
    const listener = { next, error, unsubscribe: jest.fn() }
    listeners.push(listener)
    return listener.unsubscribe
  })
})
const snapshot = {
  docs: [{ data: () => ({ body: 'Hello', from: 'visitor' }) }],
}

test('requires both identity and chat, then reports the first snapshot', () => {
  const dispatch = jest.fn()
  const { result, rerender } = renderHook(
    ({ uid, chat }) => useChatMessages(uid, chat, dispatch),
    {
      initialProps: { uid: null as string | null, chat: null as string | null },
    }
  )
  expect(onSnapshot).not.toHaveBeenCalled()
  rerender({ uid: 'visitor', chat: 'chat' })
  expect(result.current.status).toBe('loading')
  act(() => listeners[0].next(snapshot))
  expect(result.current.status).toBe('ready')
  expect(dispatch).toHaveBeenCalledWith({
    type: 'SET_MESSAGES',
    chatId: 'chat',
    payload: [{ body: 'Hello', from: 'visitor' }],
  })
})

test('reports listener errors and retries the subscription', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  const dispatch = jest.fn()
  const { result } = renderHook(() =>
    useChatMessages('visitor', 'chat', dispatch)
  )
  act(() => listeners[0].error({ code: 'permission-denied' }))
  expect(result.current.status).toBe('error')
  act(() => {
    result.current.retry()
    listeners[0].next(snapshot)
    listeners[0].error({ code: 'obsolete' })
  })
  expect(result.current).toMatchObject({ status: 'loading', error: null })
  expect(dispatch).not.toHaveBeenCalled()
  expect(log).toHaveBeenCalledTimes(1)
  expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  act(() => listeners[1].next(snapshot))
  expect(result.current.status).toBe('ready')
  log.mockRestore()
})

test('unsubscribes on identity changes and ignores stale callbacks', () => {
  const dispatch = jest.fn()
  const { result, rerender, unmount } = renderHook(
    ({ uid }) => useChatMessages(uid, 'chat', dispatch),
    { initialProps: { uid: 'old' } }
  )
  rerender({ uid: 'new' })
  expect(listeners[0].unsubscribe).toHaveBeenCalled()
  act(() => listeners[0].next(snapshot))
  act(() => listeners[0].error({ code: 'permission-denied' }))
  expect(dispatch).not.toHaveBeenCalled()
  expect(result.current.status).toBe('loading')
  unmount()
  expect(listeners[1].unsubscribe).toHaveBeenCalled()
})

test('ignores obsolete callbacks at commit before the old subscription unsubscribes', () => {
  const dispatch = jest.fn()
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  const { result, rerender } = renderHook(
    ({ chatId }) => {
      const load = useChatMessages('visitor', chatId, dispatch)
      useLayoutEffect(() => {
        if (chatId === 'next-chat') {
          expect(listeners[0].unsubscribe).not.toHaveBeenCalled()
          listeners[0].next(snapshot)
          listeners[0].error({ code: 'obsolete' })
        }
      }, [chatId])
      return load
    },
    { initialProps: { chatId: 'previous-chat' } }
  )

  rerender({ chatId: 'next-chat' })
  expect(result.current).toMatchObject({ status: 'loading', error: null })
  expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
  expect(dispatch).not.toHaveBeenCalled()
  expect(log).not.toHaveBeenCalled()

  act(() => listeners[1].next(snapshot))
  expect(result.current.status).toBe('ready')
  expect(dispatch).toHaveBeenCalledWith({
    type: 'SET_MESSAGES',
    chatId: 'next-chat',
    payload: [{ body: 'Hello', from: 'visitor' }],
  })
  log.mockRestore()
})

test('ignores callbacks from the first Strict Mode subscription', () => {
  const dispatch = jest.fn()
  const { result } = renderHook(
    () => useChatMessages('visitor', 'chat', dispatch),
    { reactStrictMode: true }
  )
  expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  act(() => listeners[0].next(snapshot))
  expect(dispatch).not.toHaveBeenCalled()
  expect(result.current.status).toBe('loading')

  act(() => listeners[1].next(snapshot))
  expect(dispatch).toHaveBeenCalledTimes(1)
  expect(result.current.status).toBe('ready')
})
