import type { Timestamp } from 'firebase/firestore'

export const MAX_CHAT_MESSAGE_BYTES = 4096

export interface Message {
  id: string
  body: string
  createdAt: Timestamp
  from: string
}
