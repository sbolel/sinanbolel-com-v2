import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import {
  confirmSignIn,
  fetchAuthSession,
  fetchUserAttributes,
  signIn,
  signInWithRedirect,
  type SignInOutput,
} from 'aws-amplify/auth'
import CONFIG from '@/utils/config'
import { appRoutes } from '@/router/router'

jest.mock('@/views/Home/Home.module.scss', () => ({}), { virtual: true })
jest.mock('aws-amplify/auth', () => ({
  confirmSignIn: jest.fn(),
  fetchAuthSession: jest.fn(),
  fetchUserAttributes: jest.fn(),
  signIn: jest.fn(),
  signInWithRedirect: jest.fn(),
}))

const credentials = { email: 'user@example.com', password: 'password' }
const done = { isSignedIn: true, nextStep: { signInStep: 'DONE' } } as const
const defaultConfig = { ...CONFIG }

beforeEach(() => {
  Object.assign(CONFIG, defaultConfig)
  jest.mocked(fetchAuthSession).mockResolvedValue({})
})

afterEach(() => {
  Object.assign(CONFIG, defaultConfig)
})

function enableFederation() {
  Object.assign(CONFIG, {
    IDP_ENABLED: true,
    COGNITO_DOMAIN: 'example.auth.us-east-1.amazoncognito.com',
    COGNITO_REDIRECT_SIGN_IN: 'https://example.com/app',
    COGNITO_REDIRECT_SIGN_OUT: 'https://example.com/auth/login',
  })
}

function provideSession() {
  jest.mocked(fetchAuthSession).mockResolvedValue({
    tokens: {
      accessToken: {
        payload: { scope: 'aws.cognito.signin.user.admin' },
        toString: () => 'test-token',
      },
    },
  })
  jest.mocked(fetchUserAttributes).mockResolvedValue({
    preferred_username: 'fixture-user',
  })
}

function setup(state?: { federatedSignInFailed: boolean }) {
  const user = userEvent.setup()
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [{ pathname: '/auth/login', state }],
  })
  render(<RouterProvider router={router} />)
  return { router, user }
}

async function enterCredentials(user: ReturnType<typeof userEvent.setup>) {
  const email = await screen.findByRole('textbox', { name: 'Email' })
  const password = screen.getByLabelText(/^Password/, { selector: 'input' })
  await user.type(email, credentials.email)
  await user.type(password, credentials.password)
  return { email, password }
}

test('validates missing credentials and focuses the invalid email field', async () => {
  const { user } = setup()
  const email = await screen.findByRole('textbox', { name: 'Email' })
  await user.type(email, 'invalid')
  await user.click(screen.getByRole('button', { name: 'Sign In' }))

  expect(await screen.findByText('Invalid email format')).toBeInTheDocument()
  expect(screen.getByText('Password is required')).toBeInTheDocument()
  expect(email).toHaveFocus()
  expect(signIn).not.toHaveBeenCalled()
})

test('associates form directions and announces validation feedback on blur', async () => {
  const { user } = setup()
  const form = await screen.findByRole('form', { name: 'Sign in' })
  expect(form).toHaveAccessibleDescription('Please sign-in to your account.')
  const email = within(form).getByRole('textbox', { name: 'Email' })
  const password = within(form).getByLabelText(/^Password/, {
    selector: 'input',
  })
  expect(email).toBeRequired()
  expect(password).toBeRequired()
  await user.type(email, 'invalid')
  await user.tab()
  const feedback = await within(form).findByText('Invalid email format')
  expect(feedback).toHaveAttribute('aria-live', 'polite')
  expect(email).toHaveAccessibleDescription('Invalid email format')
  expect(password).toHaveFocus()
})

