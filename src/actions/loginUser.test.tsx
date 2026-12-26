import { confirmSignIn, fetchAuthSession, signIn } from 'aws-amplify/auth'
import { AuthActions } from '@/actions/actionTypes'
import loginUser, { confirmLogin } from '@/actions/loginUser'

jest.mock('aws-amplify/auth', () => ({
  confirmSignIn: jest.fn(),
  fetchAuthSession: jest.fn(),
  signIn: jest.fn(),
}))

const dispatch = jest.fn()
const credentials = { email: 'user@example.com', password: 'password' }
const session = {
  tokens: { accessToken: { payload: {}, toString: () => 'test-token' } },
}
const done = { isSignedIn: true, nextStep: { signInStep: 'DONE' } } as const

test('reports success only after Amplify provides a completed sign-in and access token', async () => {
  jest.mocked(signIn).mockResolvedValue(done)
  jest.mocked(fetchAuthSession).mockResolvedValue(session)

  await expect(loginUser(dispatch, credentials)).resolves.toEqual({
    status: 'signed-in',
  })
  expect(signIn).toHaveBeenCalledWith({
    username: credentials.email,
    password: credentials.password,
  })
  expect(dispatch).toHaveBeenNthCalledWith(1, {
    type: AuthActions.LOGIN_REQUEST,
  })
  expect(dispatch).toHaveBeenNthCalledWith(2, {
    type: AuthActions.LOGIN_SUCCESS,
    payload: { jwtToken: 'test-token' },
  })
})

test('returns a safe failure for a rejected password without attempting to read a session', async () => {
  jest.mocked(signIn).mockRejectedValue(new Error('Sensitive service detail'))

  await expect(loginUser(dispatch, credentials)).resolves.toEqual({
    status: 'failed',
    reason: 'credentials',
  })
  expect(fetchAuthSession).not.toHaveBeenCalled()
  expect(dispatch).toHaveBeenLastCalledWith({
    type: AuthActions.LOGIN_FAILURE,
    error: new Error('Sign-in failed'),
  })
})

test.each([
  {},
  { tokens: { accessToken: { payload: {}, toString: () => '' } } },
])(
  'reports failure when completed sign-in does not have an access token',
  async (result) => {
    jest.mocked(signIn).mockResolvedValue(done)
    jest.mocked(fetchAuthSession).mockResolvedValue(result)

    await expect(loginUser(dispatch, credentials)).resolves.toMatchObject({
      status: 'failed',
    })
    expect(dispatch).toHaveBeenLastCalledWith({
      type: AuthActions.LOGIN_FAILURE,
      error: new Error('Sign-in failed'),
    })
  }
)

test('returns a supported challenge without consuming session tokens', async () => {
  const nextStep = { signInStep: 'CONFIRM_SIGN_IN_WITH_TOTP_CODE' } as const
  jest.mocked(signIn).mockResolvedValue({ isSignedIn: false, nextStep })

  await expect(loginUser(dispatch, credentials)).resolves.toEqual({
    status: 'challenge',
    step: nextStep,
  })
  expect(fetchAuthSession).not.toHaveBeenCalled()
  expect(dispatch).toHaveBeenCalledTimes(1)
})

test('returns a recovery failure when a different account flow is required', async () => {
  jest.mocked(signIn).mockResolvedValue({
    isSignedIn: false,
    nextStep: { signInStep: 'RESET_PASSWORD' },
  })

  await expect(loginUser(dispatch, credentials)).resolves.toEqual({
    status: 'failed',
    reason: 'unsupported',
  })
  expect(fetchAuthSession).not.toHaveBeenCalled()
})

test('confirms a sign-in challenge through the same token check', async () => {
  jest.mocked(confirmSignIn).mockResolvedValue(done)
  jest.mocked(fetchAuthSession).mockResolvedValue(session)

  await expect(
    confirmLogin(dispatch, { challengeResponse: '012345' })
  ).resolves.toEqual({ status: 'signed-in' })
  expect(confirmSignIn).toHaveBeenCalledWith({ challengeResponse: '012345' })
  expect(dispatch).toHaveBeenLastCalledWith({
    type: AuthActions.LOGIN_SUCCESS,
    payload: { jwtToken: 'test-token' },
  })
})

test('asks the user to restart when Amplify no longer has the challenge session', async () => {
  const expired = new Error('No active sign-in session')
  expired.name = 'SignInException'
  jest.mocked(confirmSignIn).mockRejectedValue(expired)

  await expect(
    confirmLogin(dispatch, { challengeResponse: '123456' })
  ).resolves.toEqual({ status: 'failed', reason: 'restart' })
})
