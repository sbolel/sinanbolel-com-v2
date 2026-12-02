import { act, renderHook, waitFor } from '@testing-library/react'
import useUserChats from './useUserChats'
import { getUserChats } from '@/firebase/firestore'

jest.mock('@/firebase/firestore', () => ({ getUserChats: jest.fn() }))
const fetchChats = getUserChats as jest.Mock

test('waits for authentication and fetches when the UID becomes available', async () => {
  const dispatch = jest.fn()
  fetchChats.mockResolvedValue([{ id: 'chat1' }])
  const { result, rerender } = renderHook(
    ({ uid }) => useUserChats(uid, dispatch),
    { initialProps: { uid: null as string | null } }
  )
  expect(fetchChats).not.toHaveBeenCalled()
  expect(result.current.status).toBe('idle')
  rerender({ uid: 'visitor' })
  await waitFor(() => expect(result.current.status).toBe('ready'))
  expect(fetchChats).toHaveBeenCalledWith('visitor')
  expect(dispatch).toHaveBeenCalledWith({
    type: 'SET_CHAT_ID',
    payload: 'chat1',
  })
})

test('an empty history is a successful lookup', async () => {
  const dispatch = jest.fn()
  fetchChats.mockResolvedValue([])
  const { result } = renderHook(() => useUserChats('visitor', dispatch))
  await waitFor(() => expect(result.current.status).toBe('ready'))
  expect(dispatch).toHaveBeenCalledWith({ type: 'SET_CHAT_ID', payload: null })
})

test('ignores an obsolete response after the UID changes', async () => {
  const dispatch = jest.fn()
  let resolve!: (value: any) => void
  fetchChats
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      })
    )
    .mockResolvedValue([{ id: 'new-chat' }])
  const { result, rerender } = renderHook(
    ({ uid }) => useUserChats(uid, dispatch),
    { initialProps: { uid: 'old' } }
  )
  rerender({ uid: 'new' })
  await waitFor(() => expect(result.current.status).toBe('ready'))
  await act(async () => resolve([{ id: 'old-chat' }]))
  expect(dispatch.mock.calls).toEqual([
    [{ type: 'SET_CHAT_ID', payload: 'new-chat' }],
  ])
})

test('reports lookup errors and retries without writing messages', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  const dispatch = jest.fn()
  const retryLookup = Promise.withResolvers<[]>()
  fetchChats
    .mockRejectedValueOnce({ code: 'permission-denied' })
    .mockReturnValueOnce(retryLookup.promise)
  const { result } = renderHook(() => useUserChats('visitor', dispatch))
  await waitFor(() => expect(result.current.status).toBe('error'))
  act(() => result.current.retry())
  expect(result.current).toMatchObject({ status: 'loading', error: null })
  expect(fetchChats).toHaveBeenCalledTimes(2)
  await act(async () => retryLookup.resolve([]))
  expect(result.current.status).toBe('ready')
  log.mockRestore()
})

test('ignores a lookup error from before retry', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  const dispatch = jest.fn()
  const obsolete = Promise.withResolvers<[]>()
  const active = Promise.withResolvers<[]>()
  fetchChats
    .mockReturnValueOnce(obsolete.promise)
    .mockReturnValueOnce(active.promise)
  const { result } = renderHook(() => useUserChats('visitor', dispatch))

  act(() => result.current.retry())
  await act(async () => obsolete.reject({ code: 'permission-denied' }))
  expect(result.current).toMatchObject({ status: 'loading', error: null })
  expect(dispatch).not.toHaveBeenCalled()
  expect(log).not.toHaveBeenCalled()

  await act(async () => active.resolve([]))
  expect(result.current.status).toBe('ready')
  expect(dispatch).toHaveBeenCalledTimes(1)
  log.mockRestore()
})
