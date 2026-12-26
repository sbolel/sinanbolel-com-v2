import { Link, useLocation } from 'react-router'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import InputFormControl from '@/components/forms/InputFormControl'
import PasswordVisibilityToggle from '@/components/PasswordVisibilityToggle'
import SubmitButton from '@/components/forms/SubmitButton'
import { Routes } from '@/router/constants'
import { usePageEntry } from '@/router/usePageEntry'
import { getCognitoOptions } from '@/utils/configureCognito'
import useSignIn from '@/views/SignIn/useSignIn'
import SignInChallengeForm from '@/views/SignIn/SignInChallenge'
import {
  BoxWrapper,
  CenteredFlexBox,
  LoginIllustrationWrapper,
  RightWrapper,
  SignInGraphic,
  VerticalCenteredFlexBox,
} from '@/views/SignIn/SignIn.components'
import {
  PUBLIC_APP_NAME,
  SIGN_IN_CTA,
  SIGN_IN_CTA_IDP,
  SIGN_IN_DIRECTIONS,
  SIGN_IN_EMAIL_PLACEHOLDER,
} from '@/locales/en'

function SignInForm({
  federatedSignInFailed,
  federatedSignInEnabled,
}: {
  federatedSignInFailed: boolean
  federatedSignInEnabled: boolean
}) {
  const {
    challenge,
    control,
    error,
    pending,
    isSubmitting,
    showPassword,
    setShowPassword,
    onCredentials,
    onFederatedSignIn,
    onChallenge,
    restart,
  } = useSignIn(federatedSignInFailed)
  const busy = pending !== null
  const fieldFeedback = {
    'aria-live': isSubmitting ? 'off' : 'polite',
  } as const

  return (
    <Stack spacing={2}>
      {challenge ? (
        <SignInChallengeForm
          key={challenge.signInStep}
          step={challenge}
          busy={busy}
          onSubmit={onChallenge}
          onRestart={restart}
        />
      ) : (
        <Stack
          component="form"
          aria-labelledby="sign-in-heading"
          aria-describedby="sign-in-instructions"
          aria-busy={busy}
          onSubmit={onCredentials}
          noValidate
          spacing={2}
        >
          <InputFormControl
            control={control}
            name="email"
            FormControlProps={{ required: true }}
            FormHelperTextProps={fieldFeedback}
            InputProps={{
              autoComplete: 'username',
              type: 'email',
              readOnly: busy,
              placeholder: SIGN_IN_EMAIL_PLACEHOLDER,
            }}
          />
          <InputFormControl
            control={control}
            name="password"
            FormControlProps={{ required: true }}
            FormHelperTextProps={fieldFeedback}
            InputProps={{
              autoComplete: 'current-password',
              type: showPassword ? 'text' : 'password',
              readOnly: busy,
              endAdornment: (
                <PasswordVisibilityToggle
                  showPassword={showPassword}
                  setShowPassword={setShowPassword}
                />
              ),
            }}
          />
          <SubmitButton fullWidth aria-disabled={busy}>
            {SIGN_IN_CTA}
          </SubmitButton>
          {federatedSignInEnabled && (
            <Button
              fullWidth
              type="button"
              onClick={onFederatedSignIn}
              aria-disabled={busy}
              variant="outlined"
            >
              {SIGN_IN_CTA_IDP}
            </Button>
          )}
        </Stack>
      )}
      <Box>
        <Typography role="status">
          {pending === 'idp'
            ? 'Opening identity provider…'
            : pending === 'challenge'
              ? 'Verifying…'
              : pending === 'password'
                ? 'Signing in…'
                : ''}
        </Typography>
        {busy && <LinearProgress aria-hidden="true" />}
        <Typography role="alert" sx={{ color: '#B42318' }}>
          {error}
        </Typography>
      </Box>
    </Stack>
  )
}

export default function SignIn() {
  const { breakpoints } = useTheme()
  const compact = useMediaQuery(breakpoints.down('md'))
  const heading = usePageEntry('Sign in')
  const { key, state } = useLocation()
  const cognito = getCognitoOptions()

  return (
    <BoxWrapper sx={{ minHeight: '100dvh', position: 'relative' }}>
      {!compact && (
        <CenteredFlexBox sx={{ flex: 1, position: 'relative' }}>
          <LoginIllustrationWrapper />
        </CenteredFlexBox>
      )}
      <RightWrapper hidden={compact}>
        <CenteredFlexBox
          sx={{
            backgroundColor: 'background.paper',
            flexFlow: 'column',
            minHeight: '100%',
            p: { xs: 0, sm: 4, md: 7 },
            boxSizing: 'border-box',
          }}
        >
          {!compact && (
            <CenteredFlexBox sx={{ position: 'absolute', left: 40, top: 30 }}>
              <SignInGraphic />
              <Typography variant="h6" component="span" sx={{ ml: 2 }}>
                {PUBLIC_APP_NAME}
              </Typography>
            </CenteredFlexBox>
          )}
          <VerticalCenteredFlexBox>
            <Box sx={{ mb: 4 }}>
              <Typography
                variant="h5"
                component="h1"
                id="sign-in-heading"
                ref={heading}
                tabIndex={-1}
              >
                Sign in
              </Typography>
              {cognito && (
                <Typography variant="body2" id="sign-in-instructions">
                  {SIGN_IN_DIRECTIONS}
                </Typography>
              )}
            </Box>
            {cognito ? (
              <SignInForm
                key={key}
                federatedSignInFailed={state?.federatedSignInFailed === true}
                federatedSignInEnabled={Boolean(cognito.loginWith)}
              />
            ) : (
              <>
                <Typography sx={{ mb: 2 }}>Sign-in is unavailable.</Typography>
                <Link to={Routes.ROOT}>Back to home</Link>
              </>
            )}
          </VerticalCenteredFlexBox>
        </CenteredFlexBox>
      </RightWrapper>
    </BoxWrapper>
  )
}
