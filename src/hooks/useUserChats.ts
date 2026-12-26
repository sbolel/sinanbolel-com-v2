import { useMemo, useState } from 'react'
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore'
import { db } from '@/firebase'
import { firebaseErrorCode, logFirebaseError } from '@/firebase/errors'
import { chatReferenceId, ownedChatsQuery } from '@/firebase/chatTransaction'
import useChatRead, { type StartChatRead } from './useChatRead'
import useChatPage from './useChatPage'

const CHAT_PAGE_SIZE = 15

export default function useUserChats(userId: string) {
  const [canonical, setCanonical] = useState<{ id: string | null } | null>(null)
  const query = useMemo(() => ownedChatsQuery(db, userId), [userId])
  const chats = useChatPage(query, CHAT_PAGE_SIZE)

  const start = useMemo<StartChatRead>(
    () => (settle) => {
      let version = 0
      let verifiedId: string | null = null
      const report = (error: unknown) =>
        settle(() => {
          logFirebaseError('load-chat-conversation', error)
          return { status: 'error', error: firebaseErrorCode(error) }
        })

      return onSnapshot(
        doc(db, 'sessions', userId),
        { includeMetadataChanges: true },
        (session) => {
          const current = ++version
          if (session.metadata.fromCache || session.metadata.hasPendingWrites) {
            settle(() => ({
              status: 'error',
              error: 'chat/server-unavailable',
            }))
            return
          }
          const resolve = async () => {
            const pointer = chatReferenceId(session.get('chatId'))
            let owned = pointer !== null && pointer === verifiedId
            if (pointer && !owned) {
              try {
                const chat = await getDocFromServer(doc(db, 'chats', pointer))
                owned = chat.exists() && chat.get('userId') === userId
              } catch (error) {
                if (firebaseErrorCode(error) !== 'permission-denied')
                  throw error
              }
            }
            if (current !== version) return
            verifiedId = owned ? pointer : null
            settle(() => {
              setCanonical({ id: verifiedId })
              return { status: 'ready', error: null }
            })
          }
          void resolve().catch((error: unknown) => {
            if (current === version) report(error)
          })
        },
        report
      )
    },
    [userId]
  )
  const session = useChatRead(start)
  const error = session.error ?? chats.error

  return {
    ...chats,
    conversationId: canonical
      ? (canonical.id ?? chats.rows[0]?.id ?? null)
      : null,
    status: error
      ? 'error'
      : session.status === 'ready' && chats.status === 'ready'
        ? 'ready'
        : 'loading',
    retry: () => {
      session.retry()
      chats.retry()
    },
  } as const
}
