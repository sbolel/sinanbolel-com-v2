import { fetchUserAttributes } from 'aws-amplify/auth'
import authLoader, { type AuthLoaderData } from '@/router/authLoader'

export interface DashboardLoaderData extends AuthLoaderData {
  username: string
}

export default async function dashboardLoader(): Promise<DashboardLoaderData> {
  const auth = await authLoader()
  const attributes = await fetchUserAttributes()

  return {
    ...auth,
    username: attributes.preferred_username ?? attributes.email ?? '',
  }
}
