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
  Timestamp,
  where,
} from 'firebase/firestore'
import { ownedChatsQuery, sendChatMessage } from './chatTransaction.ts'

const projectId = 'demo-sinan-chat-tests'

function connectClient(t, name) {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
  assert.match(authHost ?? '', /^127\.0\.0\.1:\d+$/)
  assert.match(firestoreHost ?? '', /^127\.0\.0\.1:\d+$/)

  const app = initializeApp({ projectId, apiKey: 'demo-api-key' }, name)
  t.after(() => deleteApp(app))
  const auth = getAuth(app)
  const db = getFirestore(app)
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', Number(firestoreHost.split(':')[1]))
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

    const bodies = ['First message', 'Second message']
    const send = (id, body) =>
      sendChatMessage(owner.db, { id, from: user.uid, body }, () => {
        assert.equal(owner.auth.currentUser?.uid, user.uid)
      })
    const chatId = await send('first-message', bodies[0])
    const chat = doc(owner.db, 'chats', chatId)
    const messages = collection(chat, 'messages')
    const orderedMessages = query(messages, orderBy('createdAt', 'asc'))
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
    await send('second-message', bodies[1])
    const persisted = await received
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
    await assert.rejects(
      getDocFromServer(doc(visitor.db, chat.path, 'messages', 'first-message')),
      {
        code: 'permission-denied',
      }
    )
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

for (const schedule of ['sequential', 'overlapping']) {
  test(
    'stale empty histories converge for ' +
      schedule +
      ' sends from two authenticated clients',
    { timeout: 20_000 },
    async (t) => {
      const first = connectClient(t, schedule + '-first')
      const second = connectClient(t, schedule + '-second')
      const reopened = connectClient(t, schedule + '-reopened')
      const { user } = await signInAnonymously(first.auth)
      await updateCurrentUser(second.auth, user)

      const owned = ({ db }) => getDocsFromServer(ownedChatsQuery(db, user.uid))
      const empty = await Promise.all([owned(first), owned(second)])
      assert.ok(empty.every((result) => result.empty))

      const send = (client, id, body) =>
        sendChatMessage(client.db, { id, from: user.uid, body }, () => {
          assert.equal(client.auth.currentUser?.uid, user.uid)
        })
      const firstSend = send(first, 'first-message', 'First synthetic message')
      const sendSecond = () =>
        send(second, 'second-message', 'Second synthetic message')
      const secondSend =
        schedule === 'sequential' ? firstSend.then(sendSecond) : sendSecond()
      const [chatId, secondChatId] = await Promise.all([firstSend, secondSend])
      assert.equal(secondChatId, chatId)

      await updateCurrentUser(reopened.auth, user)
      const [chats, session, messages] = await Promise.all([
        owned(reopened),
        getDocFromServer(doc(reopened.db, 'sessions', user.uid)),
        getDocsFromServer(collection(reopened.db, 'chats', chatId, 'messages')),
      ])
      assert.deepEqual(
        chats.docs.map((entry) => entry.id),
        [chatId]
      )
      assert.equal(session.get('chatId'), chatId)
      assert.deepEqual(
        messages.docs.map((entry) => [entry.id, entry.get('body')]),
        [
          ['first-message', 'First synthetic message'],
          ['second-message', 'Second synthetic message'],
        ]
      )
    }
  )
}
