/**
 * The layout for rendering the authenticated user's layout.
 * @module layouts/AppLayout/AppLayout
 */
import { useCallback, useState, Suspense, useRef, useEffect } from 'react'
import { Outlet, useLoaderData } from 'react-router'
import CssBaseline from '@mui/material/CssBaseline'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import MenuIcon from '@mui/icons-material/Menu'
import ChatIcon from '@mui/icons-material/Chat'
import CloseIcon from '@mui/icons-material/Close'
import CircularProgress from '@mui/material/CircularProgress'
import Fab from '@mui/material/Fab'
import Tooltip from '@mui/material/Tooltip'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import AlertMessage from '@/components/AlertMessage'
import AppBar from '@/components/AppBar'
import AppDrawer from '@/components/AppDrawer'
import AuthButton from '@/components/HeaderAuthButton'
import MenuListItems from '@/layouts/AppLayout/AppDrawerButtonList'
import Chat from '@/components/Chat/Chat'
import { DASHBOARD_TITLE } from '@/locales/en'
import type { AuthLoaderData } from '@/router/authLoader'

/**
 * The main layout that renders the application layout for authenticated users.
 * If the user is not authenticated, they will be redirected to the login page.
 * @returns {React.JSX.Element} The main application layout component.
 */
const AppLayout: React.FC = (): React.JSX.Element => {
  const mainRef = useRef<HTMLElement>(null)
  const drawerButtonRef = useRef<HTMLButtonElement>(null)
  const { jwtToken } = useLoaderData() as AuthLoaderData
  const [drawerOpen, setDrawerOpen] = useState(true)
  const [chatOpen, setChatOpen] = useState(false)

  const [chatClicked, setChatClicked] = useState(false)

  const chatButtonRef = useRef<HTMLButtonElement>(null)
  const toggleChat = useCallback(() => {
    setChatClicked(true)
    setChatOpen(!chatOpen)
  }, [chatOpen])

  // Focus management when chat closes
  useEffect(() => {
    if (!chatOpen && chatClicked && chatButtonRef.current) {
      setTimeout(() => {
        chatButtonRef.current?.focus()
      }, 100)
    }
  }, [chatOpen, chatClicked])

  return (
    <>
      <CssBaseline />
      <Box
        data-testid="app"
        data-authenticated={Boolean(jwtToken)}
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          width: '100%',
          flexGrow: 1,
          height: '100dvh',
          overflow: 'auto',
        }}
      >
        <Box
          component="a"
          href="#main-content"
          onClick={(event) => {
            if (mainRef.current) {
              event.preventDefault()
              mainRef.current.focus()
            }
          }}
          sx={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            padding: 0,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
            '&:focus': {
              width: 'auto',
              height: 'auto',
              clipPath: 'none',
              top: 6,
              left: 6,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              outline: '2px solid white',
              boxShadow: '0 0 0 4px #051094',
              p: 2,
              zIndex: (theme) => theme.zIndex.appBar + 102,
            },
          }}
        >
          Skip to main content
        </Box>
        <AlertMessage />

        {/* top nav bar */}
        <AppBar
          position="absolute"
          open={drawerOpen}
          color="secondary"
          sx={{
            position: { xs: 'static', sm: 'absolute' },
            bgcolor: 'secondary.dark',
            '& :is(a, button):focus-visible': {
              outline: '2px solid white',
              outlineOffset: 2,
            },
          }}
        >
          <Toolbar sx={{ minWidth: 0 }}>
            <IconButton
              color="inherit"
              ref={drawerButtonRef}
              onClick={() => setDrawerOpen((open) => !open)}
              aria-label="Toggle dashboard navigation"
              aria-expanded={drawerOpen}
              aria-controls="dashboard-navigation"
            >
              {drawerOpen ? <ChevronLeftIcon /> : <MenuIcon />}
            </IconButton>
            <Typography
              color="inherit"
              component="span"
              noWrap
              sx={{ flexGrow: 1, minWidth: 0, color: 'common.white' }}
              variant="h6"
              data-testid="appbar-title"
            >
              {DASHBOARD_TITLE}
            </Typography>
            <AuthButton />
          </Toolbar>
        </AppBar>

        {/* menu drawer */}
        <AppDrawer
          id="dashboard-navigation"
          open={drawerOpen}
          data-open={drawerOpen}
          data-testid="app-drawer"
          aria-label="Dashboard navigation"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && drawerOpen) {
              event.preventDefault()
              setDrawerOpen(false)
              drawerButtonRef.current?.focus()
            }
          }}
        >
          <Toolbar sx={{ display: { xs: 'none', sm: 'flex' } }} />
          <Divider />
          <List>
            <MenuListItems />
          </List>
        </AppDrawer>
        <Container
          component="main"
          id="main-content"
          tabIndex={-1}
          ref={mainRef}
          sx={{
            mt: (theme) => ({ sm: `${theme.mixins.toolbar.minHeight}px` }),
            pt: 4,
            minWidth: 0,
          }}
        >
          <Outlet />
        </Container>
        <Tooltip
          title="Let's chat"
          open={!chatClicked}
          disableHoverListener={chatClicked}
          placement="left"
        >
          <Fab
            ref={chatButtonRef}
            color="primary"
            aria-label={chatOpen ? 'close chat' : 'open chat'}
            aria-expanded={chatOpen}
            aria-controls="chat-dialog"
            sx={{
              position: 'fixed',
              bottom: 16,
              right: 16,
            }}
            onClick={toggleChat}
          >
            {chatOpen ? <CloseIcon /> : <ChatIcon />}
          </Fab>
        </Tooltip>
        <Dialog
          open={chatOpen}
          onClose={toggleChat}
          aria-labelledby="chat-dialog-title"
          aria-describedby="chat-dialog-description"
          maxWidth="sm"
          fullWidth
          id="chat-dialog"
        >
          <DialogContent>
            <Suspense fallback={<CircularProgress />}>
              <Chat />
            </Suspense>
          </DialogContent>
        </Dialog>
      </Box>
    </>
  )
}

export default AppLayout
