import {
  collection,
  doc,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Firestore,
} from 'firebase/firestore'

export function latestChatQuery(db: Firestore, userId: string) {
  return query(
    collection(db, 'chats'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(1)
  )
}

export async function findOrCreateConversation(
  db: Firestore,
  userId: string,
  assertCurrentUser: () => void
): Promise<string> {
  assertCurrentUser()
  const latest = await getDocsFromServer(latestChatQuery(db, userId))
  assertCurrentUser()
  const existing = latest.docs[0]
  if (existing) return existing.id

  const sessionRef = doc(db, 'sessions', userId)
  const newChatRef = doc(collection(db, 'chats'))
  // Tabs that read empty history contend on one session document. Firestore
  // retries the losing transaction, which then sees the winning chat ID.
  return runTransaction(db, async (transaction) => {
    assertCurrentUser()
    const session = await transaction.get(sessionRef)
    assertCurrentUser()
    const sharedChatId: unknown = session.get('chatId')
    if (typeof sharedChatId === 'string' && sharedChatId) return sharedChatId

    transaction.set(newChatRef, { userId, createdAt: serverTimestamp() })
    transaction.set(sessionRef, { chatId: newChatRef.id }, { merge: true })
    return newChatRef.id
  })
}
