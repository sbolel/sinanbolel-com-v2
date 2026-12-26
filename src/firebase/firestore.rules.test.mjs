import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, afterEach, before, describe, test } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  addDoc,
  disableNetwork,
  enableNetwork,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { sendChatMessage } from './chatTransaction.ts'

const projectId = 'demo-sinan-chat-tests'
const rules = readFileSync('firestore.rules', 'utf8')

let testEnv

const authedDb = (uid) => testEnv.authenticatedContext(uid).firestore()
const newChat = (userId) => ({ userId, createdAt: serverTimestamp() })
const newMessage = (body = 'Hello', from = 'alice') => ({
  body,
  from,
  createdAt: serverTimestamp(),
})
const seed = async (path, data) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data)
  })
}

const commit = (
  db,
  {
    uid = 'alice',
    chatId = 'alice-chat',
    messageId = 'first-message',
    chat,
    message = newMessage(),
    session = {},
    omitSession = false,
  } = {}
) => {
  const batch = writeBatch(db)
  if (chat) batch.set(doc(db, 'chats', chatId), chat)
  batch.set(doc(db, 'chats', chatId, 'messages', messageId), message)
  if (!omitSession) {
    batch.set(doc(db, 'sessions', uid), {
      createdAt: serverTimestamp(),
      lastActive: serverTimestamp(),
      chatId,
      lastMessageId: messageId,
      rateSlot: 0,
      rate: { 0: serverTimestamp() },
      ...session,
    })
  }
  return batch.commit()
}

const send = (db, id, body = id, from = 'alice') =>
  sendChatMessage(db, { id, body, from }, () => {})

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  })
})

afterEach(async () => {
  await testEnv.clearFirestore()
})

after(async () => {
  await testEnv.cleanup()
})

