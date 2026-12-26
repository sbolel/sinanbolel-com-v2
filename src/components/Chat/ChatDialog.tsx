import { lazy, Suspense, useId } from 'react'
import Box from '@mui/material/Box'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { FIREBASE_CONFIG } from '@/utils/config'

const Chat = lazy(() => import('./Chat'))

interface ChatDialogProps {
  open: boolean
  onClose: () => void
}

export default function ChatDialog({ open, onClose }: ChatDialogProps) {
  const title = useId()
  const configured =
    FIREBASE_CONFIG.apiKey.trim() && FIREBASE_CONFIG.projectId.trim()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={title}
      slotProps={{
        paper: {
          id: 'chat-dialog',
          sx: {
            position: 'fixed',
            bottom: 80,
            right: 16,
            m: 0,
            width: { xs: 'calc(100% - 32px)', sm: 400, md: 450 },
            maxHeight: 'calc(100% - 96px)',
          },
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1,
          bgcolor: 'grey.900',
          color: 'common.white',
        }}
      >
        <Typography id={title} component="h2" variant="h6">
          Chat with Sinan
        </Typography>
        <IconButton
          color="inherit"
          aria-label="Close chat dialog"
          onClick={onClose}
        >
          <CloseIcon />
        </IconButton>
      </Box>
      {open &&
        (configured ? (
          <Suspense
            fallback={
              <Typography role="status" sx={{ p: 2 }}>
                Loading chat…
              </Typography>
            }
          >
            <Chat onClose={onClose} />
          </Suspense>
        ) : (
          <Typography role="alert" sx={{ p: 2 }}>
            Chat is unavailable right now.
          </Typography>
        ))}
    </Dialog>
  )
}
