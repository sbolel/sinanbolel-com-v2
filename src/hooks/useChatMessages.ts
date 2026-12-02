import { useMemo } from 'react'
import { onSnapshot, query, collection, orderBy } from 'firebase/firestore'
import { db } from '@/firebase'
import type { ChatAction } from '@/contexts/ChatContext'
import type { Message } from '@/types/chat'
import type { ChatLoadResult } from '@/hooks/chatStatus'
import useChatRead, { type StartChatRead } from '@/hooks/useChatRead'
import { firebaseErrorCode, logFirebaseError } from '@/firebase/errors'

const useChatMessages = (
  userId: string | null,
  chatId: string | null,
  dispatch: React.Dispatch<ChatAction>
): ChatLoadResult => {
  const start = useMemo<StartChatRead | null>(() => {
    if (!userId || !chatId) return null

    return (settle) => {
      const handleError = (error: unknown) => {
        settle(() => {
          logFirebaseError('load-chat-messages', error)
          return { status: 'error', error: firebaseErrorCode(error) }
        })
      }
      try {
        const messagesQuery = query(
          collection(db, 'chats', chatId, 'messages'),
          orderBy('createdAt', 'asc')
        )
        return onSnapshot(
          messagesQuery,
          (snapshot) => {
            settle(() => {
              dispatch({
                type: 'SET_MESSAGES',
                chatId,
                payload: snapshot.docs.map((doc) => doc.data() as Message),
              })
              return { status: 'ready', error: null }
            })
          },
          handleError
        )
      } catch (error) {
        handleError(error)
      }
    }
  }, [userId, chatId, dispatch])

  return useChatRead(start)
}

export default useChatMessages
