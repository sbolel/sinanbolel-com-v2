import {
  getAdditionalUserInfo,
  signInAnonymously,
  type User,
} from 'firebase/auth'
import { auth } from '@/firebase'
import { createSession } from '@/firebase/firestore'
import { logFirebaseError } from '@/firebase/errors'

let pendingInitialization: Promise<User> | null = null

export const startAnonymousChat = (): Promise<User> => {
  if (pendingInitialization) return pendingInitialization

  const initialize = async (): Promise<User> => {
    await auth.authStateReady()
    if (auth.currentUser) return auth.currentUser

    const credential = await signInAnonymously(auth)
    if (getAdditionalUserInfo(credential)?.isNewUser) {
      // Session bookkeeping is independent of chat readiness.
      void createSession(credential.user.uid).catch((error: unknown) => {
        logFirebaseError('create-session', error)
      })
    }
    return credential.user
  }

  const initialization = initialize()
  pendingInitialization = initialization
  const clearPending = () => {
    if (pendingInitialization === initialization) pendingInitialization = null
  }
  void initialization.then(clearPending, clearPending)
  return initialization
}