test.each(['button', 'Enter'])(
  'opens Dashboard after valid credentials via %s',
  async (method) => {
    jest.mocked(signIn).mockImplementation(async () => {
      provideSession()
      return done
    })
    const { router, user } = setup()
    await enterCredentials(user)
    if (method === 'button')
      await user.click(screen.getByRole('button', { name: 'Sign In' }))
    else await user.keyboard('{Enter}')

    expect(
      await screen.findByRole('heading', { name: 'Welcome User fixture-user' })
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/app')
    expect(signIn).toHaveBeenCalledTimes(1)
    expect(signIn).toHaveBeenCalledWith({
      username: credentials.email,
      password: credentials.password,
    })
  }
)

test('keeps a rejected credential attempt on sign-in and permits retry', async () => {
  const response = Promise.withResolvers<SignInOutput>()
  jest.mocked(signIn).mockReturnValueOnce(response.promise)
  const { router, user } = setup()
  const { email, password } = await enterCredentials(user)
  await user.keyboard('{Enter}')

  const form = screen.getByRole('form', { name: 'Sign in' })
  expect(form).toHaveAttribute('aria-busy', 'true')
  expect(screen.getByText('Signing in…')).toHaveAttribute('role', 'status')
  await user.keyboard('{Enter}')
  expect(signIn).toHaveBeenCalledTimes(1)

  await act(async () => response.reject(new Error('Sensitive service detail')))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'There was an error logging in.'
  )
  expect(screen.queryByText('Sensitive service detail')).not.toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/auth/login')
  expect(form).toHaveAttribute('aria-busy', 'false')
  expect(password).toHaveFocus()
  expect(email).toHaveValue(credentials.email)

  jest.mocked(signIn).mockImplementation(async () => {
    provideSession()
    return done
  })
  await user.keyboard('{Enter}')
  expect(
    await screen.findByRole('heading', { name: 'Welcome User fixture-user' })
  ).toBeInTheDocument()
})

test.each([
  ['CONFIRM_SIGN_IN_WITH_SMS_CODE', 'Enter the code sent by text message.'],
  ['CONFIRM_SIGN_IN_WITH_EMAIL_CODE', 'Enter the code sent to your email.'],
  [
    'CONFIRM_SIGN_IN_WITH_TOTP_CODE',
    'Enter the code from your authenticator app.',
  ],
] as const)(
  'completes %s and allows a wrong-code retry',
  async (signInStep, help) => {
    jest.mocked(signIn).mockResolvedValue({
      isSignedIn: false,
      nextStep: { signInStep },
    })
    jest
      .mocked(confirmSignIn)
      .mockRejectedValueOnce(new Error('Sensitive verification detail'))
      .mockImplementationOnce(async () => {
        provideSession()
        return done
      })

    const { router, user } = setup()
    await enterCredentials(user)
    await user.keyboard('{Enter}')

    const challenge = await screen.findByRole('heading', {
      name: 'Verify your sign-in',
    })
    expect(challenge).toHaveFocus()
    expect(router.state.location.pathname).toBe('/auth/login')
    expect(fetchUserAttributes).not.toHaveBeenCalled()
    expect(
      screen.queryByLabelText(/^Password/, { selector: 'input' })
    ).not.toBeInTheDocument()

    const code = screen.getByRole('textbox', { name: /verification code/i })
    expect(code).toHaveAccessibleDescription(help)
    await user.type(code, '000000{Enter}')
    expect(
      await screen.findByText(
        'Could not verify this response. Check it or start sign-in again.'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Sensitive verification detail')
    ).not.toBeInTheDocument()
    await user.clear(code)
    await user.type(code, '012345{Enter}')

    expect(
      await screen.findByRole('heading', { name: 'Welcome User fixture-user' })
    ).toBeInTheDocument()
    expect(confirmSignIn).toHaveBeenLastCalledWith({
      challengeResponse: '012345',
    })
  }
)

test('sends the new password and requested attributes, then follows a second challenge', async () => {
  jest.mocked(signIn).mockResolvedValue({
    isSignedIn: false,
    nextStep: {
      signInStep: 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED',
      missingAttributes: ['given_name'],
    },
  })
  jest
    .mocked(confirmSignIn)
    .mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: { signInStep: 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE' },
    })
    .mockImplementationOnce(async () => {
      provideSession()
      return done
    })

  const { user } = setup()
  await enterCredentials(user)
  await user.keyboard('{Enter}')
  expect(
    await screen.findByRole('heading', { name: 'Set a new password' })
  ).toHaveFocus()
  await user.type(
    screen.getByLabelText(/new password/i, { selector: 'input' }),
    'fixture-new-password'
  )
  await user.type(
    screen.getByRole('textbox', { name: /given name/i }),
    'Fixture'
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))

  expect(
    await screen.findByRole('heading', { name: 'Verify your sign-in' })
  ).toHaveFocus()
  expect(confirmSignIn).toHaveBeenNthCalledWith(1, {
    challengeResponse: 'fixture-new-password',
    options: { userAttributes: { given_name: 'Fixture' } },
  })
  await user.type(
    screen.getByRole('textbox', { name: /verification code/i }),
    '012345{Enter}'
  )
  expect(
    await screen.findByRole('heading', { name: 'Welcome User fixture-user' })
  ).toBeInTheDocument()
})

