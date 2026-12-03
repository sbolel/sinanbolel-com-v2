import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useNavigate } from 'react-router'
import loginUser from '@/actions/loginUser'
import { signInWithRedirect } from 'aws-amplify/auth'
import CONFIG from '@/utils/config'
import SignIn from '@/views/SignIn/SignIn'

jest.mock('@/actions/loginUser')
jest.mock('aws-amplify/auth', () => ({ signInWithRedirect: jest.fn() }))
jest.mock('react-router', () => ({ useNavigate: jest.fn() }))

const navigate = jest.fn()
const credentials = { email: 'user@example.com', password: 'password' }

function setup() {
  const user = userEvent.setup()
  render(<SignIn />)
  return {
    user,
    email: screen.getByRole('textbox', { name: /email/i }),
    password: screen.getByLabelText(/^Password/, { selector: 'input' }),
    submit: screen.getByRole('button', { name: 'Sign In' }),
  }
}

beforeEach(() => {
  CONFIG.IDP_ENABLED = false
  jest.mocked(useNavigate).mockReturnValue(navigate)
})

test('validates the email and password on blur before calling login', async () => {
  const { user, email, password, submit } = setup()
  await user.type(email, 'invalid')
  await user.tab()
  expect(await screen.findByText('Invalid email format')).toBeInTheDocument()
  await user.type(password, 'short')
  await user.tab()
  expect(
    await screen.findByText('Password must be at least 8 characters')
  ).toBeInTheDocument()
  await user.click(submit)
  expect(email).toHaveFocus()
  expect(email).toHaveAccessibleDescription('Invalid email format')
  expect(password).toHaveAccessibleDescription(
    'Password must be at least 8 characters'
  )
  expect(loginUser).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

test.each(['button', 'Enter'])(
  'submits valid credentials once via %s',
  async (method) => {
    jest.mocked(loginUser).mockResolvedValue({
      jwtToken: 'test-token',
      email: credentials.email,
      username: 'user',
    })
    const { user, email, password, submit } = setup()
    await user.type(email, credentials.email)
    await user.type(password, credentials.password)
    if (method === 'button') await user.click(submit)
    else await user.keyboard('{Enter}')

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/app'))
    expect(loginUser).toHaveBeenCalledWith(expect.any(Function), credentials)
    expect(loginUser).toHaveBeenCalledTimes(1)
  }
)

test('keeps the form available when the login action rejects', async () => {
  jest.mocked(loginUser).mockRejectedValue(new Error('Login failed'))
  const { user, email, password, submit } = setup()
  await user.type(email, credentials.email)
  await user.type(password, credentials.password)
  await user.click(submit)

  expect(
    await screen.findByText('There was an error logging in. Please try again.')
  ).toBeInTheDocument()
  expect(submit).toBeEnabled()
  expect(email).toHaveValue(credentials.email)
  expect(navigate).not.toHaveBeenCalled()
})

test('exposes the form name, instructions and native password toggle order', async () => {
  const { user, email, password, submit } = setup()
  expect(
    screen.getByRole('form', { name: 'Sign in' })
  ).toHaveAccessibleDescription('Please sign-in to your account.')
  expect(screen.queryByRole('button', { name: 'Login with IDP' })).toBeNull()
  expect(email).toBeRequired()
  expect(password).toBeRequired()
  expect(password).toHaveAccessibleDescription('Use at least 8 characters.')
  await user.tab()
  expect(email).toHaveFocus()
  await user.tab()
  expect(password).toHaveFocus()
  await user.keyboard('secret-password')
  await user.tab()
  const toggle = screen.getByRole('button', { name: 'Show password' })
  expect(toggle).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveAccessibleName('Hide password')
  expect(password).toHaveAttribute('type', 'text')
  await user.keyboard(' ')
  expect(toggle).toHaveFocus()
  expect(toggle).toHaveAccessibleName('Show password')
  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveValue('secret-password')
  expect(loginUser).not.toHaveBeenCalled()
  await user.tab()
  expect(submit).toHaveFocus()
})

test('announces a pending credential attempt, guards repeat activation and retries an undefined result', async () => {
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof loginUser>>>()
  jest
    .mocked(loginUser)
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({
      ...credentials,
      username: 'user',
      jwtToken: 'test-token',
    })
  const { user, email, password, submit } = setup()
  await user.type(email, credentials.email)
  await user.type(password, credentials.password)
  await user.click(submit)
  expect(await screen.findByText('Signing in…')).toHaveAttribute(
    'role',
    'status'
  )
  expect(submit).toHaveFocus()
  expect(submit).toHaveAttribute('aria-disabled', 'true')
  await user.keyboard('{Enter}{Enter}')
  expect(loginUser).toHaveBeenCalledTimes(1)

  await act(async () => pending.resolve(undefined))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'There was an error logging in.'
  )
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  expect(submit).toHaveFocus()
  expect(navigate).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/app'))
})

test('announces identity-provider pending and failure without sending credentials', async () => {
  CONFIG.IDP_ENABLED = true
  const pending = Promise.withResolvers<void>()
  jest.mocked(signInWithRedirect).mockReturnValueOnce(pending.promise)
  const { user, submit } = setup()
  act(() => submit.focus())
  await user.tab()
  const provider = screen.getByRole('button', { name: 'Login with IDP' })
  expect(provider).toHaveFocus()
  await user.keyboard(' {Enter}')
  expect(signInWithRedirect).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('status')).toHaveTextContent('Signing in…')
  await act(async () => pending.reject(new Error('Fixture rejection')))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'There was an error with the identity provider.'
  )
  expect(provider).toHaveFocus()
  expect(provider).toHaveAttribute('aria-disabled', 'false')
  expect(loginUser).not.toHaveBeenCalled()
})