describe('Firestore security rules', () => {
  test('anonymous owner can create a chat and send the exact client payload with server timestamps', async () => {
    const db = testEnv
      .authenticatedContext('visitor', {
        firebase: { sign_in_provider: 'anonymous' },
      })
      .firestore()
    await assertSucceeds(
      commit(db, {
        uid: 'visitor',
        chatId: 'visitor-chat',
        chat: newChat('visitor'),
        message: newMessage('Hello', 'visitor'),
      })
    )
    const snapshot = await assertSucceeds(
      getDoc(doc(db, 'chats/visitor-chat/messages/first-message'))
    )
    assert.equal(snapshot.data().body, 'Hello')
    assert.ok(snapshot.data().createdAt)
  })

  test('unauthenticated visitors cannot create chats or messages', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })
    const db = testEnv.unauthenticatedContext().firestore()
    await assertFails(addDoc(collection(db, 'chats'), newChat('alice')))
    await assertFails(
      addDoc(collection(db, 'chats/alice-chat/messages'), newMessage())
    )
  })

  test('unauthenticated visitors cannot read a session or chat history', async () => {
    await seed('sessions/alice', { createdAt: new Date(0) })
    await seed('chats/alice-chat', { userId: 'alice' })
    await seed('chats/alice-chat/messages/message-1', newMessage())
    const db = testEnv.unauthenticatedContext().firestore()

    await assertFails(getDoc(doc(db, 'sessions/alice')))
    await assertFails(getDoc(doc(db, 'chats/alice-chat')))
    await assertFails(getDoc(doc(db, 'chats/alice-chat/messages/message-1')))
    await assertFails(getDocs(collection(db, 'chats/alice-chat/messages')))
  })

  const invalidChats = [
    ['missing owner', { createdAt: serverTimestamp() }],
    ['non-string owner', newChat(42)],
    ['missing timestamp', { userId: 'alice' }],
    ['non-timestamp date', { ...newChat('alice'), createdAt: 'yesterday' }],
    ['client timestamp', { ...newChat('alice'), createdAt: new Date(0) }],
    ['extra field', { ...newChat('alice'), title: 'Conversation' }],
  ]
  for (const [name, payload] of invalidChats) {
    test(`rejects a new chat with ${name}`, async () => {
      await assertFails(commit(authedDb('alice'), { chat: payload }))
    })
  }

  const invalidMessages = [
    ['legacy fields', { text: 'Hello', from: 'alice', sentAt: new Date() }],
    ['extra field', { ...newMessage(), extra: true }],
    ['missing body', { from: 'alice', createdAt: serverTimestamp() }],
    ['missing sender', { body: 'Hello', createdAt: serverTimestamp() }],
    ['missing timestamp', { body: 'Hello', from: 'alice' }],
    ['non-string body', newMessage(42)],
    ['non-string sender', newMessage('Hello', 42)],
    ['empty body', newMessage('')],
    ['ASCII whitespace only', newMessage(' \t\r\n\v\f')],
    ['Unicode whitespace only', newMessage('\u00a0\u2028\u3000\ufeff')],
    ['non-timestamp date', { ...newMessage(), createdAt: 'yesterday' }],
    ['client timestamp', { ...newMessage(), createdAt: new Date(0) }],
  ]
  for (const [name, payload] of invalidMessages) {
    test(`rejects a new message with ${name}`, async () => {
      await seed('chats/alice-chat', { userId: 'alice' })
      await assertFails(commit(authedDb('alice'), { message: payload }))
    })
  }

  for (const [name, atLimit] of [
    ['ASCII', 'a'.repeat(4096)],
    ['multibyte Unicode', '🌊'.repeat(1024)],
  ]) {
    test(`accepts exactly 4,096 UTF-8 bytes and rejects 4,097 (${name})`, async () => {
      await seed('chats/alice-chat', { userId: 'alice' })
      const db = authedDb('alice')
      await assertFails(commit(db, { message: newMessage(atLimit + 'a') }))
      await assertSucceeds(commit(db, { message: newMessage(atLimit) }))
      const message = doc(db, 'chats/alice-chat/messages/first-message')
      assert.equal((await assertSucceeds(getDoc(message))).data().body, atLimit)
    })
  }

  test('cannot write messages without an owned parent chat', async () => {
    await assertFails(
      addDoc(
        collection(authedDb('alice'), 'chats/missing/messages'),
        newMessage()
      )
    )
  })

  test('session fields are exact, coupled to a send, and cannot be deleted', async () => {
    const db = authedDb('alice')
    const session = doc(db, 'sessions/alice')
    await assertSucceeds(getDoc(session))
    await assertFails(
      setDoc(session, {
        createdAt: serverTimestamp(),
        lastActive: serverTimestamp(),
      })
    )
    for (const fields of [
      { extra: true },
      { createdAt: new Date(0) },
      { lastActive: new Date(0) },
      { rateSlot: 2 },
      { rate: { 0: serverTimestamp(), 1: serverTimestamp() } },
      { lastMessageId: 'unrelated-message' },
    ]) {
      await assertFails(commit(db, { chat: newChat('alice'), session: fields }))
    }
    await assertSucceeds(commit(db, { chat: newChat('alice') }))
    const data = (await assertSucceeds(getDoc(session))).data()
    assert.deepEqual(Object.keys(data).sort(), [
      'chatId',
      'createdAt',
      'lastActive',
      'lastMessageId',
      'rate',
      'rateSlot',
    ])
    await assertFails(deleteDoc(session))
    await assertFails(updateDoc(session, { lastActive: serverTimestamp() }))
  })

  test('non-owner cannot read or write another session', async () => {
    await seed('sessions/alice', {
      createdAt: new Date(),
      lastActive: new Date(),
    })

    const db = authedDb('bob')
    const sessionRef = doc(db, 'sessions/alice')

    await assertFails(getDoc(sessionRef))
    await assertFails(setDoc(sessionRef, { lastActive: new Date() }))
  })

  test('owner can create and read their chat', async () => {
    const db = authedDb('alice')
    const chatRef = doc(db, 'chats/alice-chat')

    await assertFails(setDoc(chatRef, newChat('alice')))
    await assertSucceeds(commit(db, { chat: newChat('alice') }))
    await assertSucceeds(getDoc(chatRef))
  })

  test('authenticated user cannot create a chat for another user', async () => {
    const db = authedDb('alice')
    const chatRef = doc(db, 'chats/bob-chat')

    await assertFails(commit(db, { chatId: chatRef.id, chat: newChat('bob') }))
  })

  test('non-owner cannot read another chat', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })

    await assertFails(getDoc(doc(authedDb('bob'), 'chats/alice-chat')))
  })

  test('chat queries require the current UID and global message queries are denied', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })
    await seed('chats/alice-chat/messages/message-1', newMessage())
    const aliceDb = authedDb('alice')
    const bobChats = collection(authedDb('bob'), 'chats')

    await assertFails(getDocs(collection(aliceDb, 'chats')))
    await assertFails(getDocs(query(bobChats, where('userId', '==', 'alice'))))
    await assertFails(getDocs(collectionGroup(aliceDb, 'messages')))
  })

  test('chat update and delete fail', async () => {
    await seed('chats/alice-chat', newChat('alice'))

    const chatRef = doc(authedDb('alice'), 'chats/alice-chat')

    await assertFails(updateDoc(chatRef, { createdAt: serverTimestamp() }))
    await assertFails(deleteDoc(chatRef))
  })

  test('owner can create and read messages in their own chat', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })

    const db = authedDb('alice')
    const messageRef = doc(db, 'chats/alice-chat/messages/message-1')

    await assertFails(setDoc(messageRef, newMessage()))
    await assertSucceeds(commit(db))
    await assertSucceeds(getDoc(messageRef))
  })

  test('owner can read history created before the new write validation', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })
    const body = 'a'.repeat(4097)
    const path = 'chats/alice-chat/messages/earlier-message'
    await seed(path, { ...newMessage(body), createdAt: new Date(0) })
    const db = authedDb('alice')

    await assertSucceeds(getDoc(doc(db, 'chats/alice-chat')))
    const snapshot = await assertSucceeds(getDoc(doc(db, path)))
    assert.equal(snapshot.data().body, body)
  })

  test('chat owner cannot create messages spoofing another sender', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })

    await assertFails(
      commit(authedDb('alice'), { message: newMessage('Hello', 'bob') })
    )
  })

  test('non-owner cannot create messages in another user chat even when from matches their uid', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })

    await assertFails(
      commit(authedDb('bob'), {
        uid: 'bob',
        message: newMessage('Hello', 'bob'),
      })
    )
  })

  test('message update and delete fail', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })
    await seed('chats/alice-chat/messages/message-1', {
      body: 'Hello',
      from: 'alice',
      createdAt: new Date(),
    })

    const messageRef = doc(
      authedDb('alice'),
      'chats/alice-chat/messages/message-1'
    )

    await assertFails(
      updateDoc(messageRef, { body: 'Edited', createdAt: serverTimestamp() })
    )
    await assertFails(deleteDoc(messageRef))
  })
  test('concurrent tabs create one canonical chat and retrying an acknowledged message writes once', async () => {
    const first = authedDb('alice')
    const second = authedDb('alice')
    const body = '  <a>exact</a> &lt;\n   next line  '
    const [chatId, otherId] = await Promise.all([
      send(first, 'message-1', body),
      send(second, 'message-2'),
    ])
    assert.equal(chatId, otherId)
    assert.equal(await send(second, 'message-1', body), chatId)
    const chats = await getDocs(
      query(collection(first, 'chats'), where('userId', '==', 'alice'))
    )
    assert.equal(chats.size, 1)
    const messages = await getDocs(
      collection(first, 'chats', chatId, 'messages')
    )
    assert.deepEqual(
      messages.docs.map((message) => [message.id, message.get('body')]),
      [
        ['message-1', body],
        ['message-2', 'message-2'],
      ]
    )
    const tracked = await getDoc(doc(first, 'sessions/alice'))
    assert.equal(tracked.get('chatId'), chatId)
    assert.equal(Object.keys(tracked.get('rate')).length, 2)
  })

  test('selects the newest owned legacy chat and preserves older split history while repairing a dangling pointer', async () => {
    const db = authedDb('alice')
    await seed('chats/old-chat', { userId: 'alice', createdAt: new Date(1) })
    await seed('chats/latest-chat', { userId: 'alice', createdAt: new Date(2) })
    await seed('chats/old-chat/messages/old-legacy', {
      from: 'alice',
      body: 'First conversation',
      createdAt: new Date(1),
    })
    await seed('sessions/alice', {
      chatId: 'missing-chat',
      createdAt: new Date(1),
      priorMetadata: { source: 'legacy' },
    })
    assert.equal(await send(db, 'incoming'), 'latest-chat')
    assert.deepEqual(
      (await getDoc(doc(db, 'sessions/alice'))).get('priorMetadata'),
      { source: 'legacy' }
    )
    assert.equal(
      (await getDoc(doc(db, 'sessions/alice'))).get('createdAt').toMillis(),
      1
    )
    assert.equal(
      (await getDoc(doc(db, 'chats/old-chat/messages/old-legacy'))).get('body'),
      'First conversation'
    )
    await seed('chats/later-legacy', {
      userId: 'alice',
      createdAt: new Date(3),
    })
    assert.equal(await send(db, 'later-message'), 'latest-chat')
  })

  test('replaces a foreign legacy pointer without reading that chat', async () => {
    const db = authedDb('alice')
    await seed('chats/bob-chat', { userId: 'bob', createdAt: new Date(1) })
    await seed('sessions/alice', { chatId: 'bob-chat', createdAt: new Date(1) })
    await assertFails(getDoc(doc(db, 'chats/bob-chat')))
    const chatId = await send(db, 'message-from-alice')
    assert.notEqual(chatId, 'bob-chat')
    assert.equal(
      (await getDoc(doc(db, 'sessions/alice'))).get('chatId'),
      chatId
    )
  })

  test('does not send to nonempty cached legacy history while offline', async () => {
    const db = authedDb('alice')
    await seed('chats/cached-chat', { userId: 'alice', createdAt: new Date(1) })
    const latestQuery = query(
      collection(db, 'chats'),
      where('userId', '==', 'alice'),
      orderBy('createdAt', 'desc')
    )
    const cached = await getDocsFromServer(latestQuery)
    assert.equal(cached.docs[0].id, 'cached-chat')
    await seed('chats/server-chat', { userId: 'alice', createdAt: new Date(2) })
    await disableNetwork(db)
    try {
      await assert.rejects(send(db, 'offline-message'), { code: 'unavailable' })
    } finally {
      await enableNetwork(db)
    }
    assert.equal(await send(db, 'offline-message'), 'server-chat')
    assert.equal(
      (await getDocs(collection(db, 'chats/cached-chat/messages'))).size,
      0
    )
  })

  test('enforces the five-message server-time budget and permits a send after the oldest slot expires', async () => {
    const db = authedDb('alice')
    const chatId = await send(db, 'message-0')
    for (let slot = 1; slot < 5; slot++) await send(db, 'message-' + slot)
    await assertFails(send(db, 'message-5'))
    const session = (await getDoc(doc(db, 'sessions/alice'))).data()
    await seed('sessions/alice', {
      ...session,
      rate: { ...session.rate, 0: new Date(0) },
    })
    await assertSucceeds(send(db, 'message-5'))
    await assertFails(send(db, 'message-6'))
    assert.equal(
      (await getDocs(collection(db, 'chats', chatId, 'messages'))).size,
      6
    )
  })
})
