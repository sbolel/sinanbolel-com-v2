import React, {
  useContext,
  useRef,
  useCallback,
  useReducer,
  useMemo,
  useLayoutEffect,
} from 'react'
import { createChat, addMessageToChat } from '@/firebase/firestore'
import DOMPurify from 'dompurify'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import List from '@mui/material/List'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import SendIcon from '@mui/icons-material/Send'
import CloseIcon from '@mui/icons-material/Close'
import { ChatContext } from '@/contexts/ChatContext'
import MessageBubble from '@/components/Chat/MessageBubble'
import useAutoScroll from '@/hooks/useAutoScroll'
import {
  CHAT_SIGNUP_LOCKS_UNAVAILABLE,
  CHAT_SIGNUP_STORAGE_UNAVAILABLE,
  logFirebaseError,
} from '@/firebase/errors'

interface ChatProps {
  onClose: () => void
  open: boolean
}

const headerStyles = {
  display: 'flex',
  alignItems: 'center',
  p: 2,
  bgcolor: 'primary.main',
  color: 'white',
  position: 'relative',
}

const messageListStyles = {
  flexGrow: 1,
  overflow: 'auto',
  mb: 0.5,
  p: 1,
}

const captionStyles = {
  position: 'sticky',
  bottom: 16,
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'fit-content',
  padding: '8px 16px',
  backgroundColor: 'success.light',
  color: 'success.contrastText',
  borderRadius: 2,
  zIndex: 1,
}

const visuallyHiddenStyles = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

type ChatComponentState = {
  ownerId: string | null
  newMessage: string
  error: string | null
  pendingSend: symbol | null
}

type ChatComponentAction =
  | { type: 'CHANGE_OWNER'; ownerId: string | null }
  | { type: 'SET_MESSAGE'; message: string }
  | { type: 'SHOW_ERROR'; error: string | null }
  | { type: 'START_SEND'; request: symbol }
  | { type: 'FINISH_SEND'; request: symbol; error: string | null }

const chatReducer = (
  state: ChatComponentState,
  action: ChatComponentAction
): ChatComponentState => {
  switch (action.type) {
    case 'CHANGE_OWNER':
      return {
        ...state,
        ownerId: action.ownerId,
        newMessage: '',
        error: null,
        pendingSend: null,
      }
    case 'SET_MESSAGE':
      return { ...state, newMessage: action.message }
    case 'SHOW_ERROR':
      return { ...state, error: action.error }
    case 'START_SEND':
      return { ...state, pendingSend: action.request, error: null }
    case 'FINISH_SEND':
      if (state.pendingSend !== action.request) return state
      return {
        ...state,
        pendingSend: null,
        newMessage: action.error === null ? '' : state.newMessage,
        error: action.error,
      }
  }
}

