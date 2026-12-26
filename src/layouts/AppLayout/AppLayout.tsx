/**
 * The layout for rendering the authenticated user's layout.
 * @module layouts/AppLayout/AppLayout
 */
import { useState, useRef } from 'react'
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
import Fab from '@mui/material/Fab'
import Tooltip from '@mui/material/Tooltip'
import AlertMessage from '@/components/AlertMessage'
import AppBar from '@/components/AppBar'
import AppDrawer from '@/components/AppDrawer'
import AuthButton from '@/components/HeaderAuthButton'
import MenuListItems from '@/layouts/AppLayout/AppDrawerButtonList'
import ChatDialog from '@/components/Chat/ChatDialog'
import { DASHBOARD_TITLE } from '@/locales/en'
import type dashboardLoader from '@/views/Dashboard/Dashboard.loader'

/**
 * The main layout that renders the application layout for authenticated users.
 * If the user is not authenticated, they will be redirected to the login page.
 * @returns {React.JSX.Element} The main application layout component.
 */
const AppLayout: React.FC = (): React.JSX.Element => {
  const mainRef = useRef<HTMLElement>(null)
  const drawerButtonRef = useRef<HTMLButtonElement>(null)
  const { jwtToken } = useLoaderData<typeof dashboardLoader>()
  const [drawerOpen, setDrawerOpen] = useState(true)
  const [chatOpen, setChatOpen] = useState(false)

  const [chatClicked, setChatClicked] = useState(false)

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
            <AuthButton authenticated={Boolean(jwtToken)} />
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
            color="primary"
            aria-label="Open chat"
            aria-expanded={chatOpen}
            aria-haspopup="dialog"
            aria-controls={chatOpen ? 'chat-dialog' : undefined}
            sx={{
              position: 'fixed',
              bottom: 16,
              right: 16,
            }}
            onClick={(event) => {
              event.currentTarget.focus()
              setChatClicked(true)
              setChatOpen(true)
            }}
          >
            <ChatIcon />
          </Fab>
        </Tooltip>
        <ChatDialog open={chatOpen} onClose={() => setChatOpen(false)} />
      </Box>
    </>
  )
}

export default AppLayout
