import { fetchUserAttributes } from 'aws-amplify/auth'
import getJWT from '@/utils/getJWT'
import dashboardLoader from './Dashboard.loader'

jest.mock('aws-amplify/auth', () => ({
  fetchUserAttributes: jest.fn(),
}))

jest.mock('@/utils/getJWT')

beforeEach(() => jest.mocked(getJWT).mockResolvedValue('jwt-token'))

test('returns preferred username from current user attributes', async () => {
  ;(fetchUserAttributes as jest.Mock).mockResolvedValue({
    email: 'test@example.com',
    preferred_username: 'test-user',
  })
  const data = await dashboardLoader()
  expect(fetchUserAttributes).toHaveBeenCalled()
  expect(data).toEqual({ jwtToken: 'jwt-token', username: 'test-user' })
})

test('falls back to email when preferred username is unavailable', async () => {
  ;(fetchUserAttributes as jest.Mock).mockResolvedValue({
    email: 'test@example.com',
  })
  const data = await dashboardLoader()
  expect(data).toEqual({ jwtToken: 'jwt-token', username: 'test@example.com' })
})

test('redirects before fetching user attributes for a signed-out visitor', async () => {
  jest.mocked(getJWT).mockRejectedValue(new Response(null, { status: 403 }))
  await expect(dashboardLoader()).rejects.toMatchObject({ status: 302 })
  expect(fetchUserAttributes).not.toHaveBeenCalled()
})
