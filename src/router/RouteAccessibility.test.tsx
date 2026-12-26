import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fetchUserAttributes, fetchAuthSession } from 'aws-amplify/auth'
import logoutUser from '@/actions/logoutUser'
import getJWT, { getAuthTokens } from '@/utils/getJWT'
import { appRoutes } from './router'

jest.mock('@/actions/logoutUser')
jest.mock('@/utils/getJWT')
jest.mock('@/views/Home/Home.module.scss', () => ({}), { virtual: true })
jest.mock('aws-amplify/auth', () => ({
  fetchUserAttributes: jest.fn(),
  fetchAuthSession: jest.fn(),
}))

function setup(path: string) {
  document.title = 'Sinan Bolel | Software Engineering'
  const user = userEvent.setup()
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const go = (to: string | number) =>
    act(async () => {
      if (typeof to === 'string') await router.navigate(to)
      else await router.navigate(to)
    })
  return { router, user, go }
}

beforeEach(() => {
  jest.mocked(getJWT).mockResolvedValue('test-token')
  jest.mocked(getAuthTokens).mockResolvedValue({
    accessToken: {
      payload: { scope: 'aws.cognito.signin.user.admin' },
      toString: () => 'test-token',
    },
  })
  jest
    .mocked(fetchUserAttributes)
    .mockResolvedValue({ preferred_username: 'alice' })
})

test('keeps focus during a slow transition, then focuses the committed heading', async () => {
  const records = Promise.withResolvers<{ preferred_username: string }>()
  jest.mocked(fetchUserAttributes).mockReturnValue(records.promise)
  const { go, router } = setup('/auth/login')
  const email = await screen.findByRole('textbox', { name: 'Email' })
  act(() => email.focus())

  act(() => {
    void router.navigate('/app')
  })
  expect(await screen.findByText('Loading page…')).toHaveAttribute(
    'role',
    'status'
  )
  expect(email).toHaveFocus()

  await act(async () => records.resolve({ preferred_username: 'alice' }))
  const dashboardHeading = await screen.findByRole('heading', {
    name: 'Welcome User alice',
  })
  expect(dashboardHeading).toHaveFocus()
  expect(screen.getAllByRole('main')).toHaveLength(1)
  expect(document.title).toBe('Dashboard | Sinan Bolel')

  const current = screen.getByRole('link', { name: 'Dashboard' })
  act(() => current.focus())
  await go('/app#main-content')
  expect(current).toHaveFocus()
  await go('/app?view=default')
  expect(current).toHaveFocus()
  await go('/app?view=default')
  expect(current).toHaveFocus()
  await go('/auth/login')
  expect(screen.getByRole('heading', { name: 'Sign in' })).toHaveFocus()
  await go(-1)
  expect(
    await screen.findByRole('heading', { name: 'Welcome User alice' })
  ).toHaveFocus()
  await go(1)
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toHaveFocus()
}, 15000)

test('uses the startup status and redirects a signed-out dashboard visit to sign-in', async () => {
  const token =
    Promise.withResolvers<Awaited<ReturnType<typeof getAuthTokens>>>()
  jest.mocked(getAuthTokens).mockReturnValue(token.promise)
  setup('/app')
  expect(screen.getByRole('status')).toHaveTextContent('Loading page…')
  await act(async () => token.reject(new Response(null, { status: 401 })))
  expect(
    await screen.findByRole('heading', { name: 'Sign in' })
  ).toBeInTheDocument()
  expect(fetchUserAttributes).not.toHaveBeenCalled()
})

test('handles empty auth paths, unknown paths, and failed route data with recovery', async () => {
  const { go, router, user } = setup('/auth')
  expect(
    await screen.findByRole('heading', { name: 'Sign in' })
  ).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/auth/login')
  await go('/auth/unknown')
  expect(screen.getByRole('heading', { name: /Page Not Found/i })).toHaveFocus()
  expect(router.state.location.pathname).toBe('/404')

  jest
    .mocked(fetchUserAttributes)
    .mockRejectedValue(new Error('Fixture failure'))
  await go('/app')
  const error = screen.getByRole('heading', { name: 'Page unavailable' })
  expect(error).toHaveFocus()
  expect(error).toHaveAccessibleDescription(
    'Something went wrong. Please try again.'
  )
  await user.tab()
  expect(screen.getByRole('link', { name: 'Back to home' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(
    await screen.findByRole('heading', { name: 'Sinan Bolel' })
  ).toBeInTheDocument()
  expect(document.title).toBe('Sinan Bolel | Software Engineering')
})

test('focuses the sign-in heading after keyboard logout', async () => {
  jest.mocked(logoutUser).mockResolvedValue(undefined)
  jest.mocked(fetchAuthSession).mockResolvedValue({
    tokens: { accessToken: { payload: {}, toString: () => 'test-token' } },
  })
  const { user } = setup('/app')
  const logout = await screen.findByRole('link', { name: 'Logout' })
  await user.tab()
  await user.tab()
  await user.tab()
  expect(logout).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toHaveFocus()
})
