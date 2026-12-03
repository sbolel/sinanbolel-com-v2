/**
 * @module views/SignIn/useSignIn
 */
import { signInWithRedirect } from 'aws-amplify/auth'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import * as yup from 'yup'
import { yupResolver } from '@hookform/resolvers/yup'
import loginUser from '@/actions/loginUser'
import useAuthDispatch from '@/store/auth/useAuthDispatch'
import {
  TFieldValues,
  TContext,
  useSignInReturnType,
} from '@/views/SignIn/SignIn.interfaces'
import { Routes } from '@/router/constants'

const useSignIn = (): useSignInReturnType => {
  const dispatch = useAuthDispatch()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const pending = useRef(false)
  const active = useRef(false)

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  const [showPassword, setShowPassword] = useState<boolean>(false)

  const {
    clearErrors,
    control,
    formState,
    formState: { errors },
    handleSubmit: handleSubmitInternal,
    getFieldState,
    getValues,
    register,
    reset,
    resetField,
    setError,
    setFocus,
    setValue,
    trigger,
    unregister,
    watch,
    subscribe,
  } = useForm<TFieldValues, TContext>({
    defaultValues: {
      email: '',
      password: '',
    },
    mode: 'onBlur',
    resolver: yupResolver(
      yup.object().shape({
        email: yup
          .string()
          .email('Invalid email format')
          .required('Email is required'),
        password: yup
          .string()
          .min(8, 'Password must be at least 8 characters')
          .required('Password is required'),
      })
    ),
  })

  const runAttempt = useCallback(
    async (perform: () => Promise<void>, failureMessage: string) => {
      if (pending.current) return
      pending.current = true
      setLoading(true)
      setErrorMessage(null)

      try {
        await perform()
      } catch {
        if (active.current) setErrorMessage(failureMessage)
      } finally {
        pending.current = false
        if (active.current) setLoading(false)
      }
    },
    []
  )

  const handleFederatedSignIn = () =>
    runAttempt(
      signInWithRedirect,
      'There was an error with the identity provider.'
    )

  const handleSubmit = handleSubmitInternal((credentials) =>
    runAttempt(async () => {
      const user = await loginUser(dispatch, credentials)
      if (!user) throw new Error('Sign-in failed')
      if (active.current) await navigate(Routes.DASHBOARD)
    }, 'There was an error logging in. Please try again.')
  )

  return {
    loading,
    errorMessage,
    showPassword,
    setShowPassword,
    control,
    errors,
    formState,
    clearErrors,
    getFieldState,
    getValues,
    handleFederatedSignIn,
    handleSubmit,
    register,
    reset,
    resetField,
    setError,
    setFocus,
    setValue,
    trigger,
    unregister,
    watch,
    subscribe,
  }
}

export default useSignIn
