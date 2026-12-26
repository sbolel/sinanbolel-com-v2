import { useSyncExternalStore } from 'react'
import { auth } from '@/firebase'
import { restoredChatUser } from '@/firebase/auth'
import { createMessageId, sendMessage } from '@/firebase/firestore'
import { logFirebaseError } from '@/firebase/errors'
import { MAX_CHAT_MESSAGE_BYTES } from '@/types/chat'

interface Draft {
  body: string
  id: string | null
  status: 'idle' | 'sending' | 'sent' | 'error'
  error: string | null
}

const empty: Draft = { body: '', id: null, status: 'idle', error: null }
let owner: string | null = null
let draft = empty
const listeners = new Set<() => void>()

function announce(next: Draft) {
  draft = next
  for (const listener of listeners) listener()
}

let observing = false
function subscribe(listener: () => void) {
  // Keep only the current identity's in-memory draft after a dialog closes.
  if (!observing) {
    observing = true
    auth.onAuthStateChanged((user) => {
      if ((user?.uid ?? null) !== owner) {
        owner = user?.uid ?? null
        announce(empty)
      }
    })
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useChatDraft(uid: string) {
  const state = useSyncExternalStore(subscribe, () =>
    uid === owner ? draft : empty
  )
  const update = (body: string) => {
    const current = owner === uid ? draft : empty
    if (restoredChatUser()?.uid !== uid || current.status === 'sending') return
    owner = uid
    if (body !== current.body) announce({ ...empty, body })
  }

  const submit = () => {
    if (
      restoredChatUser()?.uid !== uid ||
      owner !== uid ||
      draft.status === 'sending' ||
      !draft.body.trim()
    )
      return
    const { body } = draft
    if (new TextEncoder().encode(body).byteLength > MAX_CHAT_MESSAGE_BYTES) {
      announce({
        ...draft,
        status: 'error',
        error: 'Message is too long. Shorten it to 4,096 bytes or less.',
      })
      return
    }

    const id = draft.id ?? createMessageId()
    const sending: Draft = { body, id, status: 'sending', error: null }
    announce(sending)
    void sendMessage({ from: uid, id, body }).then(
      () => {
        if (draft === sending) announce({ ...empty, status: 'sent' })
      },
      (error: unknown) => {
        if (draft !== sending) return
        logFirebaseError('send-chat-message', error)
        announce({
          ...sending,
          status: 'error',
          error:
            'Could not send your message. Please wait a moment and try again.',
        })
      }
    )
  }

  return { ...state, update, submit }
}
