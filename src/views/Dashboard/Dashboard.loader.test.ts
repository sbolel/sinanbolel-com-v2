import { fetchUserAttributes } from 'aws-amplify/auth'
import { getAuthTokens } from '@/utils/getJWT'
import dashboardLoader from './Dashboard.loader'

jest.mock('aws-amplify/auth', () => ({ fetchUserAttributes: jest.fn() }))
jest.mock('@/utils/getJWT')

const accessToken = {
  payload: { scope: 'aws.cognito.signin.user.admin' },
  toString: () => 'jwt-token',
}

beforeEach(() => {
  jest.mocked(getAuthTokens).mockResolvedValue({ accessToken })
})

test('returns the preferred username from current user attributes', async () => {
  jest.mocked(fetchUserAttributes).mockResolvedValue({
    email: 'test@example.com',
    preferred_username: 'test-user',
  })

  await expect(dashboardLoader()).resolves.toEqual({
    jwtToken: 'jwt-token',
    username: 'test-user',
  })
  expect(fetchUserAttributes).toHaveBeenCalled()
})

test('falls back to email when preferred username is unavailable', async () => {
  jest.mocked(fetchUserAttributes).mockResolvedValue({
    email: 'test@example.com',
  })

  await expect(dashboardLoader()).resolves.toEqual({
    jwtToken: 'jwt-token',
    username: 'test@example.com',
  })
})

test('uses the OAuth profile claim when the access token cannot call Cognito GetUser', async () => {
  jest.mocked(getAuthTokens).mockResolvedValue({
    accessToken: { ...accessToken, payload: { scope: 'email openid profile' } },
    idToken: {
      payload: { preferred_username: 'oauth-user' },
      toString: () => 'test-id-token',
    },
  })

  await expect(dashboardLoader()).resolves.toEqual({
    jwtToken: 'jwt-token',
    username: 'oauth-user',
  })
  expect(fetchUserAttributes).not.toHaveBeenCalled()
})

test('waits for auth before retrieving attributes', async () => {
  const tokens = Promise.withResolvers<{ accessToken: typeof accessToken }>()
  jest.mocked(getAuthTokens).mockReturnValue(tokens.promise)
  jest.mocked(fetchUserAttributes).mockResolvedValue({})

  const result = dashboardLoader()
  expect(fetchUserAttributes).not.toHaveBeenCalled()
  tokens.resolve({ accessToken })
  await expect(result).resolves.toMatchObject({ jwtToken: 'jwt-token' })
  expect(fetchUserAttributes).toHaveBeenCalledTimes(1)
})

test('redirects before fetching user attributes for a signed-out visitor', async () => {
  jest
    .mocked(getAuthTokens)
    .mockRejectedValue(new Response(null, { status: 403 }))

  await expect(dashboardLoader()).rejects.toMatchObject({ status: 302 })
  expect(fetchUserAttributes).not.toHaveBeenCalled()
})
