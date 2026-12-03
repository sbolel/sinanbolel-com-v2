import React, { createContext, useState, useCallback } from 'react'
import { Message } from '@/types/chat'
import useFirebaseAuth, {
  type FirebaseAuthResult,
} from '@/hooks/useFirebaseAuth'
import useUserChats from '@/hooks/useUserChats'
import useChatMessages from '@/hooks/useChatMessages'
import type { ChatLoadResult } from '@/hooks/chatStatus'

export interface ChatState {
  messages: Message[]
  chatId: string | null
  showCaption: boolean
}

export type ChatAction =
  | { type: 'SET_MESSAGES'; payload: Message[]; chatId?: string }
  | { type: 'ADD_MESSAGE'; payload: Message }
  | { type: 'SET_CHAT_ID'; payload: string | null }
  | { type: 'SHOW_CAPTION'; payload: boolean }
  | { type: 'RESET_CHAT' }

const initialState: ChatState = {
  messages: [],
  chatId: null,
  showCaption: false,
}

export const chatReducer = (
  state: ChatState,
  action: ChatAction
): ChatState => {
  switch (action.type) {
    case 'SET_MESSAGES':
      return action.chatId !== undefined && action.chatId !== state.chatId
        ? state
        : { ...state, messages: action.payload }
    case 'ADD_MESSAGE':
      return { ...state, messages: [...state.messages, action.payload] }
    case 'SET_CHAT_ID':
      return state.chatId === action.payload
        ? state
        : {
            ...initialState,
            chatId: action.payload,
          }
    case 'SHOW_CAPTION':
      return state.showCaption === action.payload
        ? state
        : { ...state, showCaption: action.payload }
    case 'RESET_CHAT':
      return initialState
    default:
      return state
  }
}

export interface ChatContextProps {
  state: ChatState
  dispatch: React.Dispatch<ChatAction>
  auth: FirebaseAuthResult
  history: ChatLoadResult
  messageStatus: ChatLoadResult
}

const idleRead: ChatLoadResult = {
  status: 'idle',
  error: null,
  retry: () => {},
}

export const ChatContext = createContext<ChatContextProps>({
  state: initialState,
  dispatch: () => null,
  auth: {
    user: null,
    status: 'initializing',
    error: null,
    startChat: () => {},
    retry: () => {},
  },
  history: idleRead,
  messageStatus: idleRead,
})

type ChatProviderProps = React.PropsWithChildren

export const ChatProvider: React.FC<ChatProviderProps> = ({ children }) => {
  const firebaseAuth = useFirebaseAuth()
  const userId =
    firebaseAuth.status === 'ready' ? (firebaseAuth.user?.uid ?? null) : null
  const [ownedChat, setOwnedChat] = useState({
    ownerId: userId,
    generation: 0,
    state: initialState,
  })
  const { generation, state } = ownedChat
  if (ownedChat.ownerId !== userId) {
    setOwnedChat({
      ownerId: userId,
      generation: generation + 1,
      state: initialState,
    })
  }

  const scopedDispatch = useCallback(
    (action: ChatAction) => {
      setOwnedChat((current) => {
        if (current.generation !== generation) return current
        const next = chatReducer(current.state, action)
        return next === current.state ? current : { ...current, state: next }
      })
    },
    [generation]
  )

  const history = useUserChats(userId, scopedDispatch)
  const messageStatus = useChatMessages(userId, state.chatId, scopedDispatch)

  return (
    <ChatContext.Provider
      value={{
        state,
        dispatch: scopedDispatch,
        auth: firebaseAuth,
        history,
        messageStatus,
      }}
    >
      {children}
    </ChatContext.Provider>
  )
}
