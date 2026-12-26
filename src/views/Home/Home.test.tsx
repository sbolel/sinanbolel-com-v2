import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import Home from './Home'
import { FIREBASE_CONFIG } from '@/utils/config'

jest.mock('@/components/Chat/Chat', () => () => (
  <div data-testid="chat-component">Chat</div>
))
jest.mock('@/utils/config', () => ({
  FIREBASE_CONFIG: { apiKey: 'demo-key', projectId: 'demo-project' },
}))
jest.mock('@/views/Home/Home.module.scss', () => ({}), { virtual: true })

test('loads chat on demand and returns focus after closing', async () => {
  const user = userEvent.setup()
  render(<Home />)
  const launcher = screen.getByRole('button', { name: 'Open chat' })
  expect(screen.queryByTestId('chat-component')).not.toBeInTheDocument()

  act(() => screen.getByRole('link', { name: 'Resume' }).focus())
  fireEvent.click(launcher)
  expect(await screen.findByTestId('chat-component')).toBeInTheDocument()
  const dialog = screen.getByRole('dialog', { name: 'Chat with Sinan' })
  expect(dialog).toContainElement(document.activeElement as HTMLElement)
  await user.click(screen.getByRole('button', { name: 'Close chat dialog' }))
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(launcher).toHaveFocus()

  await user.keyboard('{Enter}')
  expect(await screen.findByTestId('chat-component')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(launcher).toHaveFocus()
})

test('a missing Firebase setting leaves the public page and dialog recovery usable', async () => {
  const previousKey = FIREBASE_CONFIG.apiKey
  FIREBASE_CONFIG.apiKey = ''
  try {
    const user = userEvent.setup()
    render(<Home />)
    const launcher = screen.getByRole('button', { name: 'Open chat' })
    await user.click(launcher)
    expect(screen.getByRole('alert')).toHaveTextContent('Chat is unavailable')
    expect(screen.queryByTestId('chat-component')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close chat dialog' }))
    expect(await screen.findByRole('link', { name: 'Resume' })).toBeVisible()
  } finally {
    FIREBASE_CONFIG.apiKey = previousKey
  }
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
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/sinan-bolel-resume.pdf',
    'https://www.linkedin.com/in/sinanbolel/',
    'https://github.com/sbolel',
    'https://stackoverflow.com/users/1526037/sbolel',
  ])
})

test('keeps natural tab order and activates a native profile link with Enter', async () => {
  jest.useFakeTimers()
  try {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    render(<Home />)
    act(() => jest.advanceTimersByTime(150))

    const links = within(
      screen.getByRole('navigation', { name: 'Profile links' })
    ).getAllByRole('link')
    const activate = jest.fn((event: Event) => event.preventDefault())
    links[0].addEventListener('click', activate)

    await user.tab()
    expect(links[0]).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(activate).toHaveBeenCalledTimes(1)
    for (const link of links.slice(1)) {
      await user.tab()
      expect(link).toHaveFocus()
    }
    await user.tab()
    expect(screen.getByRole('button', { name: /open chat/i })).toHaveFocus()
    await user.tab({ shift: true })
    expect(links[3]).toHaveFocus()
  } finally {
    jest.useRealTimers()
  }
})
