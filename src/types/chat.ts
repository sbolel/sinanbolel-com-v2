import type { Timestamp } from 'firebase/firestore'

export const MAX_CHAT_MESSAGE_BYTES = 4096

export interface Message {
  body: string
  createdAt: Timestamp
  from: string
}

export interface Chat {
  id: string
  userId: string
  createdAt: Timestamp
}
