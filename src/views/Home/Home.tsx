import React, { useState, useRef, useEffect } from 'react'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Dialog from '@mui/material/Dialog'
import Fab from '@mui/material/Fab'
import Tooltip from '@mui/material/Tooltip'
import { visuallyHidden } from '@mui/utils'
import { usePageEntry } from '@/router/usePageEntry'
import Typography from '@mui/material/Typography'
import ChatIcon from '@mui/icons-material/Chat'
import Chat from '@/components/Chat/Chat'
import Image from '@/components/Image'
import styles from '@/views/Home/Home.module.scss'

const profileLinks = [
  { id: 'resume', label: 'Resume' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'github', label: 'GitHub' },
  { id: 'stackoverflow', label: 'Stack Overflow' },
]

const Home: React.FC = () => {
  const heading = usePageEntry('')
  const [chatOpen, setChatOpen] = useState(false)
  const chatButtonRef = useRef<HTMLButtonElement>(null)

  const toggleChat = () => {
    setChatOpen(!chatOpen)
  }

  // Focus management when chat closes
  useEffect(() => {
    if (!chatOpen && chatButtonRef.current) {
      setTimeout(() => {
        chatButtonRef.current?.focus()
      }, 100)
    }
  }, [chatOpen])

  return (
    <Container
      className={styles.container}
      maxWidth={false}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'safe center',
        overflowY: 'auto',
        height: '100%',
        textAlign: 'center',
        position: 'relative',
      }}
    >
      <Box
        component="main"
        sx={{
          py: 4,
          maxWidth: '100%',
          '& img': { maxWidth: '100%', maxHeight: 240, objectFit: 'contain' },
        }}
      >
        <Image
          src="sinan-bolel.png"
          srcSet="sinan-bolel.png 3x"
          alt=""
          sx={{ height: '240' }}
        />
        <Typography
          variant="h1"
          component="h1"
          tabIndex={-1}
          ref={heading}
          sx={{
            color: 'common.white',
            fontSize: '3rem',
            fontWeight: 300,
            marginBottom: '.5rem',
            textShadow: 'rgb(75, 75, 75) 1px 0',
          }}
        >
          Sinan Bolel
        </Typography>
        <Typography
          variant="h2"
          component="p"
          sx={{ color: 'common.white', fontSize: '1.5rem', fontWeight: 200 }}
        >
          Principal Software Engineer
        </Typography>
        <Box
          component="nav"
          aria-label="Profile links"
          className={styles.connections}
        >
          <Box
            component="span"
            id="profile-link-description"
            sx={visuallyHidden}
          >
            Opens in a new tab
          </Box>
          {profileLinks.map(({ id, label }) => (
            <Tooltip key={id} title={label}>
              <a
                id={`a-${id}`}
                className="md-button md-fab md-raised md-button-shrink"
                href={`https://sinanbolel.com/${id}`}
                target="_blank"
                aria-label={label}
                aria-describedby="profile-link-description"
                rel="noreferrer"
              >
                <div
                  aria-hidden="true"
                  className={`md-font ion-logo ion-logo-${id}`}
                />
              </a>
            </Tooltip>
          ))}
        </Box>
      </Box>
      <Fab
        ref={chatButtonRef}
        id="chat-button"
        aria-label={chatOpen ? 'close chat' : 'open chat'}
        aria-expanded={chatOpen}
        aria-controls="chat-dialog"
        color="info"
        onClick={toggleChat}
        size="large"
        sx={{
          position: 'fixed',
          bottom: 16,
          right: 16,
        }}
      >
        <ChatIcon />
      </Fab>
      <Dialog
        open={chatOpen}
        onClose={toggleChat}
        aria-labelledby="chat-dialog-title"
        aria-describedby="chat-dialog-description"
        id="chat-dialog"
        slotProps={{
          paper: {
            sx: {
              position: 'fixed',
              bottom: 80,
              right: 16,
              m: 0,
              width: {
                xs: 'calc(100% - 32px)',
                sm: 350,
                md: 400,
                lg: 450,
              },
              maxHeight: 'calc(100% - 96px)',
            },
          },
        }}
      >
        <Chat onClose={toggleChat} />
      </Dialog>
    </Container>
  )
}

export default Home
