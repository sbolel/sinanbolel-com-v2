import { collection, doc } from 'firebase/firestore'
import { db } from '@/firebase'
import { restoredChatUser } from '@/firebase/auth'
import { sendChatMessage, type OutgoingMessage } from './chatTransaction'

export const createMessageId = () => doc(collection(db, 'chats')).id

export const sendMessage = (message: OutgoingMessage): Promise<string> =>
  sendChatMessage(db, message, () => {
    if (restoredChatUser()?.uid !== message.from) {
      throw Object.assign(new Error('Chat authentication changed'), {
        code: 'chat/auth-changed',
      })
    }
  })
