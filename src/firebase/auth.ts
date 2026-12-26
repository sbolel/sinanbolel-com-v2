import {
  indexedDBLocalPersistence,
  setPersistence,
  signInAnonymously,
  signOut,
  type User,
} from 'firebase/auth'
import { auth } from '@/firebase'
import { firebaseErrorCode } from '@/firebase/errors'
import { readCommittedChatUid } from './authPersistence'

const claimKey = 'sinan-chat-signup-v1'
let pendingSignup: Promise<User> | null = null
let confirmedUid: string | null = null
let blockedUid: string | null = null
let writingCredentials = false

const chatError = (code: string, cause?: unknown) =>
  Object.assign(new Error('Chat sign-in is unavailable', { cause }), { code })

export function restoredChatUser(): User | null {
  const user = auth.currentUser
  return user &&
    !writingCredentials &&
    user.uid === confirmedUid &&
    user.uid !== blockedUid
    ? user
    : null
}

function accessClaim<T>(operation: (storage: Storage) => T): T {
  try {
    return operation(window.localStorage)
  } catch (error) {
    throw chatError('chat/signup-storage', error)
  }
}

export async function confirmRestoredChatUser(): Promise<User | null> {
  if (writingCredentials) return null
  const confirmed = restoredChatUser()
  if (confirmed) return confirmed
  const user = auth.currentUser
  if (!user) {
    confirmedUid = null
    return null
  }

  let requiresProof = true
  try {
    requiresProof = accessClaim((storage) => storage.getItem(claimKey)) !== null
  } catch {
    // A storage read failure cannot establish that this is a legacy restore.
  }

  if (requiresProof || user.uid === blockedUid) {
    try {
      if ((await readCommittedChatUid(auth)) !== user.uid) {
        throw new Error('Missing committed Firebase Auth credential')
      }
    } catch (error) {
      throw chatError('chat/signup-unconfirmed', error)
    }
  }

  if (writingCredentials || auth.currentUser?.uid !== user.uid) return null
  confirmedUid = user.uid
  if (blockedUid === user.uid) blockedUid = null
  return user
}

function waitForRestoredUser(): Promise<User> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      unsubscribe()
      reject(chatError('chat/signup-unconfirmed'))
    }, 8000)
    const unsubscribe = auth.onAuthStateChanged(() => {
      void confirmRestoredChatUser().then(
        (user) => {
          if (!user) return
          window.clearTimeout(timeout)
          unsubscribe()
          resolve(user)
        },
        (error: unknown) => {
          window.clearTimeout(timeout)
          unsubscribe()
          reject(error)
        }
      )
    })
  })
}

async function establishChatIdentity(): Promise<User> {
  await auth.authStateReady()
  const existing = await confirmRestoredChatUser()
  if (existing) return existing

  if (navigator.onLine === false) throw chatError('chat/signup-offline')

  let acquired = false
  try {
    if (!navigator.locks?.request) throw chatError('chat/signup-lock')
    return await navigator.locks.request(claimKey, async () => {
      acquired = true
      const shared = await confirmRestoredChatUser()
      if (shared) return shared
      if (accessClaim((storage) => storage.getItem(claimKey)) !== null) {
        return waitForRestoredUser()
      }

      // Use Firebase's normal first-choice browser store so another tab's
      // default Auth instance can observe this UID without a reload.
      let persistedUid: string | null
      try {
        await setPersistence(auth, indexedDBLocalPersistence)
        persistedUid = await readCommittedChatUid(auth, true)
      } catch (error) {
        throw chatError('chat/signup-storage', error)
      }
      const restored = await confirmRestoredChatUser()
      if (restored) return restored
      if (persistedUid) return waitForRestoredUser()

      // The durable reservation doubles as the handoff. It never needs to grow
      // or store a UID after account creation, even if storage hits quota.
      accessClaim((storage) => {
        storage.setItem(claimKey, 'claimed')
        if (storage.getItem(claimKey) !== 'claimed') {
          throw new Error('Chat signup claim was not stored')
        }
      })
      writingCredentials = true
      try {
        const { user } = await signInAnonymously(auth).catch(
          async (error: unknown) => {
            // The SDK can set currentUser before writing the credential.
            const transient = auth.currentUser
            if (transient) {
              blockedUid = transient.uid
              await signOut(auth).catch(() => {})
            } else if (
              [
                'auth/admin-restricted-operation',
                'auth/operation-not-allowed',
              ].includes(firebaseErrorCode(error))
            ) {
              // A definitive provider refusal did not issue a credential.
              accessClaim((storage) => storage.removeItem(claimKey))
              throw chatError('chat/signup-rejected', error)
            }
            throw chatError('chat/signup-unconfirmed', error)
          }
        )

        try {
          if (
            (await readCommittedChatUid(auth)) === user.uid &&
            auth.currentUser?.uid === user.uid
          ) {
            confirmedUid = user.uid
            return user
          }
        } catch (error) {
          blockedUid = user.uid
          throw chatError('chat/signup-unconfirmed', error)
        }
        blockedUid = user.uid
        throw chatError('chat/signup-unconfirmed')
      } finally {
        writingCredentials = false
      }
    })
  } catch (error) {
    if (acquired) throw error
    throw chatError('chat/signup-lock', error)
  }
}

export const currentChatSignup = () => pendingSignup

export function startAnonymousChat(): Promise<User> {
  if (pendingSignup) return pendingSignup
  const signup = establishChatIdentity()
  pendingSignup = signup
  const clear = () => {
    if (pendingSignup === signup) pendingSignup = null
  }
  void signup.then(clear, clear)
  return signup
}
