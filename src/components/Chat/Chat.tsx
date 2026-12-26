import { useId, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import SendIcon from '@mui/icons-material/Send'
import MessageBubble from './MessageBubble'
import useAutoScroll from '@/hooks/useAutoScroll'
import useChatMessages from '@/hooks/useChatMessages'
import useFirebaseAuth from '@/hooks/useFirebaseAuth'
import useUserChats from '@/hooks/useUserChats'
import { useChatDraft } from '@/firebase/chatDraft'

const AuthError = ({ code }: { code: string }) => {
  switch (code) {
    case 'chat/signup-lock':
      return (
        <>
          Chat needs cross-tab support. Open this site over HTTPS in a browser
          with Web Locks enabled.
        </>
      )
    case 'chat/signup-offline':
      return <>Check your connection and try starting chat again.</>
    case 'chat/signup-storage':
      return (
        <>
          Chat needs browser storage to keep this conversation available. Allow
          site storage and reload this page.
        </>
      )
    case 'chat/signup-unconfirmed':
      return (
        <>
          Chat could not confirm your saved identity. Check your connection and
          site storage, then try again. If it still cannot be restored, clearing
          site data lets you start a new conversation and removes access to your
          previous conversations in this browser.
        </>
      )
    default:
      return <>Could not connect to chat. Please try again.</>
  }
}

function Messages({ chatId, ownerId }: { chatId: string; ownerId: string }) {
  const page = useChatMessages(chatId)
  const endRef = useRef<HTMLDivElement>(null)
  useAutoScroll(page.messages.at(-1)?.id, endRef)

  return (
    <Box sx={{ overflowY: 'auto', p: 2, minHeight: 80, flex: 1 }}>
      {page.hasMore && (
        <Button
          onClick={() => void page.loadMore()}
          disabled={page.pageStatus === 'loading'}
        >
          {page.pageStatus === 'loading'
            ? 'Loading earlier messages…'
            : 'Load earlier messages'}
        </Button>
      )}
      {page.pageStatus === 'error' && (
        <Alert severity="error">
          Could not load earlier messages. Please try again.
        </Alert>
      )}
      {page.status === 'loading' && (
        <Typography role="status">Loading messages…</Typography>
      )}
      {page.status === 'error' && (
        <Alert
          severity="error"
          action={<Button onClick={page.retry}>Retry</Button>}
        >
          Could not load messages. Check your connection and try again.
        </Alert>
      )}
      <List aria-label="Messages">
        {page.messages.map((message) => (
          <Box component="li" key={message.id}>
            <MessageBubble
              message={message}
              isCurrentUser={ownerId === message.from}
            />
          </Box>
        ))}
      </List>
      <div ref={endRef} />
    </Box>
  )
}

function Conversation({ ownerId }: { ownerId: string }) {
  const history = useUserChats(ownerId)
  const draft = useChatDraft(ownerId)
  const [archive, setArchive] = useState('')
  const archiveLabel = useId()
  const current = history.conversationId
  const earlier = history.rows.filter((chat) => chat.id !== current)
  const selectedArchive = earlier.some((chat) => chat.id === archive)
    ? archive
    : ''
  const visible = selectedArchive || current
  const isSending = draft.status === 'sending'

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        overflowX: 'hidden',
        overflowY: 'auto',
      }}
    >
      {history.status === 'loading' && (
        <Typography role="status" sx={{ p: 2 }}>
          Loading your conversation…
        </Typography>
      )}
      {history.status === 'error' && (
        <Alert
          severity="error"
          action={<Button onClick={history.retry}>Retry</Button>}
        >
          Could not confirm your conversation. Check your connection and try
          again.
        </Alert>
      )}
      {earlier.length > 0 && (
        <Box sx={{ px: 2, pt: 2 }}>
          <TextField
            id={archiveLabel}
            select
            fullWidth
            label="Conversation"
            value={selectedArchive}
            size="small"
            onChange={(event) => setArchive(event.target.value)}
          >
            <MenuItem value="">Current conversation</MenuItem>
            {earlier.map((chat, index) => (
              <MenuItem key={chat.id} value={chat.id}>
                Earlier conversation {index + 1}
              </MenuItem>
            ))}
          </TextField>
          {history.hasMore && (
            <Button
              onClick={() => void history.loadMore()}
              disabled={history.pageStatus === 'loading'}
            >
              {history.pageStatus === 'loading'
                ? 'Loading earlier conversations…'
                : 'Load earlier conversations'}
            </Button>
          )}
          {history.pageStatus === 'error' && (
            <Alert severity="error">
              Could not load earlier conversations. Please try again.
            </Alert>
          )}
        </Box>
      )}
      {visible && <Messages key={visible} chatId={visible} ownerId={ownerId} />}
      {draft.error && (
        <Alert severity="error" sx={{ mx: 2 }}>
          {draft.error}
        </Alert>
      )}
      <Typography role="status" sx={{ px: 2, color: 'text.primary' }}>
        {isSending
          ? 'Sending your message…'
          : draft.status === 'sent'
            ? 'Your message has been sent.'
            : ''}
      </Typography>
      {!selectedArchive && (
        <Box
          component="form"
          aria-busy={isSending}
          onSubmit={(event) => {
            event.preventDefault()
            if (history.status === 'ready') draft.submit()
          }}
          sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 2 }}
        >
          <TextField
            fullWidth
            multiline
            minRows={1}
            maxRows={5}
            value={draft.body}
            disabled={isSending}
            onChange={(event) => draft.update(event.target.value)}
            placeholder="Type a message"
            slotProps={{ htmlInput: { 'aria-label': 'Message input' } }}
          />
          <IconButton
            type="submit"
            color="primary"
            aria-label="Send message"
            disabled={
              !draft.body.trim() || history.status !== 'ready' || isSending
            }
          >
            <SendIcon />
          </IconButton>
        </Box>
      )}
    </Box>
  )
}

