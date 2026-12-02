import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useNavigate } from 'react-router'
import loginUser from '@/actions/loginUser'
import AlertMessage from '@/components/AlertMessage'
import { AlertProvider } from '@/hooks/useAlert'
import SignIn from '@/views/SignIn/SignIn'

jest.mock('@/actions/loginUser')
jest.mock('react-router', () => ({ useNavigate: jest.fn() }))

const navigate = jest.fn()
const credentials = { email: 'user@example.com', password: 'password' }

function setup() {
  const user = userEvent.setup()
  render(
    <AlertProvider>
      <>
        <SignIn />
        <AlertMessage />
      </>
    </AlertProvider>
  )
  return {
    user,
    email: screen.getByRole('textbox', { name: /email/i }),
    password: screen.getByLabelText('Password', { selector: 'input' }),
    submit: screen.getByRole('button', { name: 'Sign In' }),
  }
}

beforeEach(() => {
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
