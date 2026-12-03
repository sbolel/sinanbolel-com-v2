/**
 * @module components/AppDrawer
 */
import { styled } from '@mui/material/styles'
import MuiDrawer from '@mui/material/Drawer'
import { MuiDrawerWidth } from '@/theme/theme'

const StyledDrawer = styled(MuiDrawer, {
  shouldForwardProp: (prop) => prop !== 'open',
})(({ theme, open }) => ({
  '& .MuiPaper-root': {
    backgroundColor:
      theme.palette.mode === 'light'
        ? theme.palette.grey[200]
        : theme.palette.grey[900],
  },
  '& .MuiDrawer-root': {
    overflow: 'auto',
    height: '100vh',
    position: 'fixed',
    width: MuiDrawerWidth,
  },
  '& .MuiDrawer-paper': {
    position: 'relative',
    whiteSpace: 'nowrap',
    width: MuiDrawerWidth,
    transition: theme.transitions.create('width', {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
    }),
    boxSizing: 'border-box',
    [theme.breakpoints.down('sm')]: {
      width: open ? '100%' : 48,
    },
    ...(!open && {
      transition: theme.transitions.create('width', {
        easing: theme.transitions.easing.sharp,
        duration: theme.transitions.duration.leavingScreen,
      }),
      width: 48,
      '& .MuiListItemButton-root': {
        justifyContent: 'center',
        paddingInline: 0,
      },
      '& .MuiListItemText-root': { display: 'none' },
    }),
  },
  '& .MuiListItemIcon-root': {
    minWidth: 'auto',
    margin: 0,
    color: 'inherit',
  },
}))

const AppDrawer = (props: React.ComponentProps<typeof StyledDrawer>) => (
  <StyledDrawer component="nav" variant="permanent" {...props} />
)

export default AppDrawer
