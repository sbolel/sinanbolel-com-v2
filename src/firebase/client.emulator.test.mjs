import assert from 'node:assert/strict'
import process from 'node:process'
import { test } from 'node:test'
import { deleteApp, initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  signInAnonymously,
  signOut,
  updateCurrentUser,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore'
import {
  findOrCreateConversation,
  latestChatQuery,
} from './chatConversation.ts'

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
  'anonymous owner can send and subscribe to messages in one chat',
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
    const bodies = ['First message', 'Second message']
    const received = new Promise((resolve, reject) => {
      const unsubscribe = onSnapshot(
        messages,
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
    const [first, , persisted] = await Promise.all([
      addDoc(messages, {
        body: bodies[0],
        from: user.uid,
        createdAt: serverTimestamp(),
      }),
      addDoc(messages, {
        body: bodies[1],
        from: user.uid,
        createdAt: serverTimestamp(),
      }),
      received,
    ])
    assert.deepEqual(persisted.map(({ body }) => body).sort(), bodies)
    for (const message of persisted) {
      assert.deepEqual(Object.keys(message).sort(), [
        'body',
        'createdAt',
        'from',
      ])
      assert.equal(message.from, user.uid)
      assert.ok(message.createdAt instanceof Timestamp)
    }

    await signInAnonymously(visitor.auth)
    await assert.rejects(getDocFromServer(doc(visitor.db, first.path)), {
      code: 'permission-denied',
    })
    await signOut(owner.auth)
    assert.equal(owner.auth.currentUser, null)
  }
)

for (const schedule of ['sequential', 'overlapping']) {
  test(
    `stale empty history converges for ${schedule} first sends across clients`,
    { timeout: 20_000 },
    async (t) => {
      const first = connectClient(t, `${schedule}-first`)
      const second = connectClient(t, `${schedule}-second`)
      const { user } = await signInAnonymously(first.auth)
      await updateCurrentUser(second.auth, user)
      const uid = user.uid
      const session = doc(first.db, 'sessions', uid)
      if (schedule === 'sequential') {
        await setDoc(session, { createdAt: serverTimestamp() })
      }
      const initialHistory = await Promise.all(
        [first, second].map(({ db }) =>
          getDocsFromServer(latestChatQuery(db, uid))
        )
      )
      assert.ok(initialHistory.every(({ empty }) => empty))

      const bodies = ['First tab message', 'Second tab message']
      async function sendFirst(client, body) {
        const chatId = await findOrCreateConversation(client.db, uid, () =>
          assert.equal(client.auth.currentUser?.uid, uid)
        )
        await addDoc(collection(client.db, 'chats', chatId, 'messages'), {
          body,
          from: uid,
          createdAt: serverTimestamp(),
        })
        return chatId
      }
      const firstSend = sendFirst(first, bodies[0])
      const secondSend =
        schedule === 'sequential'
          ? firstSend.then(() => sendFirst(second, bodies[1]))
          : sendFirst(second, bodies[1])
      const [firstId, secondId] = await Promise.all([firstSend, secondSend])
      assert.equal(firstId, secondId, 'both clients must use the same chat ID')
      const storedSession = await getDocFromServer(session)
      assert.equal(storedSession.get('chatId'), firstId)
      if (schedule === 'sequential') {
        assert.ok(storedSession.get('createdAt') instanceof Timestamp)
      }

      const reloaded = connectClient(t, `${schedule}-reloaded`)
      await updateCurrentUser(reloaded.auth, user)
      const allChats = await getDocsFromServer(
        query(collection(reloaded.db, 'chats'), where('userId', '==', uid))
      )
      assert.deepEqual(
        allChats.docs.map((entry) => entry.id),
        [firstId]
      )
      const latest = await getDocsFromServer(latestChatQuery(reloaded.db, uid))
      assert.equal(latest.docs[0].id, firstId)
      const messages = await getDocsFromServer(
        collection(reloaded.db, 'chats', latest.docs[0].id, 'messages')
      )
      assert.deepEqual(
        messages.docs.map((message) => message.get('body')).sort(),
        bodies
      )
    }
  )
}

test(
  'a legacy conversation keeps its ID when a caller starts from empty history',
  { timeout: 20_000 },
  async (t) => {
    const { auth, db } = connectClient(t, 'legacy-existing')
    const { user } = await signInAnonymously(auth)
    const oldChat = await addDoc(collection(db, 'chats'), {
      userId: user.uid,
      createdAt: serverTimestamp(),
    })
    await addDoc(collection(oldChat, 'messages'), {
      body: 'Existing history',
      from: user.uid,
      createdAt: serverTimestamp(),
    })
    const id = await findOrCreateConversation(db, user.uid, () =>
      assert.equal(auth.currentUser?.uid, user.uid)
    )
    assert.equal(id, oldChat.id)
    const allChats = await getDocsFromServer(
      query(collection(db, 'chats'), where('userId', '==', user.uid))
    )
    assert.equal(allChats.size, 1)
    const history = await getDocsFromServer(collection(oldChat, 'messages'))
    assert.deepEqual(
      history.docs.map((message) => message.get('body')),
      ['Existing history']
    )
  }
)
