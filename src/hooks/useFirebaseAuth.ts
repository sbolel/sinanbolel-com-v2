import { useState, useEffect, useCallback, useRef } from 'react'
import type { User } from 'firebase/auth'
import { auth } from '@/firebase'
import { startAnonymousChat } from '@/firebase/auth'
import { noteChatUser } from '@/firebase/chatSignup'
import {
  CHAT_SIGNUP_LOCKS_UNAVAILABLE,
  CHAT_SIGNUP_STORAGE_UNAVAILABLE,
  firebaseErrorCode,
  logFirebaseError,
} from '@/firebase/errors'

export interface FirebaseAuthState {
  user: User | null
  status:
    | 'initializing'
    | 'consent-required'
    | 'connecting'
    | 'ready'
    | 'restore-error'
    | 'error'
  error: string | null
}

export interface FirebaseAuthResult extends FirebaseAuthState {
  startChat: () => void
  retry: () => void
}

const initializingAuth: FirebaseAuthState = {
  user: null,
  status: 'initializing',
  error: null,
}

const consentRequired: FirebaseAuthState = {
  user: null,
  status: 'consent-required',
  error: null,
}

const observedAuth = (user: User | null): FirebaseAuthState =>
  user ? { user, status: 'ready', error: null } : consentRequired

const reloadChatPage = () => window.location.reload()

const useFirebaseAuth = (reloadPage = reloadChatPage): FirebaseAuthResult => {
  const [state, setState] = useState(initializingAuth)
  const subscription = useRef<{ pending: symbol | null } | null>(null)

  useEffect(() => {
    const observer = { pending: null }
    subscription.current = observer
    let restored = false
    // The first notification arrives after Firebase restores saved auth.
    const unsubscribe = auth.onAuthStateChanged(
      (user) => {
        if (
          subscription.current !== observer ||
          user?.uid !== auth.currentUser?.uid
        )
          return

        restored = true
        if (user) {
          noteChatUser(user)
          observer.pending = null
          setState(observedAuth(user))
          return
        }

        setState((current) =>
          current.status === 'connecting' || current.status === 'error'
            ? current
            : consentRequired
        )
      },
      (error) => {
        if (subscription.current !== observer || restored) return
        logFirebaseError('restore-chat-auth', error)
        setState({
          user: null,
          status: 'restore-error',
          error: firebaseErrorCode(error),
        })
      }
    )
    return () => {
      subscription.current = null
      unsubscribe()
    }
  }, [])

  const connect = useCallback(() => {
    const observer = subscription.current
    if (!observer || observer.pending !== null) return
    if (auth.currentUser) {
      setState(observedAuth(auth.currentUser))
      return
    }

    const request = Symbol()
    observer.pending = request
    setState({ user: null, status: 'connecting', error: null })

    const finish = () => {
      if (subscription.current !== observer || observer.pending !== request) {
        return false
      }
      observer.pending = null
      return true
    }

    void startAnonymousChat().then(
      () => {
        if (finish()) setState(observedAuth(auth.currentUser))
      },
      (error: unknown) => {
        if (!finish()) return
        if (auth.currentUser) {
          setState(observedAuth(auth.currentUser))
          return
        }

        logFirebaseError('connect-chat', error)
        const code = firebaseErrorCode(error)
        setState({
          user: null,
          status: code === 'chat/auth-sync-timeout' ? 'restore-error' : 'error',
          error: code,
        })
      }
    )
  }, [])

  const startChat = useCallback(() => {
    if (state.status === 'consent-required') connect()
  }, [state.status, connect])
  const retry = useCallback(() => {
    if (
      state.status === 'restore-error' ||
      state.error === CHAT_SIGNUP_STORAGE_UNAVAILABLE
    ) {
      reloadPage()
    } else if (
      state.status === 'error' &&
      state.error !== CHAT_SIGNUP_LOCKS_UNAVAILABLE
    ) {
      connect()
    }
  }, [state.status, state.error, connect, reloadPage])

  return { ...state, startChat, retry }
}

export default useFirebaseAuth
