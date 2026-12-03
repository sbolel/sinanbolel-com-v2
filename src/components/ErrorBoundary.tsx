/**
 * Generic React error boundary component.
 * @module components/ErrorBoundary
 */
import { Link, isRouteErrorResponse, useRouteError } from 'react-router'
import Container from '@mui/material/Container'
import { Routes } from '@/router/constants'
import { usePageEntry } from '@/router/usePageEntry'
import {
  GENERIC_ERROR_MESSAGE,
  NOT_FOUND_ERROR_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
  UNAUTHORIZED_ACCESS_MESSAGE,
} from '@/locales/en'
import Typography from '@mui/material/Typography'

const ErrorMessageMap = new Map<number, string>([
  [400, GENERIC_ERROR_MESSAGE],
  [401, SESSION_EXPIRED_MESSAGE],
  [403, UNAUTHORIZED_ACCESS_MESSAGE],
  [404, NOT_FOUND_ERROR_MESSAGE],
])

/**
 * A generic React error boundary component.
 * @returns {React.JSX.Element}
 */
const ErrorBoundary: React.FC = (): React.JSX.Element => {
  const error = useRouteError()
  const status = isRouteErrorResponse(error) ? error.status : 0
  const title = status === 401 ? 'Session expired' : 'Page unavailable'
  const message = ErrorMessageMap.get(status) ?? GENERIC_ERROR_MESSAGE
  const heading = usePageEntry(title, true)

  return (
    <Container
      component="main"
      sx={{ bgcolor: 'background.paper', color: 'text.primary', py: 4 }}
    >
      <Typography
        component="h1"
        variant="h3"
        tabIndex={-1}
        ref={heading}
        aria-describedby="route-error-message"
      >
        {title}
      </Typography>
      <p id="route-error-message">{message}</p>
      {status === 401 ? (
        <Link to={Routes.AUTH_LOGOUT}>Sign in again</Link>
      ) : (
        <Link to={Routes.ROOT}>Back to home</Link>
      )}
    </Container>
  )
}

export default ErrorBoundary