export default function Chat({ onClose }: { onClose: () => void }) {
  const auth = useFirebaseAuth()
  const disclosure = useId()
  if (auth.status === 'ready')
    return <Conversation key={auth.user.uid} ownerId={auth.user.uid} />
  if (auth.status === 'initializing' || auth.status === 'connecting') {
    return (
      <Typography role="status" sx={{ p: 2 }}>
        {auth.status === 'initializing'
          ? 'Checking for an existing chat…'
          : 'Connecting to chat…'}
      </Typography>
    )
  }
  if (
    auth.status === 'restore-error' ||
    (auth.status === 'error' && auth.error === 'chat/signup-storage')
  ) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {auth.status === 'restore-error' ? (
            'Could not restore chat. Reload the page to try again.'
          ) : (
            <AuthError code={auth.error} />
          )}
        </Alert>
        <Button onClick={() => window.location.reload()}>Reload page</Button>
      </Box>
    )
  }
  if (auth.status === 'error' && auth.error === 'chat/signup-lock') {
    return (
      <Alert severity="error" sx={{ m: 2 }}>
        <AuthError code={auth.error} />
      </Alert>
    )
  }
  return (
    <Box sx={{ p: 2 }}>
      {auth.status === 'error' && (
        <Alert severity="error" sx={{ mb: 2 }}>
          <AuthError code={auth.error} />
        </Alert>
      )}
      <Typography id={disclosure} sx={{ mb: 2 }}>
        Starting chat creates an anonymous Firebase identity in this browser.
        Messages you send are stored with that identity so you can return to
        your conversation.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Not now</Button>
        <Button
          variant="contained"
          aria-describedby={disclosure}
          onClick={auth.connect}
        >
          {auth.status === 'error' ? 'Retry starting chat' : 'Start chat'}
        </Button>
      </Box>
    </Box>
  )
}
