import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import AuthShell from './AuthShell'
import Alert from '../ui/Alert'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Field from '../ui/Field'
import Icon from '../ui/Icon'
import Turnstile from '../components/Turnstile'
import { AUTH_ERROR_COPY } from './authErrors'
import { RESET_COPY, RESET_SENT } from './forgotPasswordCopy'

/** The words for a refused request -- by status and the server's code,
 * never its prose. None of these depends on the account. */
function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return AUTH_ERROR_COPY.over_request_rate_limit
    if (err.status === 400 && err.message === 'captcha_failed') return AUTH_ERROR_COPY.captcha_failed
    if (err.status === 503) return RESET_COPY.unavailable
  }
  return RESET_COPY.fallback
}

interface Props {
  /** What the person had typed on the sign-in card, carried over. */
  initialIdentifier?: string
  onBack: () => void
}

/**
 * "Forgot password?" (self-service reset): one field, the
 * security check, one button -- and one confirmation, the same for every
 * account. The link itself lands on SetPassword through AuthProvider's
 * setup-link exchange, exactly like a reset a Master sends.
 */
export default function ForgotPassword({ initialIdentifier = '', onBack }: Props) {
  const [identifier, setIdentifier] = useState(initialIdentifier)
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const typed = identifier.trim()
    setStatus('sending')
    setError('')
    try {
      await api.forgotPassword(typed, captchaToken ?? '')
      setStatus('sent')
    } catch (err) {
      setStatus('error')
      setError(errorText(err))
    }
    // Single-use tokens: a retry needs a fresh one.
    setCaptchaReset((n) => n + 1)
    setCaptchaToken(null)
  }

  if (status === 'sent') {
    return (
      <AuthShell title="Check your email" footNote>
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
          <Alert intent="positive" title={RESET_SENT}>
            {RESET_COPY.expiry}
          </Alert>
          <p className="hint">{RESET_COPY.noEmail}</p>
          <Button type="button" variant="secondary" className="btn-block" onClick={onBack}>
            Back to sign in
          </Button>
        </div>
      </AuthShell>
    )
  }

  const failed = status === 'error'

  return (
    <AuthShell title="Reset your password" lead={RESET_COPY.lead} footNote>
      <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
        <Field label="Email or username">
          {(f) => (
            <Input
              type="text"
              required
              autoFocus
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              {...f}
            />
          )}
        </Field>

        <Turnstile onToken={setCaptchaToken} resetSignal={captchaReset} stillCan="You can still ask for a reset link." align="start" />

        {failed && (
          <p role="alert" className="error-line">
            <Icon name="alert-triangle" size="md" className="mt-px" />
            <span>{error}</span>
          </p>
        )}

        {/* The action row sits 24 under the last field (gap 16 + 8), as every form's does. */}
        <Button type="submit" variant="primary" loading={status === 'sending'} className="btn-block mt-2">
          Email me a reset link
        </Button>
        <p className="hint">{RESET_COPY.noEmail}</p>
      </form>
      <p className="mt-2 text-center">
        <Button type="button" variant="quiet" onClick={onBack} className="min-h-[var(--ds-size-touch)]">
          Back to sign in
        </Button>
      </p>
    </AuthShell>
  )
}
