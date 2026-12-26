/**
 * Simple 404 page displayed for unknown routes.
 * @module views/NotFound/NotFound
 */
import Typography from '@mui/material/Typography'
import Container from '@mui/material/Container'
import { Link } from 'react-router'
import { Routes } from '@/router/constants'
import { usePageEntry } from '@/router/usePageEntry'

const NotFound: React.FC = (): React.JSX.Element => {
  const heading = usePageEntry('Page not found')

  return (
    <Container
      component="main"
      sx={{
        textAlign: 'center',
        py: 4,
        bgcolor: 'background.paper',
        color: 'text.primary',
      }}
    >
      <Typography
        component="h1"
        variant="h3"
        gutterBottom
        ref={heading}
        tabIndex={-1}
      >
        404 - Page Not Found
      </Typography>
      <Typography variant="body1">
        The page you are looking for does not exist.
      </Typography>
      <Link to={Routes.ROOT}>Back to home</Link>
    </Container>
  )
}

export default NotFound
