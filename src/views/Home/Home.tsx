import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Fab from '@mui/material/Fab'
import Tooltip from '@mui/material/Tooltip'
import { visuallyHidden } from '@mui/utils'
import { usePageEntry } from '@/router/usePageEntry'
import Typography from '@mui/material/Typography'
import ChatIcon from '@mui/icons-material/Chat'
import ChatDialog from '@/components/Chat/ChatDialog'
import Image from '@/components/Image'
import styles from '@/views/Home/Home.module.scss'

const profileLinks = [
  { id: 'resume', label: 'Resume', href: '/sinan-bolel-resume.pdf' },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/sinanbolel/',
  },
  { id: 'github', label: 'GitHub', href: 'https://github.com/sbolel' },
  {
    id: 'stackoverflow',
    label: 'Stack Overflow',
    href: 'https://stackoverflow.com/users/1526037/sbolel',
  },
]

const Home: React.FC = () => {
  const heading = usePageEntry('')
  const [chatOpen, setChatOpen] = useState(false)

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
        height: '100dvh',
        textAlign: 'center',
        position: 'relative',
      }}
    >
      <Box
        component="main"
        sx={{
          pt: { xs: 2, sm: 4 },
          pb: { xs: 10, md: 4 },
          maxWidth: '100%',
          '& img': {
            display: 'block',
            marginInline: 'auto',
            maxWidth: '100%',
            maxHeight: 'min(240px, 34dvh)',
            objectFit: 'contain',
          },
        }}
      >
        <Image src="sinan-bolel.png" srcSet="sinan-bolel.png 3x" alt="" />
        <Typography
          variant="h1"
          component="h1"
          tabIndex={-1}
          ref={heading}
          sx={{
            color: 'common.white',
            fontSize: 'clamp(2rem, 10vw, 3rem)',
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
          {profileLinks.map(({ id, label, href }) => (
            <Tooltip key={id} title={label}>
              <a
                id={`a-${id}`}
                className="md-button md-fab md-raised md-button-shrink"
                href={href}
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
        id="chat-button"
        aria-label="Open chat"
        aria-expanded={chatOpen}
        aria-haspopup="dialog"
        aria-controls={chatOpen ? 'chat-dialog' : undefined}
        color="info"
        onClick={(event) => {
          event.currentTarget.focus()
          setChatOpen(true)
        }}
        size="large"
        sx={{
          position: 'fixed',
          bottom: 16,
          right: 16,
        }}
      >
        <ChatIcon />
      </Fab>
      <ChatDialog open={chatOpen} onClose={() => setChatOpen(false)} />
    </Container>
  )
}

export default Home
