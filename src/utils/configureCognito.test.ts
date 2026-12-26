import { Amplify } from 'aws-amplify'
import { Hub } from 'aws-amplify/utils'
import configureCognito from '@/utils/configureCognito'
import CONFIG from '@/utils/config'
import { normalizeCognitoDomain } from '@/utils/normalizeCognitoDomain'

jest.mock('aws-amplify/utils', () => ({ Hub: { listen: jest.fn() } }))

const settings = {
  COGNITO_DOMAIN: ' Example.Auth.us-east-1.amazoncognito.com ',
  COGNITO_REDIRECT_SIGN_IN: 'https://example.com/app',
  COGNITO_REDIRECT_SIGN_OUT: 'https://example.com/auth/login',
  USER_POOL_CLIENT_ID: 'client-id',
  USER_POOL_ID: 'us-east-1_pool',
  IDP_ENABLED: true,
}

beforeEach(() => {
  Object.assign(CONFIG, settings)
})

test('skips Cognito and the OAuth listener with an incomplete pool config', () => {
  CONFIG.USER_POOL_CLIENT_ID = ''
  configureCognito(jest.fn())

  expect(Amplify.configure).not.toHaveBeenCalled()
  expect(Hub.listen).not.toHaveBeenCalled()
})

test.each([
  { IDP_ENABLED: false },
  { COGNITO_DOMAIN: 'example.com/path' },
  { COGNITO_REDIRECT_SIGN_OUT: '' },
  { COGNITO_REDIRECT_SIGN_IN: 'http://example.com/app' },
])(
  'allows credential sign-in with unavailable OAuth settings',
  (invalidSetting) => {
    Object.assign(CONFIG, invalidSetting)
    configureCognito(jest.fn())

    expect(Amplify.configure).toHaveBeenCalledWith({
      Auth: {
        Cognito: {
          userPoolClientId: 'client-id',
          userPoolId: 'us-east-1_pool',
        },
      },
    })
    expect(Hub.listen).not.toHaveBeenCalled()
  }
)

test('subscribes before enabling OAuth and sends only a safe result to startup', () => {
  const callback = jest.fn()
  const stopListening = jest.fn()
  jest.mocked(Hub.listen).mockReturnValue(stopListening)

  expect(configureCognito(callback)).toBe(stopListening)
  expect(Amplify.configure).toHaveBeenCalledWith({
    Auth: {
      Cognito: {
        userPoolId: 'us-east-1_pool',
        userPoolClientId: 'client-id',
        loginWith: {
          oauth: {
            domain: 'example.auth.us-east-1.amazoncognito.com',
            scopes: ['openid', 'email', 'profile'],
            redirectSignIn: ['https://example.com/app'],
            redirectSignOut: ['https://example.com/auth/login'],
            responseType: 'code',
          },
        },
      },
    },
  })
  expect(jest.mocked(Hub.listen).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(Amplify.configure).mock.invocationCallOrder[0]
  )

  const [eventName, listener] = jest.mocked(Hub.listen).mock.calls[0]
  expect(eventName).toBe('auth')
  listener({ channel: 'auth', payload: { event: 'signedIn' } })
  listener({ channel: 'auth', payload: { event: 'signInWithRedirect' } })
  listener({
    channel: 'auth',
    payload: {
      event: 'signInWithRedirect_failure',
      data: new Error('Sensitive provider data'),
    },
  })
  expect(callback.mock.calls).toEqual([['signed-in'], ['failed']])
})

test.each([
  '',
  'https://example.com',
  'example.com/path',
  'example.com:8080',
  '*.example.com',
  'example.com.',
  '127.0.0.1',
  '0x7f.0.0.0x1',
])(
  'rejects Cognito domain %s because it is not a DNS hostname suitable for configuration',
  (value) => expect(normalizeCognitoDomain(value)).toBeUndefined()
)
