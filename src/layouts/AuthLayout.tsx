/**
 * Layout for authentication pages with white background.
 * @module layouts/AuthLayout
 */
import { Outlet } from 'react-router'
import Box from '@mui/material/Box'

const AuthLayout: React.FC = (): React.JSX.Element => (
  <Box
    component="main"
    sx={{
      width: '100%',
      minHeight: '100vh',
      backgroundColor: 'background.paper',
      color: 'text.primary',
      overflow: 'auto',
      maxHeight: '100vh',
      '& [role="alert"]': { color: '#B42318' },
      '& :is(a, button):focus-visible': {
        outline: '2px solid #051094',
        outlineOffset: 2,
      },
    }}
  >
    <Outlet />
  </Box>
)

export default AuthLayout
