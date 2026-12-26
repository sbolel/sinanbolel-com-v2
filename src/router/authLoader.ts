/**
 * Auth state loader for react-router data routes.
 * @module router/authLoader
 * @see {@link dashboard/Routes}
 */
import { replace } from 'react-router'
import { getAuthTokens } from '@/utils/getJWT'
import { getCognitoOptions } from '@/utils/configureCognito'
import { Routes } from '@/router/constants'

export interface AuthLoaderData {
  jwtToken: string
  usernameFromClaims: string
  canFetchUserAttributes: boolean
}

const authLoader = async (): Promise<AuthLoaderData> => {
  if (!getCognitoOptions()) {
    throw replace(Routes.AUTH_LOGIN)
  }

  try {
    const { accessToken, idToken } = await getAuthTokens()
    const scope = accessToken.payload.scope
    const canFetchUserAttributes =
      typeof scope === 'string' &&
      scope.split(/\s+/).includes('aws.cognito.signin.user.admin')
    const usernameFromClaims = [
      idToken?.payload.preferred_username,
      idToken?.payload.email,
      idToken?.payload['cognito:username'],
      accessToken.payload.username,
    ].find(
      (value): value is string => typeof value === 'string' && value !== ''
    )

    return {
      jwtToken: accessToken.toString(),
      usernameFromClaims: usernameFromClaims ?? '',
      canFetchUserAttributes,
    }
  } catch (error) {
    if (error instanceof Response && [401, 403].includes(error.status)) {
      throw replace(Routes.AUTH_LOGIN)
    }

    throw error
  }
}

export default authLoader
