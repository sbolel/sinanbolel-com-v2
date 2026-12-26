import type { Plugin } from 'vite'
import { normalizeCognitoDomain } from './src/utils/normalizeCognitoDomain'

type Environment = Readonly<Record<string, string | undefined>>

export function getContentSecurityPolicy(env: Environment): string {
  const poolRegion =
    env.VITE_USER_POOL_ID?.match(/^([a-z]{2}(?:-[a-z0-9]+)+-\d+)_\w+$/)?.[1] ??
    'us-east-1'
  const awsDomain = poolRegion.startsWith('cn-')
    ? 'amazonaws.com.cn'
    : 'amazonaws.com'
  const connectSources = [
    "'self'",
    `https://cognito-idp.${poolRegion}.${awsDomain}`,
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
  ]
  const managedLoginDomain = normalizeCognitoDomain(
    env.VITE_COGNITO_DOMAIN ?? ''
  )
  if (env.VITE_IDP_ENABLED === 'true' && managedLoginDomain) {
    const managedLoginOrigin = `https://${managedLoginDomain}`
    if (!connectSources.includes(managedLoginOrigin)) {
      connectSources.push(managedLoginOrigin)
    }
  }

  return [
    "default-src 'self'",
    "script-src 'self' 'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='", // Allow specific inline script hash
    "style-src 'self' 'unsafe-inline'", // unsafe-inline needed for Material-UI
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ')
}

export function cspPlugin(policy: string): Plugin {
  return {
    name: 'csp-plugin',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: policy,
          },
          injectTo: 'head-prepend',
        },
      ]
    },
    configureServer(server) {
      server.middlewares.use((_req, res, next) => {
        res.setHeader('Content-Security-Policy', policy)
        next()
      })
    },
  }
}

export default cspPlugin
