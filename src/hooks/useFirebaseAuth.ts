import { useState, useEffect, useCallback, useRef } from 'react'
import type { User } from 'firebase/auth'
import { auth } from '@/firebase'
import {
  confirmRestoredChatUser,
  currentChatSignup,
  restoredChatUser,
  startAnonymousChat,
} from '@/firebase/auth'
import { firebaseErrorCode, logFirebaseError } from '@/firebase/errors'

type AuthState =
  | { status: 'initializing' | 'consent' | 'connecting'; user: null }
  | { status: 'ready'; user: User }
  | { status: 'error' | 'restore-error'; user: null; error: string }

interface DialogLifetime {
  signup: Promise<User> | null
}

const useFirebaseAuth = () => {
  const [state, setState] = useState<AuthState>(() => ({
    user: null,
    status: currentChatSignup() ? 'connecting' : 'initializing',
  }))
  const lifetime = useRef<DialogLifetime | null>(null)

  const observeSignup = useCallback((signup: Promise<User>) => {
    const dialog = lifetime.current
    if (!dialog || dialog.signup) return
    dialog.signup = signup

    const reportResult = (failure: { error: unknown } | null) => {
      if (lifetime.current !== dialog || dialog.signup !== signup) return
      dialog.signup = null
      const user = restoredChatUser()
      if (user) {
        setState({ user, status: 'ready' })
      } else if (failure) {
        logFirebaseError('connect-chat', failure.error)
        setState({
          user: null,
          status: 'error',
          error: firebaseErrorCode(failure.error),
        })
      } else {
        setState({ user: null, status: 'consent' })
      }
    }

    void signup.then(
      () => reportResult(null),
      (error: unknown) => reportResult({ error })
    )
  }, [])

  useEffect(() => {
    const dialog: DialogLifetime = { signup: null }
    lifetime.current = dialog
    let version = 0
    const unsubscribe = auth.onAuthStateChanged(
      () => {
        const request = ++version
        const observedUid = auth.currentUser?.uid
        // Remove the previous conversation while the replacement UID is
        // being checked against browser persistence.
        setState((current) =>
          current.status === 'ready' && current.user.uid !== observedUid
            ? { user: null, status: 'initializing' }
            : current
        )
        void confirmRestoredChatUser().then(
          (user) => {
            if (lifetime.current !== dialog || request !== version) return
            if (user) {
              dialog.signup = null
              setState({ user, status: 'ready' })
            } else {
              setState((current) =>
                current.status === 'connecting' || current.status === 'error'
                  ? current
                  : { user: null, status: 'consent' }
              )
            }
          },
          (error: unknown) => {
            if (lifetime.current !== dialog || request !== version) return
            logFirebaseError('verify-chat-auth', error)
            setState({
              user: null,
              status: 'error',
              error: firebaseErrorCode(error),
            })
          }
        )
      },
      (error: unknown) => {
        if (lifetime.current !== dialog || version !== 0) return
        logFirebaseError('restore-chat-auth', error)
        setState({
          user: null,
          status: 'restore-error',
          error: firebaseErrorCode(error),
        })
      }
    )

    // A new dialog can appear while an earlier Start action is still writing
    // credentials. Observe that same operation without starting another one.
    const pending = currentChatSignup()
    if (pending) observeSignup(pending)

    return () => {
      lifetime.current = null
      unsubscribe()
    }
  }, [observeSignup])

  const connect = useCallback(() => {
    const dialog = lifetime.current
    if (
      !dialog ||
      dialog.signup ||
      (state.status !== 'consent' && state.status !== 'error')
    )
      return
    setState({ user: null, status: 'connecting' })
    observeSignup(startAnonymousChat())
  }, [observeSignup, state.status])

  return { ...state, connect }
}

export default useFirebaseAuth
