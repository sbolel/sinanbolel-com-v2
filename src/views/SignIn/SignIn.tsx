/**
 * The view at the /login route that renders the sign in form.
 * @module views/SignIn/SignIn
 */
import React, { memo, ReactNode, useMemo } from 'react'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import InputFormControl from '@/components/forms/InputFormControl'
import PasswordVisibilityToggle from '@/components/PasswordVisibilityToggle'
import SubmitButton from '@/components/forms/SubmitButton'
import BlankLayout from '@/layouts/BlankLayout'
import useSignIn from '@/views/SignIn/useSignIn'
import {
  BoxWrapper,
  CenteredFlexBox,
  LoginIllustrationWrapper,
  RightWrapper,
  SignInGraphic,
  VerticalCenteredFlexBox,
} from '@/views/SignIn/SignIn.components'
import type { TContext, TFieldValues } from '@/views/SignIn/SignIn.interfaces'
import {
  PUBLIC_APP_NAME,
  SIGN_IN_CTA,
  SIGN_IN_CTA_IDP,
  SIGN_IN_DIRECTIONS,
  SIGN_IN_EMAIL_PLACEHOLDER,
} from '@/locales/en'
import CONFIG from '@/utils/config'
import { usePageEntry } from '@/router/usePageEntry'

// Extract PasswordToggle into a proper memoized component
const PasswordToggle = memo(function PasswordToggle({
  showPassword,
  setShowPassword,
}: {
  showPassword: boolean
  setShowPassword: (show: boolean) => void
}) {
  return (
    <PasswordVisibilityToggle
      showPassword={showPassword}
      setShowPassword={setShowPassword}
    />
  )
})

// Extract SignInForm into a separate memoized component
const SignInForm = memo(function SignInForm() {
  const {
    control,
    loading,
    errorMessage,
    formState,
    handleFederatedSignIn,
    handleSubmit,
    showPassword,
    setShowPassword,
  } = useSignIn()

  const helperProps = {
    'aria-live': formState.isSubmitting ? 'off' : 'polite',
  } as const

  return (
    <>
      <Box role="status">{loading ? 'Signing in…' : ''}</Box>
      <Box role="alert">{errorMessage}</Box>
      <Stack
        component="form"
        id="login-form"
        aria-labelledby="sign-in-heading"
        aria-describedby="sign-in-instructions"
        aria-busy={loading}
        noValidate
        onSubmit={(event) => {
          if (loading) event.preventDefault()
          else void handleSubmit(event)
        }}
        spacing={3}
      >
        <InputFormControl<TFieldValues, TContext>
          control={control}
          name="email"
          FormControlProps={{ required: true }}
          FormHelperTextProps={helperProps}
          InputProps={{
            autoComplete: 'username',
            placeholder: SIGN_IN_EMAIL_PLACEHOLDER,
            slotProps: { input: { inputMode: 'email' } },
          }}
        />
        <InputFormControl<TFieldValues, TContext>
          control={control}
          name="password"
          FormControlProps={{ required: true }}
          helperText="Use at least 8 characters."
          FormHelperTextProps={helperProps}
          InputProps={{
            autoComplete: 'current-password',
            endAdornment: (
              <PasswordToggle
                showPassword={showPassword}
                setShowPassword={setShowPassword}
              />
            ),
            type: showPassword ? 'text' : 'password',
          }}
        />
        <SubmitButton aria-disabled={loading} fullWidth name="login">
          {SIGN_IN_CTA}
        </SubmitButton>
        {CONFIG.IDP_ENABLED && (
          <>
            <Typography align="center" component="p" variant="subtitle2">
              or...
            </Typography>
            <Button
              fullWidth
              type="button"
              aria-disabled={loading}
              onClick={() => void handleFederatedSignIn()}
              variant="outlined"
            >
              {SIGN_IN_CTA_IDP}
            </Button>
          </>
        )}
      </Stack>
    </>
  )
})

/**
 * Component that renders the page containing the sign in form.
 * @returns {React.JSX.Element} component that renders the the sign in form.
 */
const SignIn = (): React.JSX.Element => {
  const heading = usePageEntry('Sign in')
  const { breakpoints } = useTheme()
  const hidden = useMediaQuery(breakpoints.down('md'))

  // Memoize logo component
  const LogoComponent = useMemo(() => {
    if (hidden) return null

    return (
      <CenteredFlexBox
        sx={{
          position: 'absolute',
          left: 40,
          top: 30,
        }}
      >
        <SignInGraphic />
        <Typography
          component="span"
          variant="h6"
          sx={{
            fontSize: '1.5rem !important',
            lineHeight: 1,
            ml: 2,
          }}
        >
          {PUBLIC_APP_NAME}
        </Typography>
      </CenteredFlexBox>
    )
  }, [hidden])

  return (
    <BoxWrapper
      id="box-wrapper"
      sx={{
        minHeight: '100dvh',
        position: 'relative',
      }}
    >
      {hidden === false && (
        <CenteredFlexBox sx={{ flex: 1, position: 'relative' }}>
          <LoginIllustrationWrapper />
        </CenteredFlexBox>
      )}
      <RightWrapper hidden={hidden}>
        <CenteredFlexBox
          sx={{
            backgroundColor: 'background.paper',
            flexFlow: 'column',
            boxSizing: 'border-box',
            minHeight: '100%',
            p: 7,
          }}
        >
          {LogoComponent}
          <VerticalCenteredFlexBox>
            <Box sx={{ mb: 6 }}>
              <Typography
                component="h1"
                variant="h5"
                ref={heading}
                tabIndex={-1}
                id="sign-in-heading"
              >
                Sign in
              </Typography>
              <Typography variant="body2" id="sign-in-instructions">
                {SIGN_IN_DIRECTIONS}
              </Typography>
            </Box>
            <SignInForm />
          </VerticalCenteredFlexBox>
        </CenteredFlexBox>
      </RightWrapper>
    </BoxWrapper>
  )
}

SignIn.getLayout = (page: ReactNode) => <BlankLayout>{page}</BlankLayout>

export default memo(SignIn)
