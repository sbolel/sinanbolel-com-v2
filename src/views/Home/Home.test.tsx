import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import Home from './Home'
import { ChatProvider } from '@/contexts/ChatContext'

jest.mock('@/components/Chat/Chat', () => () => (
  <div data-testid="chat-component">Chat</div>
))
jest.mock('@/views/Home/Home.module.scss', () => ({}), { virtual: true })

test('toggles chat dialog when button is clicked', async () => {
  render(
    <ChatProvider>
      <Home />
    </ChatProvider>
  )
  const button = screen.getByRole('button', { name: /open chat/i })
  expect(screen.queryByTestId('chat-component')).toBeNull()
  fireEvent.click(button)
  expect(screen.getByTestId('chat-component')).toBeInTheDocument()
  fireEvent.click(button)
  await waitFor(() => {
    expect(screen.queryByTestId('chat-component')).toBeNull()
  })
})

test('exposes the profile links in order with distinct names and new-tab context', () => {
  render(<Home />)
  const main = screen.getByRole('main')
  expect(
    within(main).getByRole('heading', { level: 1, name: 'Sinan Bolel' })
  ).toBeInTheDocument()
  expect(main.querySelector('img')).toHaveAttribute('alt', '')
  const nav = within(main).getByRole('navigation', { name: 'Profile links' })
  const links = within(nav).getAllByRole('link')
  expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
    'Resume',
    'LinkedIn',
    'GitHub',
    'Stack Overflow',
  ])
  const resume = within(nav).getByRole('link', { name: 'Resume' })
  expect(resume).toHaveAccessibleDescription('Opens in a new tab')
  expect(resume).toHaveAttribute('href', 'https://sinanbolel.com/resume')
})

test('the native profile link activates with Enter', async () => {
  jest.useFakeTimers()
  try {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    render(<Home />)
    // Let the deferred launcher mount effect settle before testing the profile.
    act(() => jest.advanceTimersByTime(100))
    const resume = screen.getByRole('link', { name: 'Resume' })
    const activate = jest.fn((event: Event) => event.preventDefault())
    resume.addEventListener('click', activate)
    act(() => resume.focus())
    await user.keyboard('{Enter}')
    expect(activate).toHaveBeenCalledTimes(1)
  } finally {
    jest.useRealTimers()
  }
})
