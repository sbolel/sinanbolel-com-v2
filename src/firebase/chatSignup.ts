import type { Auth, User } from 'firebase/auth'

const signupKey = 'chat-firebase-signup'

function readSignupAtStartup() {
  try {
    return localStorage.getItem(signupKey)
  } catch {
    return null
  }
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

  if (!navigator.locks) {
    throw Object.assign(new Error('Cross-tab chat signup is unavailable'), {
      code: 'chat/signup-unavailable',
    })
  }

  return navigator.locks.request(signupKey, async () => {
    if (auth.currentUser) return auth.currentUser

    const handoff = localStorage.getItem(signupKey)
    if (handoff && handoff !== signupAtStartup && handoff !== observedUid) {
      return waitForSharedUser(auth)
    }

    // Check that the handoff storage is writable before calling Firebase.
    localStorage.setItem(signupKey, handoff ?? '')
    const user = await signUp()
    localStorage.setItem(signupKey, user.uid)
    noteChatUser(user)
    return user
  })
}
