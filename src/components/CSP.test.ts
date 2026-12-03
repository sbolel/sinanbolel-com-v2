import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from '@jest/globals'
import firebaseConfig from '../../firebase.json'

const hostingHeaders = firebaseConfig.hosting.headers.flatMap(
  ({ headers }) => headers
)

describe('Content Security Policy rollout', () => {
  it('enforces the existing meta policy during the Report-Only rollout', () => {
    const html = readFileSync(join(__dirname, '../../index.html'), 'utf8')
    const document = new DOMParser().parseFromString(html, 'text/html')
    const meta = document.head.querySelectorAll<HTMLMetaElement>(
      'meta[http-equiv="Content-Security-Policy"]'
    )

    expect(meta).toHaveLength(1)
    expect(meta[0].content).toContain("script-src 'self'")
    expect(meta[0].content).toContain("object-src 'none'")
    expect(hostingHeaders.map(({ key }) => key.toLowerCase())).not.toContain(
      'content-security-policy'
    )
  })

  it('reports against one policy with exact service origins', () => {
    const candidates = hostingHeaders.filter(
      ({ key }) => key.toLowerCase() === 'content-security-policy-report-only'
    )
    expect(candidates).toHaveLength(1)

    const directives = new Map(
      candidates[0].value.split(';').map((directive) => {
        const [name, ...sources] = directive.trim().split(/\s+/)
        return [name, sources]
      })
    )
    expect(directives.get('default-src')).toEqual(["'self'"])
    expect(directives.get('script-src')).toEqual(["'self'"])
    expect(directives.get('frame-ancestors')).toEqual(["'none'"])
    expect(directives.get('object-src')).toEqual(["'none'"])
    expect(directives.get('base-uri')).toEqual(["'self'"])
    expect(directives.get('form-action')).toEqual(["'self'"])
    expect(directives.get('connect-src')?.toSorted()).toEqual([
      "'self'",
      'https://cognito-idp.us-east-1.amazonaws.com',
      'https://firestore.googleapis.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
    ])
  })
})
