import assert from 'node:assert/strict'
import process from 'node:process'
import { test } from 'node:test'
import { deleteApp, initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  signInAnonymously,
  signOut,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore'

const projectId = 'demo-sinan-chat-tests'

function connectClient(t, name) {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
  assert.equal(authHost, '127.0.0.1:9099')
  assert.equal(firestoreHost, '127.0.0.1:8080')

  const app = initializeApp({ projectId, apiKey: 'demo-api-key' }, name)
  t.after(() => deleteApp(app))
  const auth = getAuth(app)
  const db = getFirestore(app)
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  return { auth, db }
}

test(
  'anonymous owner can send, subscribe, and reload their latest chat',
  { timeout: 20_000 },
  async (t) => {
    const owner = connectClient(t, 'client-owner')
    const visitor = connectClient(t, 'client-visitor')
    const { user } = await signInAnonymously(owner.auth)
    assert.equal(user.isAnonymous, true)

    const chat = await addDoc(collection(owner.db, 'chats'), {
      userId: user.uid,
      createdAt: serverTimestamp(),
    })
    const messages = collection(chat, 'messages')
    const orderedMessages = query(messages, orderBy('createdAt', 'asc'))
    const bodies = ['First message', 'Second message']
    const received = new Promise((resolve, reject) => {
      const unsubscribe = onSnapshot(
        orderedMessages,
        { includeMetadataChanges: true },
        (snapshot) => {
          if (
            snapshot.size === bodies.length &&
            !snapshot.metadata.hasPendingWrites
          ) {
            resolve(snapshot.docs.map((entry) => entry.data()))
          }
        },
        reject
      )
      t.after(unsubscribe)
    })
    const firstWrite = addDoc(messages, {
      body: bodies[0],
      from: user.uid,
      createdAt: serverTimestamp(),
    })
    const secondWrite = firstWrite.then(() =>
      addDoc(messages, {
        body: bodies[1],
        from: user.uid,
        createdAt: serverTimestamp(),
      })
    )
    const [first, , persisted] = await Promise.all([
      firstWrite,
      secondWrite,
      received,
    ])
    assert.deepEqual(
      persisted.map(({ body }) => body),
      bodies
    )
    for (const message of persisted) {
      assert.deepEqual(Object.keys(message).sort(), [
        'body',
        'createdAt',
        'from',
      ])
      assert.equal(message.from, user.uid)
      assert.ok(message.createdAt instanceof Timestamp)
    }

    const latestChat = await getDocsFromServer(
      query(
        collection(owner.db, 'chats'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(1)
      )
    )
    assert.deepEqual(
      latestChat.docs.map(({ id }) => id),
      [chat.id]
    )
    const reloadedMessages = await getDocsFromServer(
      query(
        collection(latestChat.docs[0].ref, 'messages'),
        orderBy('createdAt', 'asc')
      )
    )
    assert.deepEqual(
      reloadedMessages.docs.map((entry) => entry.data().body),
      bodies
    )

    await signInAnonymously(visitor.auth)
    await assert.rejects(getDocFromServer(doc(visitor.db, first.path)), {
      code: 'permission-denied',
    })
    const visitorMessages = query(
      collection(visitor.db, chat.path, 'messages'),
      orderBy('createdAt', 'asc')
    )
    await assert.rejects(getDocsFromServer(visitorMessages), {
      code: 'permission-denied',
    })
    const visitorSubscription = new Promise((resolve, reject) => {
      const unsubscribe = onSnapshot(
        visitorMessages,
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!snapshot.metadata.fromCache) resolve(snapshot)
        },
        reject
      )
      t.after(unsubscribe)
    })
    await assert.rejects(visitorSubscription, { code: 'permission-denied' })
    await signOut(owner.auth)
    assert.equal(owner.auth.currentUser, null)
  }
)
