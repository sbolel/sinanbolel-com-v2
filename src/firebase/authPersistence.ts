import type { Auth } from 'firebase/auth'

// Firebase Auth stores the default browser credential here. Read it through
// IndexedDB so a successful write request can't be mistaken for a committed
// transaction or satisfied by the SDK's in-memory fallback.
const databaseName = 'firebaseLocalStorageDb'
const storeName = 'firebaseLocalStorage'

export function readCommittedChatUid(
  auth: Pick<Auth, 'app' | 'name'>,
  probeWrite = false
): Promise<string | null> {
  const userKey = [
    'firebase',
    'authUser',
    auth.app.options.apiKey,
    auth.name,
  ].join(':')
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName)
    let db: IDBDatabase | undefined
    let transaction: IDBTransaction | undefined
    let finished = false

    const finish = (error?: unknown, uid: string | null = null) => {
      if (finished) return
      finished = true
      window.clearTimeout(timer)
      db?.close()
      if (error) reject(error)
      else resolve(uid)
    }

    const timer = window.setTimeout(() => {
      finish(new Error('Firebase Auth storage timed out'))
      try {
        transaction?.abort()
      } catch {
        // A transaction that has already finished needs no cleanup.
      }
    }, 5000)

    request.onerror = () =>
      finish(request.error ?? new Error('Could not open Firebase Auth storage'))
    request.onupgradeneeded = () => {
      // The SDK owns this schema. Don't create it from a verification read.
      request.transaction?.abort()
    }
    request.onsuccess = () => {
      db = request.result
      if (finished) {
        db.close()
        return
      }

      try {
        transaction = db.transaction(
          storeName,
          probeWrite ? 'readwrite' : 'readonly'
        )
        const records = transaction.objectStore(storeName)
        const user = records.get(userKey)
        if (probeWrite) {
          // Exercise writes in this store without persisting the probe or
          // touching the credential. The Web Lock serializes these probes.
          const probeKey = 'sinan-chat-signup-write-probe'
          records.add({ fbase_key: probeKey, value: true })
          records.delete(probeKey)
        }

        transaction.onabort = () =>
          finish(
            transaction?.error ?? new Error('Firebase Auth storage aborted')
          )
        transaction.oncomplete = () => {
          const value = user.result?.value
          const uid =
            typeof value?.uid === 'string' &&
            typeof value.stsTokenManager?.refreshToken === 'string' &&
            value.stsTokenManager.refreshToken
              ? value.uid
              : null
          finish(undefined, uid)
        }
      } catch (error) {
        finish(error)
      }
    }
  })
}
