import { auth, db } from '@/firebase'
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { addMessageToChat, createChat, createSession } from './firestore'
import { findOrCreateConversation } from './chatConversation'

jest.mock('./chatConversation', () => ({
  findOrCreateConversation: jest.fn(),
}))

jest.mock('firebase/firestore', () => ({
  addDoc: jest.fn(),
  collection: jest.fn(() => 'collection'),
  serverTimestamp: jest.fn(() => 'server-time'),
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDocs: jest.fn(),
  limit: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
}))

beforeEach(() => {
  Object.assign(auth, { currentUser: { uid: 'owner' } })
  ;(collection as jest.Mock).mockReturnValue('collection')
  ;(serverTimestamp as jest.Mock).mockReturnValue('server-time')
  ;(addDoc as jest.Mock).mockResolvedValue({ id: 'chat-id' })
  jest.mocked(findOrCreateConversation).mockResolvedValue('chat-id')
})

test('writes the session document for the newly signed-in UID', async () => {
  await createSession('owner')

  expect(doc).toHaveBeenCalledWith(db, 'sessions', 'owner')
  expect(setDoc).toHaveBeenCalledWith(
    undefined,
    { createdAt: 'server-time', lastActive: 'server-time' },
    { merge: true }
  )
})

test('rejects session creation if a different UID became active', async () => {
  await expect(createSession('visitor')).rejects.toMatchObject({
    code: 'chat/auth-changed',
  })
  expect(setDoc).not.toHaveBeenCalled()
})

test('resolves a chat for the expected authenticated user', async () => {
  await expect(createChat('owner')).resolves.toBe('chat-id')
  expect(findOrCreateConversation).toHaveBeenCalledWith(
    db,
    'owner',
    expect.any(Function)
  )
})

test.each([null, { uid: 'other' }])(
  'rejects chat creation after auth disappears or changes: %p',
  async (current) => {
    Object.assign(auth, { currentUser: current })
    await expect(createChat('owner')).rejects.toMatchObject({
      code: 'chat/auth-changed',
    })
    expect(findOrCreateConversation).not.toHaveBeenCalled()
  }
)

test('writes the canonical message contract using a server timestamp', async () => {
  await addMessageToChat('chat-id', { body: 'Hello', from: 'owner' })
  expect(collection).toHaveBeenCalledWith(db, 'chats', 'chat-id', 'messages')
  expect(addDoc).toHaveBeenCalledWith('collection', {
    body: 'Hello',
    from: 'owner',
    createdAt: 'server-time',
  })
})

test('rejects a message after the authenticated UID changes', async () => {
  Object.assign(auth, { currentUser: { uid: 'other' } })
  await expect(
    addMessageToChat('chat-id', { body: 'Hello', from: 'owner' })
  ).rejects.toMatchObject({ code: 'chat/auth-changed' })
  expect(addDoc).not.toHaveBeenCalled()
})
