import type { Dispatch } from 'react'
import {
  confirmSignIn,
  signIn,
  type ConfirmSignInInput,
  type SignInOutput,
} from 'aws-amplify/auth'
import { AuthActions } from '@/actions/actionTypes'
import type { LoginParams } from '@/hooks/types'
import type { AuthActionParams } from '@/store/auth/types'
import getJWT from '@/utils/getJWT'

export type SignInChallenge = Extract<
  SignInOutput['nextStep'],
  {
    signInStep:
      | 'CONFIRM_SIGN_IN_WITH_SMS_CODE'
      | 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE'
      | 'CONFIRM_SIGN_IN_WITH_TOTP_CODE'
      | 'CONTINUE_SIGN_IN_WITH_MFA_SELECTION'
      | 'CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION'
      | 'CONTINUE_SIGN_IN_WITH_EMAIL_SETUP'
      | 'CONTINUE_SIGN_IN_WITH_TOTP_SETUP'
      | 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED'
  }
>

export type LoginResult =
  | { status: 'signed-in' }
  | { status: 'challenge'; step: SignInChallenge }
  | {
      status: 'failed'
      reason: 'credentials' | 'challenge' | 'restart' | 'unsupported'
    }

type AuthDispatch = Dispatch<AuthActionParams>

function failure(
  dispatch: AuthDispatch,
  reason: Extract<LoginResult, { status: 'failed' }>['reason']
): LoginResult {
  dispatch({
    type: AuthActions.LOGIN_FAILURE,
    error: new Error('Sign-in failed'),
  })
  return { status: 'failed', reason }
}

async function completeSignIn(
  dispatch: AuthDispatch,
  attempt: () => Promise<SignInOutput>,
  isChallenge = false
): Promise<LoginResult> {
  dispatch({ type: AuthActions.LOGIN_REQUEST })

  try {
    const { isSignedIn, nextStep } = await attempt()

    if (isSignedIn && nextStep.signInStep === 'DONE') {
      const jwtToken = await getJWT()
      dispatch({ type: AuthActions.LOGIN_SUCCESS, payload: { jwtToken } })
      return { status: 'signed-in' }
    }

    if (!isSignedIn) {
      switch (nextStep.signInStep) {
        case 'CONTINUE_SIGN_IN_WITH_MFA_SELECTION':
        case 'CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION':
          if (!nextStep.allowedMFATypes?.length) break
          return { status: 'challenge', step: nextStep }
        case 'CONFIRM_SIGN_IN_WITH_SMS_CODE':
        case 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE':
        case 'CONFIRM_SIGN_IN_WITH_TOTP_CODE':
        case 'CONTINUE_SIGN_IN_WITH_EMAIL_SETUP':
        case 'CONTINUE_SIGN_IN_WITH_TOTP_SETUP':
        case 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED':
          return { status: 'challenge', step: nextStep }
      }
    }

    return failure(dispatch, 'unsupported')
  } catch (error) {
    if (
      isChallenge &&
      error instanceof Error &&
      error.name === 'SignInException'
    ) {
      return failure(dispatch, 'restart')
    }

    return failure(dispatch, isChallenge ? 'challenge' : 'credentials')
  }
}

export default function loginUser(
  dispatch: AuthDispatch,
  credentials: LoginParams
): Promise<LoginResult> {
  return completeSignIn(dispatch, () =>
    signIn({ username: credentials.email, password: credentials.password })
  )
}

export function confirmLogin(
  dispatch: AuthDispatch,
  input: ConfirmSignInInput
): Promise<LoginResult> {
  return completeSignIn(dispatch, () => confirmSignIn(input), true)
}
