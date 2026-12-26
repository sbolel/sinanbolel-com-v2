import { describe, expect, it } from '@jest/globals'
import firebaseConfig from '../../firebase.json'
import { getContentSecurityPolicy } from '../../vite-csp-plugin'

const hostingHeaders = firebaseConfig.hosting.headers.flatMap(
  ({ headers }) => headers
)

function directivesFrom(policy: string) {
  return new Map(
    policy.split(';').map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/)
      return [name, sources]
    })
  )
}

describe('application Content Security Policy', () => {
  const fixedConnectionSources = [
    "'self'",
    'https://cognito-idp.us-east-1.amazonaws.com',
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
  ]

  it('allows only exact application service origins and the enabled managed-login origin', () => {
    const directives = directivesFrom(
      getContentSecurityPolicy({
        VITE_IDP_ENABLED: 'true',
        VITE_COGNITO_DOMAIN: '  Login.Example.com  ',
        VITE_USER_POOL_ID: 'eu-west-1_abcd1234',
      })
    )
    expect(directives.get('default-src')).toEqual(["'self'"])
    expect(directives.get('script-src')).toContain("'self'")
    expect(directives.get('object-src')).toEqual(["'none'"])
    expect(directives.get('connect-src')).toEqual([
      "'self'",
      'https://cognito-idp.eu-west-1.amazonaws.com',
      ...fixedConnectionSources.slice(2),
      'https://login.example.com',
    ])
  })

  it.each([
    ['enabled with no hostname', 'true', ''],
    ['enabled with a wildcard', 'true', '*.example.com'],
    ['enabled with a full URL', 'true', 'https://login.example.com'],
    [
      'enabled with injected directives',
      'true',
      'login.example.com; img-src *',
    ],
    ['disabled with a valid hostname', 'false', 'login.example.com'],
  ])(
    'uses fixed application origins when federation is %s',
    (_case, flag, domain) => {
      const directives = directivesFrom(
        getContentSecurityPolicy({
          VITE_IDP_ENABLED: flag,
          VITE_COGNITO_DOMAIN: domain,
        })
      )
      expect(directives.get('connect-src')).toEqual(fixedConnectionSources)
    }
  )
})

describe('Firebase Hosting Content Security Policy', () => {
  it('enforces framing protection using response headers', () => {
    expect(
      hostingHeaders.filter(({ key }) => key === 'Content-Security-Policy')
    ).toEqual([
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ])
    expect(
      hostingHeaders.filter(({ key }) => key === 'X-Frame-Options')
    ).toEqual([{ key: 'X-Frame-Options', value: 'DENY' }])
  })

  it('reports against fixed directives without a connection fallback', () => {
    const candidates = hostingHeaders.filter(
      ({ key }) => key.toLowerCase() === 'content-security-policy-report-only'
    )
    expect(candidates).toHaveLength(1)

    const directives = directivesFrom(candidates[0].value)
    expect(directives.has('default-src')).toBe(false)
    expect(directives.has('connect-src')).toBe(false)
    expect(directives.get('script-src')).toEqual(["'self'"])
    expect(directives.get('object-src')).toEqual(["'none'"])
    expect(directives.get('base-uri')).toEqual(["'self'"])
    expect(directives.get('form-action')).toEqual(["'self'"])
  })
})
