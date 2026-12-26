import { matchRoutes } from 'react-router'
import { appRoutes } from './router'
import authLoader from './authLoader'
import { RouteIds, Routes } from './constants'
import { getAuthTokens } from '@/utils/getJWT'

jest.mock('@/utils/getJWT')

test('matches the dashboard index beneath its protected layout', () => {
  expect(
    matchRoutes(appRoutes, Routes.DASHBOARD)?.map(({ route }) => route.id)
  ).toEqual(
    expect.arrayContaining([
      RouteIds.ROOT,
      RouteIds.PROTECTED,
      RouteIds.DASHBOARD,
    ])
  )
})

test('authLoader extracts the typed dashboard access data', async () => {
  jest.mocked(getAuthTokens).mockResolvedValue({
    accessToken: {
      payload: {
        username: 'fixture-user',
        scope: 'aws.cognito.signin.user.admin',
      },
      toString: () => 'jwt-token',
    },
  })

  await expect(authLoader()).resolves.toEqual({
    jwtToken: 'jwt-token',
    usernameFromClaims: 'fixture-user',
    canFetchUserAttributes: true,
  })
})

test.each([401, 403])(
  'authLoader redirects authentication status %s to sign-in',
  async (status) => {
    jest.mocked(getAuthTokens).mockRejectedValue(new Response(null, { status }))

    const result: unknown = await authLoader().catch((error: unknown) => error)
    expect(result).toBeInstanceOf(Response)
    const response = result as Response
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe(Routes.AUTH_LOGIN)
  }
)

test('lets a service failure reach the route error boundary', async () => {
  const failure = new Error('Cognito service unavailable')
  jest.mocked(getAuthTokens).mockRejectedValue(failure)
  await expect(authLoader()).rejects.toBe(failure)
})
