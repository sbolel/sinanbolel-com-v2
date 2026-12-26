import { signInWithRedirect, type ConfirmSignInInput } from 'aws-amplify/auth'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import * as yup from 'yup'
import { yupResolver } from '@hookform/resolvers/yup'
import loginUser, {
  confirmLogin,
  type LoginResult,
  type SignInChallenge,
} from '@/actions/loginUser'
import useAuthDispatch from '@/store/auth/useAuthDispatch'
import type { LoginParams } from '@/hooks/types'
import { Routes } from '@/router/constants'

const IDP_ERROR =
  'There was an error with the identity provider. Please try again.'
const FAILURE_MESSAGES = {
  credentials:
    'There was an error logging in. Check your credentials or try again.',
  challenge: 'Could not verify this response. Check it or start sign-in again.',
  restart: 'Your sign-in session expired. Sign in again to continue.',
  unsupported:
    'This account needs an additional action. Contact the account administrator.',
}

const credentialsSchema = yup.object({
  email: yup
    .string()
    .trim()
    .email('Invalid email format')
    .required('Email is required'),
  password: yup.string().required('Password is required'),
})

export default function useSignIn(federatedSignInFailed: boolean) {
  const dispatch = useAuthDispatch()
  const navigate = useNavigate()
  const mounted = useRef(false)
  const attempt = useRef(false)
  const focusCredentials = useRef(false)
  const [pending, setPending] = useState<
    'password' | 'challenge' | 'idp' | null
  >(null)
  const [error, setError] = useState(federatedSignInFailed ? IDP_ERROR : '')
  const [challenge, setChallenge] = useState<SignInChallenge | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const {
    control,
    formState: { isSubmitting },
    handleSubmit,
    resetField,
    setFocus,
  } = useForm<LoginParams>({
    defaultValues: { email: '', password: '' },
    mode: 'onBlur',
    resolver: yupResolver(credentialsSchema),
  })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!challenge && focusCredentials.current) {
      focusCredentials.current = false
      setFocus('email')
    }
  }, [challenge, setFocus])

  async function runAttempt(
    kind: NonNullable<typeof pending>,
    perform: () => Promise<void>
  ) {
    if (attempt.current) return

    attempt.current = true
    setPending(kind)
    setError('')
    try {
      await perform()
    } catch {
      if (mounted.current) {
        setError(kind === 'idp' ? IDP_ERROR : FAILURE_MESSAGES.credentials)
      }
    } finally {
      attempt.current = false
      if (mounted.current) setPending(null)
    }
  }

  async function handleResult(result: LoginResult) {
    if (!mounted.current) return

    switch (result.status) {
      case 'signed-in':
        await navigate(Routes.DASHBOARD, { replace: true })
        break
      case 'challenge':
        setChallenge(result.step)
        setShowPassword(false)
        resetField('password')
        break
      case 'failed':
        setError(FAILURE_MESSAGES[result.reason])
        if (result.reason === 'restart' || result.reason === 'unsupported') {
          focusCredentials.current = challenge !== null
          setChallenge(null)
        }
        break
    }
  }

  return {
    control,
    challenge,
    error,
    pending,
    isSubmitting,
    showPassword,
    setShowPassword,
    onCredentials: handleSubmit((data) =>
      runAttempt('password', async () =>
        handleResult(await loginUser(dispatch, data))
      )
    ),
    onFederatedSignIn: () => runAttempt('idp', signInWithRedirect),
    onChallenge: (input: ConfirmSignInInput) =>
      runAttempt('challenge', async () =>
        handleResult(await confirmLogin(dispatch, input))
      ),
    restart: () => {
      if (attempt.current) return
      focusCredentials.current = true
      setChallenge(null)
      setError('')
    },
  }
}
