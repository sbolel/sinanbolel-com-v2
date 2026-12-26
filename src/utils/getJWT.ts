/**
 * Helper to return the Cognito JWT Token from the current session.
 * @module utils/getJWT
 */
import { fetchAuthSession, type AuthTokens } from 'aws-amplify/auth'
import AuthError from '@/errors/AuthError'

/**
 * Get the Cognito JWT Token from the current session.
 * @returns {Promise<string>} The Cognito JWT Token.
 */
export async function getAuthTokens(): Promise<AuthTokens> {
  const session = await fetchAuthSession()

  if (!session?.tokens?.accessToken?.toString()) {
    throw new AuthError().toResponse()
  }

  return session.tokens
}

export default async function getJWT(): Promise<string> {
  return (await getAuthTokens()).accessToken.toString()
}
