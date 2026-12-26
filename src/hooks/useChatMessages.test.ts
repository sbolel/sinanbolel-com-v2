import { act, renderHook } from '@testing-library/react'
import {
  getDocsFromServer,
  limit,
  onSnapshot,
  startAfter,
} from 'firebase/firestore'
import useChatMessages, { MESSAGE_PAGE_SIZE } from './useChatMessages'

jest.mock('@/firebase', () => ({ db: {} }))
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  getDocsFromServer: jest.fn(),
  limit: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  startAfter: jest.fn(),
}))

interface Snapshot {
  docs: ReturnType<typeof row>[]
  size: number
  metadata: { fromCache: boolean }
}
const row = (id: string) => ({
  id,
  data: () => ({ body: id, from: 'visitor' }),
})
const snapshot = (docs: Snapshot['docs'], fromCache = false): Snapshot => ({
  docs,
  size: docs.length,
  metadata: { fromCache },
})
const mockSnapshot = onSnapshot as jest.Mock
let receive: (result: Snapshot) => void
const unsubscribe = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  mockSnapshot.mockImplementation((_query, _options, next) => {
    receive = next
    return unsubscribe
  })
})

test('subscribes to a bounded page and treats cached rows as unconfirmed', () => {
  const { result, unmount } = renderHook(() => useChatMessages('chat'))
  expect(limit).toHaveBeenCalledWith(MESSAGE_PAGE_SIZE)
  expect(result.current.status).toBe('loading')

  act(() => receive(snapshot([row('cached')], true)))
  expect(result.current).toMatchObject({
    status: 'error',
    error: 'chat/server-unavailable',
    messages: [],
  })
  act(() => receive(snapshot([row('new'), row('older')])))
  expect(result.current.status).toBe('ready')
  expect(result.current.messages.map(({ id }) => id)).toEqual(['older', 'new'])
  unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(1)
})

test('loads earlier rows from the exact cursor while retaining stable message IDs', async () => {
  const { result } = renderHook(() => useChatMessages('chat'))
  const live = Array.from({ length: MESSAGE_PAGE_SIZE }, (_, index) =>
    row('row-' + index)
  )
  act(() => receive(snapshot(live)))
  expect(result.current.hasMore).toBe(true)
  ;(getDocsFromServer as jest.Mock).mockResolvedValueOnce(
    snapshot([row('older')])
  )
  await act(async () => result.current.loadMore())
  expect(startAfter).toHaveBeenCalledWith(live.at(-1))
  expect(result.current.hasMore).toBe(false)
  expect(result.current.messages[0].id).toBe('older')
  act(() => receive(snapshot([row('latest'), ...live.slice(0, -1)])))
  expect(result.current.messages.map(({ id }) => id)).toEqual([
    'older',
    ...live.map(({ id }) => id).reverse(),
    'latest',
  ])
})

test('ignores results queued by a listener replaced during retry', () => {
  const { result } = renderHook(() => useChatMessages('chat'))
  const stale = receive
  act(() => result.current.retry())
  act(() => stale(snapshot([row('stale')])))
  expect(result.current.messages).toEqual([])
  act(() => receive(snapshot([row('fresh')])))
  expect(result.current.messages[0].id).toBe('fresh')
})

const numberedRows = (start: number, count: number) =>
  Array.from({ length: count }, (_, index) => row(String(start - index)))

test('retains a contiguous window as new arrivals displace more than a live page', async () => {
  const { result } = renderHook(() => useChatMessages('chat'))
  act(() => receive(snapshot(numberedRows(59, MESSAGE_PAGE_SIZE))))
  ;(getDocsFromServer as jest.Mock).mockResolvedValueOnce(
    snapshot(numberedRows(29, MESSAGE_PAGE_SIZE))
  )
  await act(async () => result.current.loadMore())

  for (let head = 60; head <= 90; head++) {
    act(() => receive(snapshot(numberedRows(head, MESSAGE_PAGE_SIZE))))
  }
  expect(result.current.messages.map(({ id }) => id)).toEqual(
    Array.from({ length: 90 }, (_, index) => String(index + 1))
  )
  expect(result.current.hasMore).toBe(true)

  ;(getDocsFromServer as jest.Mock).mockResolvedValueOnce(snapshot([row('0')]))
  await act(async () => result.current.loadMore())
  expect(startAfter).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: '1' })
  )
  expect(result.current.messages.map(({ id }) => id)).toEqual(
    Array.from({ length: 91 }, (_, index) => String(index))
  )
  expect(result.current.hasMore).toBe(false)
})

test('starts pagination again at the new live boundary when snapshots have a gap', async () => {
  const { result } = renderHook(() => useChatMessages('chat'))
  act(() => receive(snapshot(numberedRows(59, MESSAGE_PAGE_SIZE))))
  ;(getDocsFromServer as jest.Mock).mockResolvedValueOnce(
    snapshot(numberedRows(29, MESSAGE_PAGE_SIZE))
  )
  await act(async () => result.current.loadMore())

  act(() => receive(snapshot(numberedRows(120, MESSAGE_PAGE_SIZE))))
  expect(result.current.messages).toHaveLength(MESSAGE_PAGE_SIZE)
  ;(getDocsFromServer as jest.Mock).mockResolvedValueOnce(
    snapshot(numberedRows(90, MESSAGE_PAGE_SIZE))
  )
  await act(async () => result.current.loadMore())
  expect(startAfter).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: '91' })
  )
  expect(result.current.messages.map(({ id }) => id)).toEqual(
    Array.from({ length: 60 }, (_, index) => String(index + 61))
  )
})

test('keeps a requested older page contiguous when a new message arrives before it', async () => {
  const { result } = renderHook(() => useChatMessages('chat'))
  act(() => receive(snapshot(numberedRows(59, MESSAGE_PAGE_SIZE))))
  const older = Promise.withResolvers<Snapshot>()
  ;(getDocsFromServer as jest.Mock).mockReturnValueOnce(older.promise)

  let fetching: Promise<void>
  act(() => {
    fetching = result.current.loadMore()
  })
  act(() => receive(snapshot(numberedRows(60, MESSAGE_PAGE_SIZE))))
  await act(async () => {
    older.resolve(snapshot(numberedRows(29, MESSAGE_PAGE_SIZE)))
    await fetching
  })

  expect(result.current.messages.map(({ id }) => id)).toEqual(
    Array.from({ length: 61 }, (_, index) => String(index))
  )
})
