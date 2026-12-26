import { MemoryRouter, Route, Routes, useLoaderData } from 'react-router'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppLayout from '@/layouts/AppLayout/AppLayout'
import { DASHBOARD_TITLE } from '@/locales/en'

jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  useLoaderData: jest.fn(),
}))

function setup() {
  jest.mocked(useLoaderData).mockReturnValue({ jwtToken: 'jwt-token' })
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/app']}>
      <Routes>
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<button>Dashboard action</button>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
  return user
}

test('renders the named dashboard navigation and a logout link from loader data', () => {
  setup()
  expect(screen.getByTestId('app')).toHaveAttribute(
    'data-authenticated',
    'true'
  )
  expect(screen.getByTestId('appbar-title')).toHaveTextContent(DASHBOARD_TITLE)
  expect(screen.getByRole('link', { name: 'Logout' })).toHaveAttribute(
    'href',
    '/auth/logout'
  )
  const navigation = screen.getByRole('navigation', {
    name: 'Dashboard navigation',
  })
  expect(screen.getAllByRole('navigation')).toHaveLength(1)
  expect(
    within(navigation).getByRole('link', { name: 'Dashboard' })
  ).toHaveAttribute('aria-current', 'page')
})

test('skips the navigation and keeps the next tab stop in main', async () => {
  const user = setup()
  const skip = screen.getByRole('link', { name: 'Skip to main content' })
  await user.tab()
  expect(skip).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('main')).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Dashboard action' })).toHaveFocus()
})

test('keeps toggle focus and restores it after Escape from the drawer', async () => {
  const user = setup()
  const toggle = screen.getByRole('button', {
    name: 'Toggle dashboard navigation',
  })
  const navigation = screen.getByRole('navigation', {
    name: 'Dashboard navigation',
  })
  const link = within(navigation).getByRole('link', { name: 'Dashboard' })
  expect(toggle).toHaveAttribute('aria-controls', navigation.id)
  await user.tab()
  await user.tab()
  expect(toggle).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()
  await user.tab()
  await user.tab()
  expect(link).toHaveFocus()
  await user.tab({ shift: true })
  await user.tab({ shift: true })
  await user.keyboard(' ')
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.tab()
  await user.tab()
  await user.keyboard('{Escape}')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()
})

test('returns focus to the chat launcher after a pointer activation that did not focus it', async () => {
  const user = setup()
  const launcher = screen.getByRole('button', { name: 'Open chat' })
  screen.getByRole('button', { name: 'Dashboard action' }).focus()
  fireEvent.click(launcher)
  const dialog = await screen.findByRole('dialog', { name: 'Chat with Sinan' })
  expect(dialog).toContainElement(document.activeElement as HTMLElement)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(launcher).toHaveFocus()
})
