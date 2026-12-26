import { useMemo } from 'react'
import { query, collection, orderBy } from 'firebase/firestore'
import { db } from '@/firebase'
import type { Message } from '@/types/chat'
import useChatPage from './useChatPage'

export const MESSAGE_PAGE_SIZE = 30

export default function useChatMessages(chatId: string) {
  const source = useMemo(
    () =>
      query(
        collection(db, 'chats', chatId, 'messages'),
        orderBy('createdAt', 'desc')
      ),
    [chatId]
  )
  const page = useChatPage(source, MESSAGE_PAGE_SIZE)
  const messages = useMemo(
    () =>
      page.rows
        .map((row) => ({ ...(row.data() as Omit<Message, 'id'>), id: row.id }))
        .reverse(),
    [page.rows]
  )
  return { ...page, messages }
}