const Chat: React.FC<ChatProps> = ({ onClose, open }) => {
  const { state, dispatch, auth, history, messageStatus } =
    useContext(ChatContext)
  const ownerId = auth.status === 'ready' ? (auth.user?.uid ?? null) : null
  const needsConsent = auth.status === 'consent-required'
  const signupLocksUnavailable = auth.error === CHAT_SIGNUP_LOCKS_UNAVAILABLE
  const signupStorageUnavailable =
    auth.error === CHAT_SIGNUP_STORAGE_UNAVAILABLE
  const needsReload =
    auth.status === 'restore-error' || signupStorageUnavailable
  const submission = useRef<symbol | null>(null)
  const captionTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [chatState, chatDispatch] = useReducer(chatReducer, {
    ownerId,
    newMessage: '',
    error: null,
    pendingSend: null,
  })
  if (chatState.ownerId !== ownerId) {
    chatDispatch({ type: 'CHANGE_OWNER', ownerId })
  }
  const isSending = chatState.pendingSend !== null

  const messagesEndRef = useRef<HTMLDivElement>(
    null
  ) as React.RefObject<HTMLDivElement>
  useAutoScroll(state.messages, messagesEndRef)

  const canSend =
    ownerId !== null &&
    history.status === 'ready' &&
    (messageStatus.status === 'ready' || messageStatus.status === 'idle')

  const clearCaptionTimer = useCallback(() => {
    if (captionTimer.current !== null) {
      clearTimeout(captionTimer.current)
      captionTimer.current = null
    }
  }, [])

  useLayoutEffect(() => {
    return () => {
      submission.current = null
      clearCaptionTimer()
      dispatch({ type: 'SHOW_CAPTION', payload: false })
    }
  }, [ownerId, dispatch, clearCaptionTimer])

  const isCurrentUser = useCallback(
    (userId: string) => userId === ownerId,
    [ownerId]
  )

  const textInputIsEmpty = !chatState.newMessage.trim()

  // Handle text input changes
  const handleMessageChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      chatDispatch({ type: 'SET_MESSAGE', message: e.target.value })
    },
    []
  )

  // Clear error handler
  const handleClearError = useCallback(() => {
    chatDispatch({ type: 'SHOW_ERROR', error: null })
  }, [])

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (submission.current !== null || !canSend || ownerId === null) return
      const trimmedMessage = chatState.newMessage.trim()
      if (trimmedMessage === '') return
      const sanitizedMessage = DOMPurify.sanitize(trimmedMessage).trim()
      if (!sanitizedMessage) {
        chatDispatch({
          type: 'SHOW_ERROR',
          error: 'Please enter a message before sending.',
        })
        return
      }

      const request = Symbol()
      submission.current = request
      chatDispatch({ type: 'START_SEND', request })
      clearCaptionTimer()
      dispatch({ type: 'SHOW_CAPTION', payload: false })

      const finish = (error: string | null) => {
        if (submission.current !== request) return false
        submission.current = null
        chatDispatch({ type: 'FINISH_SEND', request, error })
        return true
      }

      try {
        const messageData = {
          body: sanitizedMessage,
          from: ownerId,
        }

        let chatId = state.chatId
        if (!chatId) {
          chatId = await createChat(ownerId)
          if (!chatId)
            throw Object.assign(
              new Error('Chat creation did not return an ID'),
              { code: 'chat/missing-id' }
            )
          dispatch({ type: 'SET_CHAT_ID', payload: chatId })
        }
        await addMessageToChat(chatId, messageData)
      } catch (error) {
        if (finish('Failed to send message. Please try again.')) {
          logFirebaseError('send-chat-message', error)
        }
        return
      }

      if (!finish(null)) return
      dispatch({ type: 'SHOW_CAPTION', payload: true })
      captionTimer.current = setTimeout(() => {
        captionTimer.current = null
        dispatch({ type: 'SHOW_CAPTION', payload: false })
      }, 3000)
    },
    [
      chatState.newMessage,
      ownerId,
      state.chatId,
      dispatch,
      canSend,
      clearCaptionTimer,
    ]
  )

  const messageList = useMemo(
    () => (
      <List sx={{ overflow: 'auto' }}>
        {state.messages.map((msg, index) => (
          <MessageBubble
            key={index}
            message={msg}
            isCurrentUser={isCurrentUser(msg.from)}
          />
        ))}
        {state.showCaption && (
          <Paper elevation={3} sx={captionStyles}>
            <Typography variant="body2">Your message has been sent</Typography>
          </Paper>
        )}
        <div ref={messagesEndRef} />
      </List>
    ),
    [state.messages, state.showCaption, isCurrentUser]
  )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={headerStyles}>
        <Typography
          id="chat-dialog-title"
          variant="h6"
          component="div"
          sx={{
            color: 'white',
            margin: '0 auto',
            textAlign: 'center',
          }}
        >
          Chat with Sinan
        </Typography>
        <IconButton
          onClick={onClose}
          color="inherit"
          aria-label="close chat dialog"
          size="small"
          sx={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
          }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
      <Typography
        id="chat-dialog-description"
        sx={needsConsent ? { px: 2, pt: 2 } : visuallyHiddenStyles}
      >
        {needsConsent
          ? 'Starting chat creates an anonymous Firebase identity. Messages you send are stored with that identity.'
          : 'Send a message to Sinan using the chat input and send button.'}
      </Typography>
      {needsConsent && (
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', p: 2 }}>
          <Button onClick={onClose}>Not now</Button>
          <Button variant="contained" onClick={auth.startChat}>
            Start chat
          </Button>
        </Box>
      )}
      {ownerId !== null && <Box sx={messageListStyles}>{messageList}</Box>}
      {auth.status === 'initializing' && (
        <Typography role="status" sx={{ px: 2 }}>
          Checking for an existing chat...
        </Typography>
      )}
      {auth.status === 'connecting' && (
        <Typography role="status" sx={{ px: 2 }}>
          Connecting to chat...
        </Typography>
      )}
      {auth.status === 'ready' && history.status === 'loading' && (
        <Typography role="status" sx={{ px: 2 }}>
          Loading your conversation...
        </Typography>
      )}
      {messageStatus.status === 'loading' && (
        <Typography role="status" sx={{ px: 2 }}>
          Loading messages...
        </Typography>
      )}
      {(auth.status === 'error' || auth.status === 'restore-error') && (
        <Alert
          severity="error"
          action={
            !signupLocksUnavailable && (
              <Button color="inherit" onClick={auth.retry}>
                {needsReload ? 'Reload page' : 'Retry'}
              </Button>
            )
          }
        >
          {signupLocksUnavailable
            ? 'Chat needs to coordinate sign-in across tabs. Open this site over HTTPS in an up-to-date browser with Web Locks enabled.'
            : signupStorageUnavailable
              ? 'Chat needs shared browser storage. Allow site storage for this site, then reload to start chat.'
              : auth.status === 'restore-error'
                ? 'Could not restore chat. Reload the page to try again.'
                : 'Could not connect to chat. Please try again.'}
        </Alert>
      )}
      {history.status === 'error' && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={history.retry}>
              Retry
            </Button>
          }
        >
          Could not load your conversation. Please try again.
        </Alert>
      )}
      {messageStatus.status === 'error' && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={messageStatus.retry}>
              Retry
            </Button>
          }
        >
          Could not load messages. Please try again.
        </Alert>
      )}
      {chatState.error && (
        <Alert severity="error" onClose={handleClearError}>
          {chatState.error}
        </Alert>
      )}
      {open && ownerId !== null && (
        <form
          onSubmit={handleSubmit}
          aria-busy={isSending}
          style={{ display: 'flex', padding: '16px' }}
        >
          <TextField
            fullWidth
            multiline
            autoFocus
            minRows={1}
            maxRows={5}
            value={chatState.newMessage}
            disabled={isSending}
            onChange={handleMessageChange}
            placeholder="Type a message"
            variant="outlined"
            size="medium"
            slotProps={{
              htmlInput: {
                'aria-label': 'Message input',
              },
              input: {
                sx: {
                  padding: '8px',
                  paddingRight: '48px',
                },
                endAdornment: (
                  <Box
                    sx={{
                      position: 'absolute',
                      right: 12,
                      bottom: -2,
                    }}
                  >
                    <IconButton
                      type="submit"
                      color="primary"
                      aria-label="send message"
                      edge="end"
                      disabled={textInputIsEmpty || !canSend || isSending}
                      sx={{
                        transform: 'rotate(-90deg)',
                      }}
                    >
                      <SendIcon />
                    </IconButton>
                  </Box>
                ),
              },
            }}
          />
        </form>
      )}
    </Box>
  )
}

export default React.memo(Chat)
