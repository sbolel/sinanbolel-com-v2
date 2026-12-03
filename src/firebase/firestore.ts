import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import type { Chat } from '@/types/chat'
import { db, auth } from '@/firebase'

const requireChatUser = (expectedUid: string): void => {
  if (!expectedUid || auth.currentUser?.uid !== expectedUid) {
    throw Object.assign(new Error('Chat authentication changed'), {
      code: 'chat/auth-changed',
    })
  }
}

export const createSession = async (expectedUid: string): Promise<void> => {
  requireChatUser(expectedUid)
  const sessionRef = doc(db, 'sessions', expectedUid)
  await setDoc(
    sessionRef,
    {
      createdAt: serverTimestamp(),
      lastActive: serverTimestamp(),
    },
    { merge: true }
  )
}

const pendingChatCreations = new Map<string, Promise<string>>()

export const createChat = async (expectedUid: string): Promise<string> => {
  requireChatUser(expectedUid)
  const pending = pendingChatCreations.get(expectedUid)
  if (pending) return pending

  const creation = addDoc(collection(db, 'chats'), {
    userId: expectedUid,
    createdAt: serverTimestamp(),
  }).then((chatRef) => chatRef.id)
  pendingChatCreations.set(expectedUid, creation)
  try {
    return await creation
  } finally {
    pendingChatCreations.delete(expectedUid)
  }
}

export const addMessageToChat = async (
  chatId: string,
  messageData: { body: string; from: string }
): Promise<void> => {
  requireChatUser(messageData.from)
  const messagesRef = collection(db, 'chats', chatId, 'messages')
  await addDoc(messagesRef, {
    body: messageData.body,
    from: messageData.from,
    createdAt: serverTimestamp(),
  })
}

export const getUserChats = async (userId: string): Promise<Chat[]> => {
  const chatsQuery = query(
    collection(db, 'chats'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(1)
  )
  const querySnapshot = await getDocs(chatsQuery)
  if (querySnapshot.empty && querySnapshot.metadata.fromCache) {
    throw Object.assign(new Error('Chat history could not be confirmed'), {
      code: 'unavailable',
    })
  }
  return querySnapshot.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<Chat, 'id'>),
  }))
}
