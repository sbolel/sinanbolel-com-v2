import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import Container from '@mui/material/Container'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import useAuthDispatch from '@/store/auth/useAuthDispatch'
import logoutUser from '@/actions/logoutUser'
import { Routes } from '@/router/constants'
import { usePageEntry } from '@/router/usePageEntry'
import { getCognitoOptions } from '@/utils/configureCognito'

export default function SignOut() {
  const dispatch = useAuthDispatch()
  const navigate = useNavigate()
  const heading = usePageEntry('Sign out')
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const request = useRef<{ attempt: number; result: Promise<void> }>(null)

  useEffect(() => {
    if (request.current?.attempt !== attempt) {
      request.current = {
        attempt,
        result: getCognitoOptions() ? logoutUser(dispatch) : Promise.resolve(),
      }
    }

    let active = true
    void request.current.result
      .then(async () => {
        if (active) await navigate(Routes.AUTH_LOGIN, { replace: true })
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [attempt, dispatch, navigate])

  return (
    <Container sx={{ py: 4 }}>
      <Typography component="h1" variant="h4" ref={heading} tabIndex={-1}>
        Sign out
      </Typography>
      <p role="status">{failed ? '' : 'Signing out…'}</p>
      <p role="alert">
        {failed ? 'Could not sign out. Please try again.' : ''}
      </p>
      {(failed || attempt > 0) && (
        <Button
          aria-disabled={!failed}
          onClick={() => {
            if (failed) {
              setFailed(false)
              setAttempt(attempt + 1)
            }
          }}
        >
          Try again
        </Button>
      )}
    </Container>
  )
}
