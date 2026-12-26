import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type Firestore,
} from 'firebase/firestore'

const RATE_SLOTS = 5

export const ownedChatsQuery = (database: Firestore, userId: string) =>
  query(
    collection(database, 'chats'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  )

export const chatReferenceId = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
    ? value
    : null

export interface OutgoingMessage {
  id: string
  from: string
  body: string
}

export async function sendChatMessage(
  database: Firestore,
  { id, from, body }: OutgoingMessage,
  assertCurrentUser: () => void
): Promise<string> {
  const sessionRef = doc(database, 'sessions', from)
  const newChatRef = doc(collection(database, 'chats'))

  return runTransaction(database, async (transaction) => {
    assertCurrentUser()
    const session = await transaction.get(sessionRef)
    const pointer = chatReferenceId(session.get('chatId'))
    let chatRef = null
    if (pointer) {
      const candidate = doc(database, 'chats', pointer)
      try {
        const current = await getDocFromServer(candidate)
        if (current.exists() && current.get('userId') === from) {
          chatRef = candidate
        }
      } catch (error) {
        if (
          typeof error !== 'object' ||
          error === null ||
          !('code' in error) ||
          error.code !== 'permission-denied'
        )
          throw error
        // Missing chats and chats owned by another UID are both inaccessible.
      }
    }
    if (!chatRef) {
      const legacy = await getDocsFromServer(
        query(ownedChatsQuery(database, from), limit(1))
      )
      chatRef = legacy.docs[0]?.ref ?? newChatRef
    }
    const messageRef = doc(collection(chatRef, 'messages'), id)
    // Reading under a brand new chat is denied until that chat is created.
    const existing =
      chatRef === newChatRef ? null : await transaction.get(messageRef)
    assertCurrentUser()
    if (existing?.exists()) {
      if (existing.get('from') === from && existing.get('body') === body) {
        return chatRef.id
      }
      throw Object.assign(new Error('Message ID is already in use'), {
        code: 'chat/message-conflict',
      })
    }

    if (chatRef === newChatRef) {
      transaction.set(chatRef, { userId: from, createdAt: serverTimestamp() })
    }
    const previousSlot: unknown = session.get('rateSlot')
    const rateSlot =
      typeof previousSlot === 'number' &&
      Number.isInteger(previousSlot) &&
      previousSlot >= 0 &&
      previousSlot < RATE_SLOTS
        ? (previousSlot + 1) % RATE_SLOTS
        : 0
    const previousRate: unknown = session.get('rate')
    const rate: Record<string, Timestamp | ReturnType<typeof serverTimestamp>> =
      {}
    for (let slot = 0; slot < RATE_SLOTS; slot++) {
      const key = String(slot)
      const value =
        typeof previousRate === 'object' && previousRate !== null
          ? Reflect.get(previousRate, key)
          : null
      if (slot === rateSlot) {
        rate[key] = serverTimestamp()
      } else if (value instanceof Timestamp) {
        rate[key] = value
      }
    }
    const createdAt: unknown = session.get('createdAt')
    transaction.set(
      sessionRef,
      {
        createdAt:
          createdAt instanceof Timestamp ? createdAt : serverTimestamp(),
        lastActive: serverTimestamp(),
        chatId: chatRef.id,
        lastMessageId: id,
        rateSlot,
        rate,
      },
      {
        mergeFields: [
          'createdAt',
          'lastActive',
          'chatId',
          'lastMessageId',
          'rateSlot',
          'rate',
        ],
      }
    )
    transaction.set(messageRef, { body, from, createdAt: serverTimestamp() })
    return chatRef.id
  })
}