test('lets the user select and set up an authenticator before signing in', async () => {
  jest.mocked(signIn).mockResolvedValue({
    isSignedIn: false,
    nextStep: {
      signInStep: 'CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION',
      allowedMFATypes: ['EMAIL', 'TOTP'],
    },
  })
  jest
    .mocked(confirmSignIn)
    .mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: {
        signInStep: 'CONTINUE_SIGN_IN_WITH_TOTP_SETUP',
        totpSetupDetails: {
          sharedSecret: 'fixture-setup-key',
          getSetupUri: () => new URL('otpauth://totp/fixture'),
        },
      },
    })
    .mockImplementationOnce(async () => {
      provideSession()
      return done
    })

  const { user } = setup()
  await enterCredentials(user)
  await user.keyboard('{Enter}')
  await user.click(
    await screen.findByRole('combobox', { name: /verification method/i })
  )
  await user.click(
    within(screen.getByRole('listbox')).getByRole('option', {
      name: 'Authenticator app',
    })
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(await screen.findByText('fixture-setup-key')).toBeInTheDocument()
  expect(confirmSignIn).toHaveBeenNthCalledWith(1, {
    challengeResponse: 'TOTP',
  })

  await user.type(
    screen.getByRole('textbox', { name: /verification code/i }),
    '012345{Enter}'
  )
  expect(
    await screen.findByRole('heading', { name: 'Welcome User fixture-user' })
  ).toBeInTheDocument()
  expect(screen.queryByText('fixture-setup-key')).not.toBeInTheDocument()
})

test('shows safe feedback for an IdP launch failure and returned failure', async () => {
  enableFederation()
  const pending = Promise.withResolvers<void>()
  jest.mocked(signInWithRedirect).mockReturnValueOnce(pending.promise)
  const { router, user } = setup({ federatedSignInFailed: true })
  const idp = await screen.findByRole('button', { name: 'Login with IDP' })
  expect(screen.getByRole('alert')).toHaveTextContent(
    'There was an error with the identity provider.'
  )
  await user.click(idp)
  expect(screen.getByText('Opening identity provider…')).toHaveAttribute(
    'role',
    'status'
  )
  await act(async () => pending.reject(new Error('Sensitive OAuth error')))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'There was an error with the identity provider.'
  )
  expect(screen.queryByText('Sensitive OAuth error')).not.toBeInTheDocument()
  expect(idp).toHaveAttribute('aria-disabled', 'false')
  expect(router.state.location.pathname).toBe('/auth/login')
})

test('shows a recovery link when Cognito settings are absent', async () => {
  CONFIG.USER_POOL_ID = ''
  const { user } = setup()
  expect(await screen.findByText('Sign-in is unavailable.')).toBeInTheDocument()
  expect(screen.queryByRole('form')).not.toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Back to home' }))
  expect(
    await screen.findByRole('heading', { name: 'Sinan Bolel' })
  ).toBeInTheDocument()
  expect(fetchAuthSession).not.toHaveBeenCalled()
}, 15000)
