import { useContext } from 'react'
import { screen, render, waitFor } from '@testing-library/react'
import { fetchAuthSession } from 'aws-amplify/auth'
import AuthProvider from '@/store/auth/AuthProvider'
import AuthStateContext from '@/store/auth/AuthStateContext'
import CONFIG from '@/utils/config'

const AuthStateProbe = () => {
  const authState = useContext(AuthStateContext)

  return (
    <>
      <div data-testid="jwt-token">{authState.jwtToken ?? ''}</div>
      <div data-testid="auth-error">{authState.error?.message ?? ''}</div>
    </>
  )
}

const Content = () => (
  <AuthProvider>
    <>
      <div>Child component</div>
      <AuthStateProbe />
    </>
  </AuthProvider>
)

jest.mock('aws-amplify/auth', () => ({
  fetchAuthSession: jest.fn(),
}))

const mockFetchAuthSession = jest.mocked(fetchAuthSession)
const userPoolId = CONFIG.USER_POOL_ID

afterEach(() => {
  CONFIG.USER_POOL_ID = userPoolId
})

test('initializes from the current session without forcing another refresh', async () => {
  mockFetchAuthSession.mockResolvedValue({
    tokens: { accessToken: { payload: {}, toString: () => 'fixture-token' } },
  })
  render(<Content />)

  expect(screen.getByText('Child component')).toBeInTheDocument()
  await waitFor(() =>
    expect(screen.getByTestId('jwt-token')).toHaveTextContent('fixture-token')
  )
  expect(mockFetchAuthSession).toHaveBeenCalledTimes(1)
  expect(mockFetchAuthSession).toHaveBeenCalledWith()
})

test('records an unexpected session initialization failure', async () => {
  mockFetchAuthSession.mockRejectedValue(new Error('Initialization error'))
  render(<Content />)

  await waitFor(() =>
    expect(screen.getByTestId('auth-error')).toHaveTextContent(
      'Initialization error'
    )
  )
})

test('renders with no auth request when optional configuration is absent', () => {
  CONFIG.USER_POOL_ID = ''
  render(<Content />)

  expect(screen.getByText('Child component')).toBeInTheDocument()
  expect(mockFetchAuthSession).not.toHaveBeenCalled()
})
