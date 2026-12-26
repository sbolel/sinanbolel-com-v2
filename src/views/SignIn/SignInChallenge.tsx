import { useEffect, useRef, type FormEvent } from 'react'
import { type ConfirmSignInInput } from 'aws-amplify/auth'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import SubmitButton from '@/components/forms/SubmitButton'
import type { SignInChallenge } from '@/actions/loginUser'
import toTitleCase from '@/utils/toTitleCase'

const MFA_LABELS = {
  EMAIL: 'Email',
  SMS: 'Text message',
  TOTP: 'Authenticator app',
}

function ChallengePrompt({
  step,
  busy,
}: {
  step: SignInChallenge
  busy: boolean
}) {
  switch (step.signInStep) {
    case 'CONTINUE_SIGN_IN_WITH_MFA_SELECTION':
    case 'CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION':
      return (
        <TextField
          name="challenge"
          label="Verification method"
          select
          required
          defaultValue=""
          disabled={busy}
        >
          {step.allowedMFATypes?.map((method) => (
            <MenuItem key={method} value={method}>
              {MFA_LABELS[method]}
            </MenuItem>
          ))}
        </TextField>
      )

    case 'CONTINUE_SIGN_IN_WITH_EMAIL_SETUP':
      return (
        <TextField
          name="challenge"
          label="Verification email"
          type="email"
          autoComplete="email"
          required
          slotProps={{ input: { readOnly: busy } }}
        />
      )

    case 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED':
      return (
        <>
          <TextField
            name="challenge"
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            slotProps={{ input: { readOnly: busy } }}
          />
          {step.missingAttributes?.map((attribute) => (
            <TextField
              key={attribute}
              name={`attribute:${attribute}`}
              label={toTitleCase(attribute.replaceAll('_', ' '))}
              required
              slotProps={{ input: { readOnly: busy } }}
            />
          ))}
        </>
      )

    default: {
      const setup = step.signInStep === 'CONTINUE_SIGN_IN_WITH_TOTP_SETUP'
      const instructions =
        step.signInStep === 'CONFIRM_SIGN_IN_WITH_SMS_CODE'
          ? 'Enter the code sent by text message.'
          : step.signInStep === 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE'
            ? 'Enter the code sent to your email.'
            : 'Enter the code from your authenticator app.'

      return (
        <>
          {setup && (
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              Add this setup key to your authenticator app.{' '}
              <code aria-label="Authenticator setup key">
                {step.totpSetupDetails.sharedSecret}
              </code>
            </Typography>
          )}
          <TextField
            name="challenge"
            label="Verification code"
            autoComplete="one-time-code"
            helperText={instructions}
            required
            slotProps={{
              input: { readOnly: busy },
              htmlInput: { inputMode: 'numeric' },
            }}
          />
        </>
      )
    }
  }
}

export default function SignInChallengeForm({
  step,
  busy,
  onSubmit,
  onRestart,
}: {
  step: SignInChallenge
  busy: boolean
  onSubmit: (value: ConfirmSignInInput) => Promise<void>
  onRestart: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const fields = new FormData(event.currentTarget)
    const challengeResponse = fields.get('challenge')
    if (typeof challengeResponse !== 'string') return

    const attributes =
      step.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED'
        ? (step.missingAttributes ?? [])
        : []
    const userAttributes = Object.fromEntries(
      attributes.map((attribute) => [
        attribute,
        String(fields.get(`attribute:${attribute}`) ?? ''),
      ])
    )

    void onSubmit({
      challengeResponse,
      ...(attributes.length > 0 && { options: { userAttributes } }),
    })
  }

  return (
    <Stack
      component="form"
      aria-labelledby="sign-in-challenge"
      aria-busy={busy}
      spacing={2}
      onSubmit={handleSubmit}
    >
      <Typography
        component="h2"
        variant="h6"
        id="sign-in-challenge"
        tabIndex={-1}
        ref={heading}
      >
        {step.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED'
          ? 'Set a new password'
          : 'Verify your sign-in'}
      </Typography>
      <ChallengePrompt step={step} busy={busy} />
      <SubmitButton fullWidth aria-disabled={busy}>
        Continue
      </SubmitButton>
      <Button type="button" aria-disabled={busy} onClick={onRestart}>
        Start sign-in again
      </Button>
    </Stack>
  )
}
