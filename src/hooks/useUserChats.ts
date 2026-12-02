import { useMemo } from 'react'
import { getUserChats } from '@/firebase/firestore'
import type { ChatAction } from '@/contexts/ChatContext'
import type { ChatLoadResult } from '@/hooks/chatStatus'
import useChatRead, { type StartChatRead } from '@/hooks/useChatRead'
import { firebaseErrorCode, logFirebaseError } from '@/firebase/errors'

const useUserChats = (
  userId: string | null,
  dispatch: React.Dispatch<ChatAction>
): ChatLoadResult => {
  const start = useMemo<StartChatRead | null>(() => {
    if (!userId) return null

    return (settle) => {
      const fetchChats = async () => {
        try {
          const chats = await getUserChats(userId)
          settle(() => {
            dispatch({ type: 'SET_CHAT_ID', payload: chats[0]?.id ?? null })
            return { status: 'ready', error: null }
          })
        } catch (error) {
          settle(() => {
            logFirebaseError('load-chat-history', error)
            return { status: 'error', error: firebaseErrorCode(error) }
          })
        }
      }
      void fetchChats()
    }
  }, [userId, dispatch])

  return useChatRead(start)
}

export default useUserChats
