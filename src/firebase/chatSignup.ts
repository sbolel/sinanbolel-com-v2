import type { Auth, User } from 'firebase/auth'
import {
  CHAT_SIGNUP_LOCKS_UNAVAILABLE,
  CHAT_SIGNUP_STORAGE_UNAVAILABLE,
} from '@/firebase/errors'

const signupKey = 'chat-firebase-signup'

function readSignupAtStartup() {
  try {
    return localStorage.getItem(signupKey)
  } catch {
    return null
  }
}

function withSignupStorage<T>(operation: (storage: Storage) => T): T {
  try {
    return operation(localStorage)
  } catch (cause) {
    throw Object.assign(
      new Error('Chat signup storage is unavailable', { cause }),
      {
        code: CHAT_SIGNUP_STORAGE_UNAVAILABLE,
      }
    )
  }
}

async function withSignupLock<T>(operation: () => Promise<T>): Promise<T> {
  let acquired = false
  try {
    const locks = navigator.locks
    if (typeof locks?.request === 'function') {
      return await locks.request(signupKey, () => {
        acquired = true
        return operation()
      })
    }
  } catch (error) {
    if (acquired) throw error
  }
  throw Object.assign(new Error('Cross-tab chat signup is unavailable'), {
    code: CHAT_SIGNUP_LOCKS_UNAVAILABLE,
  })
}

// Loaded before Firebase Auth starts restoring browser persistence. A handoff
// already present then is covered by that initial restoration.
const signupAtStartup = readSignupAtStartup()
let observedUid: string | null = null

export function noteChatUser(user: User) {
  observedUid = user.uid
}

function waitForSharedUser(auth: Auth): Promise<User> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      unsubscribe()
      reject(
        Object.assign(new Error('Firebase did not synchronize the chat user'), {
          code: 'chat/auth-sync-timeout',
        })
      )
    }, 10000)
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (!user || auth.currentUser?.uid !== user.uid) return
      window.clearTimeout(timeout)
      unsubscribe()
      noteChatUser(user)
      resolve(user)
    })
  })
}

export async function coordinateChatSignup(
  auth: Auth,
  signUp: () => Promise<User>
): Promise<User> {
  await auth.authStateReady()
  if (auth.currentUser) return auth.currentUser

  return withSignupLock(async () => {
    if (auth.currentUser) return auth.currentUser

    const handoff = withSignupStorage((storage) => storage.getItem(signupKey))
    if (handoff && handoff !== signupAtStartup && handoff !== observedUid) {
      return waitForSharedUser(auth)
    }

    // Check that the handoff storage is writable before calling Firebase.
    withSignupStorage((storage) => storage.setItem(signupKey, handoff ?? ''))
    const user = await signUp()
    withSignupStorage((storage) => storage.setItem(signupKey, user.uid))
    noteChatUser(user)
    return user
  })
}
