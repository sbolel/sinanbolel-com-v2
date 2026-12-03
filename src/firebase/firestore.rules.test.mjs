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
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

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
    const chat = await assertSucceeds(
      addDoc(collection(db, 'chats'), newChat('visitor'))
    )
    const message = await assertSucceeds(
      addDoc(collection(chat, 'messages'), newMessage('Hello', 'visitor'))
    )
    const snapshot = await assertSucceeds(getDoc(message))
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
      await assertFails(addDoc(collection(authedDb('alice'), 'chats'), payload))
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
      await assertFails(
        addDoc(
          collection(authedDb('alice'), 'chats/alice-chat/messages'),
          payload
        )
      )
    })
  }

  for (const [name, atLimit] of [
    ['ASCII', 'a'.repeat(4096)],
    ['multibyte Unicode', '🌊'.repeat(1024)],
  ]) {
    test(`accepts exactly 4,096 UTF-8 bytes and rejects 4,097 (${name})`, async () => {
      await seed('chats/alice-chat', { userId: 'alice' })
      const messages = collection(
        authedDb('alice'),
        'chats/alice-chat/messages'
      )
      const message = await assertSucceeds(
        addDoc(messages, newMessage(atLimit))
      )

      assert.equal((await assertSucceeds(getDoc(message))).data().body, atLimit)
      await assertFails(addDoc(messages, newMessage(atLimit + 'a')))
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

  test('owner can read and write their own session', async () => {
    const db = authedDb('alice')
    const sessionRef = doc(db, 'sessions/alice')

    await assertSucceeds(
      setDoc(
        sessionRef,
        { createdAt: serverTimestamp(), lastActive: serverTimestamp() },
        { merge: true }
      )
    )
    await assertSucceeds(getDoc(sessionRef))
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

    await assertSucceeds(setDoc(chatRef, newChat('alice')))
    await assertSucceeds(getDoc(chatRef))
  })

  test('authenticated user cannot create a chat for another user', async () => {
    const db = authedDb('alice')
    const chatRef = doc(db, 'chats/bob-chat')

    await assertFails(setDoc(chatRef, newChat('bob')))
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

    await assertSucceeds(setDoc(messageRef, newMessage()))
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
      setDoc(
        doc(authedDb('alice'), 'chats/alice-chat/messages/message-1'),
        newMessage('Hello', 'bob')
      )
    )
  })

  test('non-owner cannot create messages in another user chat even when from matches their uid', async () => {
    await seed('chats/alice-chat', { userId: 'alice' })

    await assertFails(
      setDoc(
        doc(authedDb('bob'), 'chats/alice-chat/messages/message-1'),
        newMessage('Hello', 'bob')
      )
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
})
