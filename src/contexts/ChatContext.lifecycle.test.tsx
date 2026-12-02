import { useContext, useEffect } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { ChatProvider, ChatContext, type ChatContextProps } from './ChatContext'
import useFirebaseAuth from '@/hooks/useFirebaseAuth'
import { getUserChats } from '@/firebase/firestore'
import { onSnapshot } from 'firebase/firestore'

jest.mock('@/hooks/useFirebaseAuth')
jest.mock('@/firebase/firestore', () => ({ getUserChats: jest.fn() }))
jest.mock('firebase/firestore', () => ({
  onSnapshot: jest.fn(),
  query: jest.fn(),
  collection: jest.fn(),
  orderBy: jest.fn(),
}))

type Snapshot = {
  docs: { data: () => { body: string; from: string } }[]
}
let listeners: { next: (snapshot: Snapshot) => void; unsubscribe: jest.Mock }[]
const mockAuth = useFirebaseAuth as jest.Mock
const fetchChats = getUserChats as jest.Mock
const authState = (uid: string | null) => ({
  user: uid ? { uid } : null,
  status: uid ? 'ready' : 'initializing',
  error: null,
  retry: jest.fn(),
})
const snapshot = (from: string): Snapshot => ({
  docs: [{ data: () => ({ body: `${from}'s message`, from }) }],
})

function Consumer({ observe }: { observe: (value: ChatContextProps) => void }) {
  const context = useContext(ChatContext)
  useEffect(() => {
    observe(context)
  }, [context, observe])
  return <div>{context.state.chatId}</div>
}

beforeEach(() => {
  listeners = []
  mockAuth.mockReturnValue(authState(null))
  fetchChats.mockImplementation(async (uid: string) => [{ id: uid + '-chat' }])
  ;(onSnapshot as jest.Mock).mockImplementation((_q, next) => {
    const listener = { next, unsubscribe: jest.fn() }
    listeners.push(listener)
    return listener.unsubscribe
  })
})

test('Alice to Bob to Alice clears each committed view and discards obsolete work', async () => {
  const observe = jest.fn<void, [ChatContextProps]>()
  const current = () => observe.mock.lastCall![0]
  const firstCommitted = () => observe.mock.calls[0][0]
  const firstAliceRetry = Promise.withResolvers<{ id: string }[]>()
  const bobHistory = Promise.withResolvers<{ id: string }[]>()
  const secondAliceHistory = Promise.withResolvers<{ id: string }[]>()
  fetchChats
    .mockResolvedValueOnce([{ id: 'alice-chat' }])
    .mockReturnValueOnce(firstAliceRetry.promise)
    .mockReturnValueOnce(bobHistory.promise)
    .mockReturnValueOnce(secondAliceHistory.promise)

  const tree = () => (
    <ChatProvider>
      <Consumer observe={observe} />
      <div>Routed content</div>
    </ChatProvider>
  )
  const view = render(tree())
  const route = screen.getByText('Routed content')
  const switchTo = (uid: string) => {
    observe.mockClear()
    mockAuth.mockReturnValue(authState(uid))
    view.rerender(tree())
    expect(firstCommitted()).toMatchObject({
      auth: { user: { uid } },
      state: { chatId: null, messages: [], showCaption: false },
      history: { status: 'loading', error: null },
      messageStatus: { status: 'idle', error: null },
    })
    expect(screen.getByText('Routed content')).toBe(route)
  }

  expect(getUserChats).not.toHaveBeenCalled()
  switchTo('alice')
  await waitFor(() => expect(current().state.chatId).toBe('alice-chat'))
  act(() => {
    listeners[0].next(snapshot('alice'))
    current().dispatch({ type: 'SHOW_CAPTION', payload: true })
  })
  const firstAliceDispatch = current().dispatch
  expect(current().state).toMatchObject({
    messages: [{ body: "alice's message" }],
    showCaption: true,
  })
  act(() => current().history.retry())
  expect(current().history.status).toBe('loading')

  switchTo('bob')
  expect(listeners[0].unsubscribe).toHaveBeenCalledTimes(1)
  await act(async () => bobHistory.resolve([{ id: 'bob-chat' }]))
  act(() => {
    listeners[1].next(snapshot('bob'))
    current().dispatch({ type: 'SHOW_CAPTION', payload: true })
  })
  const bobDispatch = current().dispatch

  switchTo('alice')
  expect(listeners[1].unsubscribe).toHaveBeenCalledTimes(1)
  await act(async () => {
    firstAliceDispatch({ type: 'SET_CHAT_ID', payload: 'obsolete-alice-chat' })
    bobDispatch({ type: 'SHOW_CAPTION', payload: true })
    listeners[0].next(snapshot('alice'))
    listeners[1].next(snapshot('bob'))
    firstAliceRetry.resolve([{ id: 'obsolete-alice-chat' }])
  })
  expect(current()).toMatchObject({
    state: { chatId: null, messages: [], showCaption: false },
    history: { status: 'loading', error: null },
    messageStatus: { status: 'idle', error: null },
  })
  expect(onSnapshot).toHaveBeenCalledTimes(2)

  await act(async () => secondAliceHistory.resolve([{ id: 'new-alice-chat' }]))
  expect(current()).toMatchObject({
    state: { chatId: 'new-alice-chat', messages: [], showCaption: false },
    history: { status: 'ready', error: null },
    messageStatus: { status: 'loading', error: null },
  })
  expect(fetchChats.mock.calls).toEqual([
    ['alice'],
    ['alice'],
    ['bob'],
    ['alice'],
  ])
})

test('ordinary consumer close and reopen preserves chat ID and subscriptions', async () => {
  const observe = jest.fn<void, [ChatContextProps]>()
  const current = () => observe.mock.lastCall![0]
  mockAuth.mockReturnValue(authState('alice'))
  const view = render(
    <ChatProvider>
      <Consumer observe={observe} />
    </ChatProvider>
  )
  await waitFor(() => expect(current().state.chatId).toBe('alice-chat'))
  view.rerender(
    <ChatProvider>
      <div>closed</div>
    </ChatProvider>
  )
  view.rerender(
    <ChatProvider>
      <Consumer observe={observe} />
    </ChatProvider>
  )
  expect(current().state.chatId).toBe('alice-chat')
  expect(getUserChats).toHaveBeenCalledTimes(1)
  expect(onSnapshot).toHaveBeenCalledTimes(1)
})
