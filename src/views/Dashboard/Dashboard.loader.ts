import { fetchUserAttributes } from 'aws-amplify/auth'
import authLoader, { type AuthLoaderData } from '@/router/authLoader'

export interface DashboardLoaderData extends Pick<AuthLoaderData, 'jwtToken'> {
  username: string
}

export default async function dashboardLoader(): Promise<DashboardLoaderData> {
  const { jwtToken, usernameFromClaims, canFetchUserAttributes } =
    await authLoader()
  // Cognito GetUser requires the administrative app-client scope. Hosted
  // OAuth sessions configured with OIDC profile scopes already have claims.
  const attributes = canFetchUserAttributes ? await fetchUserAttributes() : null

  return {
    jwtToken,
    username:
      attributes?.preferred_username ?? attributes?.email ?? usernameFromClaims,
  }
}
