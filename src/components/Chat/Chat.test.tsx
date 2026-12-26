import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Timestamp } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { auth } from '@/firebase'
import Chat from './Chat'
import MessageBubble from './MessageBubble'
import useFirebaseAuth from '@/hooks/useFirebaseAuth'
import useUserChats from '@/hooks/useUserChats'
import { sendMessage, createMessageId } from '@/firebase/firestore'

let mockUser: Pick<User, 'uid'> | null
let mockOwnerChanged: (user: Pick<User, 'uid'> | null) => void
jest.mock('@/firebase/auth', () => ({
  restoredChatUser: () => mockUser,
}))
jest.mock('@/firebase/firestore', () => ({
  createMessageId: jest.fn(() => 'test-message-id'),
  sendMessage: jest.fn(),
}))
jest.mock('@/hooks/useFirebaseAuth')
jest.mock('@/hooks/useUserChats')
jest.mock('@/hooks/useChatMessages')

const mockAuth = jest.mocked(useFirebaseAuth)
const mockHistory = jest.mocked(useUserChats)
const mockSend = jest.mocked(sendMessage)
const connect = jest.fn()
const close = jest.fn()
const readyHistory: ReturnType<typeof useUserChats> = {
  rows: [],
  conversationId: null,
  status: 'ready',
  error: null,
  retry: jest.fn(),
  hasMore: false,
  loadMore: jest.fn(),
  pageStatus: 'idle',
}

function changeOwner(uid: string | null) {
  mockUser = uid ? { uid } : null
  mockOwnerChanged?.(mockUser)
  mockAuth.mockReturnValue(
    uid
      ? { user: mockUser as User, status: 'ready', connect }
      : { user: null, status: 'consent', connect }
  )
}

const input = () => screen.getByRole('textbox', { name: 'Message input' })
const send = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(auth.onAuthStateChanged).mockImplementation((callback) => {
    mockOwnerChanged = callback as typeof mockOwnerChanged
    return () => {}
  })
  jest.mocked(createMessageId).mockReturnValue('test-message-id')
  mockSend.mockResolvedValue('chat-id')
  mockHistory.mockReturnValue(readyHistory)
  changeOwner('owner')
})

afterEach(() => {
  changeOwner(null)
  jest.restoreAllMocks()
})

test('only an explicit Start chat action starts a new identity', () => {
  changeOwner(null)
  render(<Chat onClose={close} />)
  expect(connect).not.toHaveBeenCalled()
  expect(mockHistory).not.toHaveBeenCalled()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  const start = screen.getByRole('button', { name: 'Start chat' })
  expect(start).toHaveAccessibleDescription(
    /messages you send are stored with that identity/i
  )
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
  expect(close).toHaveBeenCalledTimes(1)
  expect(connect).not.toHaveBeenCalled()
  fireEvent.click(start)
  expect(connect).toHaveBeenCalledTimes(1)
})

test('preserves a pending send across close and reopen and prevents a duplicate submit', async () => {
  let confirm!: (chatId: string) => void
  mockSend.mockReturnValueOnce(
    new Promise((resolve) => {
      confirm = resolve
    })
  )
  const open = render(<Chat onClose={close} />)
  const body = '  <script>alert(1)</script> &lt;\n  second line  '
  fireEvent.change(input(), { target: { value: body } })
  send()
  expect(mockSend).toHaveBeenCalledWith({
    id: 'test-message-id',
    from: 'owner',
    body,
  })
  expect(screen.getByRole('status')).toHaveTextContent('Sending your message')
  open.unmount()

  render(<Chat onClose={close} />)
  expect(input()).toHaveValue(body)
  expect(input()).toBeDisabled()
  send()
  expect(mockSend).toHaveBeenCalledTimes(1)
  await act(async () => confirm('chat-id'))
  expect(input()).toHaveValue('')
  expect(screen.getByRole('status')).toHaveTextContent(
    'Your message has been sent.'
  )
})

test('retries with the same id after an ambiguous acknowledgement', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  mockSend.mockRejectedValueOnce({ code: 'unavailable' })
  render(<Chat onClose={close} />)
  fireEvent.change(input(), { target: { value: 'This is my draft.' } })
  send()
  await screen.findByRole('alert')
  expect(input()).toHaveValue('This is my draft.')
  send()
  await waitFor(() => expect(input()).toHaveValue(''))
  expect(createMessageId).toHaveBeenCalledTimes(1)
  expect(mockSend).toHaveBeenCalledTimes(2)
  expect(mockSend.mock.calls[0]).toEqual(mockSend.mock.calls[1])
})

test('discards private drafts and pending feedback after a change of UID', async () => {
  let confirm!: (chatId: string) => void
  mockSend.mockReturnValueOnce(
    new Promise((resolve) => {
      confirm = resolve
    })
  )
  const { rerender } = render(<Chat onClose={close} />)
  fireEvent.change(input(), { target: { value: 'owner-only text' } })
  send()
  act(() => changeOwner('other'))
  rerender(<Chat onClose={close} />)
  expect(input()).toHaveValue('')
  fireEvent.change(input(), { target: { value: 'other draft' } })
  await act(async () => confirm('chat-id'))
  expect(input()).toHaveValue('other draft')
  expect(
    screen.queryByText('Your message has been sent.')
  ).not.toBeInTheDocument()
  act(() => changeOwner('owner'))
  rerender(<Chat onClose={close} />)
  expect(input()).toHaveValue('')
})

test('validates original UTF-8 bytes, whitespace, and server confirmation before sending', () => {
  const { rerender } = render(<Chat onClose={close} />)
  fireEvent.change(input(), { target: { value: ' \t\n\u3000\ufeff' } })
  expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
  fireEvent.change(input(), { target: { value: '🌊'.repeat(1025) } })
  send()
  expect(screen.getByRole('alert')).toHaveTextContent('4,096 bytes or less')
  expect(mockSend).not.toHaveBeenCalled()

  mockHistory.mockReturnValue({
    ...readyHistory,
    status: 'error',
    error: 'chat/server-unavailable',
  })
  rerender(<Chat onClose={close} />)
  fireEvent.change(input(), { target: { value: 'Keep this offline draft.' } })
  expect(input()).toHaveValue('Keep this offline draft.')
  expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled()
})

test('renders exact markup-shaped text and line breaks as text', () => {
  const body = '  <b>plain</b> &lt;\n  next line  '
  const { container } = render(
    <MessageBubble
      isCurrentUser
      message={{ id: 'm1', body, createdAt: Timestamp.now(), from: 'owner' }}
    />
  )
  const text = screen.getByText('<b>plain</b> &lt; next line')
  expect(text.textContent).toBe(body)
  expect(text).toHaveStyle({ whiteSpace: 'pre-wrap' })
  expect(container.querySelector('b')).toBeNull()
})

test.each([
  ['restore-error', 'auth/internal-error', /reload the page/i, 'Reload page'],
  ['error', 'chat/signup-storage', /allow site storage/i, 'Reload page'],
  ['error', 'chat/signup-lock', /https.*web locks/i, null],
] as const)(
  'shows an actionable %s (%s) without offering a futile signup retry',
  (status, error, message, action) => {
    mockAuth.mockReturnValue({ status, error, user: null, connect })
    render(<Chat onClose={close} />)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    if (action)
      expect(screen.getByRole('button', { name: action })).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: 'Retry starting chat' })
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(connect).not.toHaveBeenCalled()
  }
)
