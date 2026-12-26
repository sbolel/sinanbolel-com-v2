import { act, renderHook } from '@testing-library/react'
import { getDocFromServer, onSnapshot } from 'firebase/firestore'
import useUserChats from './useUserChats'
import useChatPage from './useChatPage'

jest.mock('@/firebase', () => ({ db: {} }))
jest.mock('@/firebase/chatTransaction', () => ({
  ownedChatsQuery: jest.fn(),
  chatReferenceId: (id: unknown) => (typeof id === 'string' ? id : null),
}))
jest.mock('./useChatPage')
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  getDocFromServer: jest.fn(),
  onSnapshot: jest.fn(),
}))

let receive: (snapshot: ReturnType<typeof session>) => void
const unsubscribe = jest.fn()
const page = {
  rows: [],
  status: 'ready',
  error: null,
  retry: jest.fn(),
  hasMore: false,
  loadMore: jest.fn(),
  pageStatus: 'idle',
} as ReturnType<typeof useChatPage>
const setRows = (...ids: string[]) =>
  jest.mocked(useChatPage).mockReturnValue({
    ...page,
    rows: ids.map((id) => ({ id })) as typeof page.rows,
  })
const session = (pointer: string | null, fromCache = false) => ({
  metadata: { fromCache },
  get: () => pointer,
})
const mockPointer = (owner: string | null) =>
  (getDocFromServer as jest.Mock).mockResolvedValueOnce({
    exists: () => owner !== null,
    get: () => owner,
  })

beforeEach(() => {
  jest.clearAllMocks()
  const mockSnapshot = onSnapshot as jest.Mock
  mockSnapshot.mockImplementation((_ref, _options, next) => {
    receive = next
    return unsubscribe
  })
  setRows()
})

test('resolves the server session pointer over a newer legacy result', async () => {
  setRows('newer-legacy', 'preferred')
  const { result } = renderHook(() => useUserChats('visitor'))
  expect(result.current.conversationId).toBeNull()
  act(() => receive(session('preferred', true)))
  expect(result.current).toMatchObject({
    status: 'error',
    conversationId: null,
  })
  mockPointer('visitor')
  await act(async () => receive(session('preferred')))
  expect(result.current).toMatchObject({
    status: 'ready',
    conversationId: 'preferred',
  })
})

test('uses server legacy history if the session pointer is dangling', async () => {
  setRows('legacy')
  mockPointer(null)
  const { result } = renderHook(() => useUserChats('visitor'))
  await act(async () => receive(session('missing')))
  expect(result.current).toMatchObject({
    status: 'ready',
    conversationId: 'legacy',
  })
})

test('an initially empty dialog reacts to a peer creating the first conversation and unsubscribes on close', async () => {
  const { result, unmount } = renderHook(() => useUserChats('visitor'))
  act(() => receive(session(null)))
  expect(result.current).toMatchObject({
    status: 'ready',
    conversationId: null,
  })
  mockPointer('visitor')
  await act(async () => receive(session('from-peer')))
  expect(result.current).toMatchObject({
    status: 'ready',
    conversationId: 'from-peer',
  })
  unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(1)
})
