import { Amplify } from 'aws-amplify'
import 'aws-amplify/auth/enable-oauth-listener'
import { Hub } from 'aws-amplify/utils'
import CONFIG from '@/utils/config'
import { normalizeCognitoDomain } from '@/utils/normalizeCognitoDomain'

function redirectUrl(value: string): string | undefined {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return
  }

  if (url.username || url.password || url.hash) return
  if (url.protocol === 'https:') return value
  if (
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  ) {
    return value
  }
}

export function getCognitoOptions() {
  const userPoolId = CONFIG.USER_POOL_ID.trim()
  const userPoolClientId = CONFIG.USER_POOL_CLIENT_ID.trim()

  if (!userPoolId || !userPoolClientId) return

  const domain = normalizeCognitoDomain(CONFIG.COGNITO_DOMAIN)
  const redirectSignIn = redirectUrl(CONFIG.COGNITO_REDIRECT_SIGN_IN)
  const redirectSignOut = redirectUrl(CONFIG.COGNITO_REDIRECT_SIGN_OUT)

  const oauth =
    CONFIG.IDP_ENABLED && domain && redirectSignIn && redirectSignOut
      ? {
          domain,
          scopes: ['openid', 'email', 'profile'],
          redirectSignIn: [redirectSignIn],
          redirectSignOut: [redirectSignOut],
          responseType: 'code' as const,
        }
      : undefined

  return {
    userPoolId,
    userPoolClientId,
    ...(oauth && { loginWith: { oauth } }),
  }
}

export type FederatedSignInResult = 'signed-in' | 'failed'

export default function configureCognito(
  onFederatedSignIn: (result: FederatedSignInResult) => void
) {
  const Cognito = getCognitoOptions()
  if (!Cognito) return

  // Amplify starts processing a returned OAuth redirect during configuration.
  const stopListening = Cognito.loginWith
    ? Hub.listen('auth', ({ payload }) => {
        if (payload.event === 'signInWithRedirect') {
          onFederatedSignIn('signed-in')
        } else if (payload.event === 'signInWithRedirect_failure') {
          onFederatedSignIn('failed')
        }
      })
    : undefined

  Amplify.configure({ Auth: { Cognito } })
  return stopListening
}
