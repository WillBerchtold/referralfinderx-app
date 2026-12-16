import { useEffect, useId, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import { resolveAuthEmail } from '../lib/authEmail'
import AuthShell from './AuthShell'
import ForgotPassword from './ForgotPassword'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Field from '../ui/Field'
import Icon from '../ui/Icon'
import Turnstile from '../components/Turnstile'
import { turnstileScriptRan } from '../components/turnstileScript'
import { authErrorText } from './authErrors'
import { FieldStack, RevealButton, REVEAL_ROOM, TEXT_ACTION, ThumbRoom } from './authFields'
import { CAPTCHA_ENABLED } from '../components/turnstileConfig'
import Alert from '../ui/Alert'
import { forgetSignedOutReason, peekSignedOutReason } from './signedOutReason'

// "Forgot password?" opens the self-service reset screen (ForgotPassword).
// The server mails the link itself (POST /auth/forgot-password,
// through the app's own mailer) -- Supabase's own reset mail is never used,
// so nothing here calls resetPasswordForEmail.

// How long the sign-in form waits for the address resolver before giving up on
// it. Short on purpose: the fallback is the pre-resolver behavior and is
// already correct for every account whose sign-in identity is its real mailbox,
// so waiting longer buys nothing a person would notice.
const RESOLVER_TIMEOUT_MS = 5000

/** The signed-out sign-in screen: email or username, password, and a link to reset the password. */
export default function Login() {
  // Why this browser was signed out, shown once (auth/signedOutReason.ts). Read on the first
  // render, forgotten after it, so a reload or a later visit does not show it again.
  const [signedOut] = useState(peekSignedOutReason)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle')
  const [error, setError] = useState('')
  const [forgot, setForgot] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  const [showPassword, setShowPassword] = useState(false)
  useEffect(() => {
    if (signedOut) forgetSignedOutReason()
  }, [signedOut])
  const passwordId = useId()
  const errorId = useId()

  /** The address Supabase should be asked to check. A username resolves
   * locally (synthetic domain). An email goes through the server's resolver,
   * because the address a person knows is their contact email while their
   * sign-in identity is username-derived -- only the server holds the
   * mapping. A null answer (no mapping to offer: the server never echoes what
   * was typed) and any resolver failure both fall
   * back to the typed address, which is the pre-resolver behavior and still
   * correct for accounts whose identity is their real mailbox. */
  const signInAddressFor = async (typed: string): Promise<string> => {
    if (!typed.includes('@')) return resolveAuthEmail(typed)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Bounded, because the form cannot proceed until this answers and a
      // stalled fetch never rejects -- the catch below only ever saw refusals,
      // so an API that had stopped responding left the button spinning with no
      // error, no fallback and nothing to tell the user. For example, when the
      // API's connection to the database stalls, this POST never returns,
      // and sign-in appears frozen while the identity provider is fine.
      const { sign_in } = await Promise.race([
        api.signInAddress(typed),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('resolver timed out')), RESOLVER_TIMEOUT_MS)
        }),
      ])
      return sign_in ?? resolveAuthEmail(typed)
    } catch {
      return resolveAuthEmail(typed)
    } finally {
      clearTimeout(timer)
    }
  }

  const handlePassword = async (e: FormEvent) => {
    e.preventDefault()
    setStatus('sending')
    setError('')
    let failure: unknown = null
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: await signInAddressFor(identifier),
        password,
        // Only sent when a captcha is actually configured and has produced a
        // token. Sending `undefined` is the same request the app made before
        // Turnstile existed, so a missing key, a blocked CDN or a widget that
        // failed to render all degrade to "no captcha" rather than "no login".
        ...(CAPTCHA_ENABLED && captchaToken ? { options: { captchaToken } } : {}),
      })
      failure = error
    } catch (thrown) {
      // A throw the client didn't wrap (a dropped connection) must still end
      // the spinner with words, not leave the button busy for good.
      failure = thrown ?? new Error('sign-in failed')
    }
    // Tokens are single-use. Without this, a retry after a mistyped password
    // fails on a spent token and reads as the password being wrong twice.
    setCaptchaReset((n) => n + 1)
    setCaptchaToken(null)
    if (failure) {
      // By error.code, never error.message (authErrors.ts): Supabase's
      // messages are written for developers.
      setStatus('error')
      setError(authErrorText(failure))
      return
    }
    // When Cloudflare's script ran on this page, the
    // signed-in app starts from a fresh load (the session is already stored),
    // so the tokens never share a document with third-party code.
    if (turnstileScriptRan()) {
      window.location.reload()
      return
    }
    // On success, AuthProvider's onAuthStateChange listener picks up the new session.
  }

  const failed = status === 'error'

  if (forgot) {
    return (
      <ForgotPassword
        initialIdentifier={identifier}
        onBack={() => {
          setForgot(false)
          setStatus('idle')
          setError('')
        }}
      />
    )
  }

  return (
    <AuthShell title="Sign in" lead="Use the email or username your clinic gave you." footNote>
      {/* The sign-in form: the two
          boxes joined, "Forgot password?" under them, then Sign in -- on a
          phone at the bottom of the screen, where the thumb is. */}
      {signedOut && (
        <Alert intent="caution" className="mt-6">
          {signedOut}
        </Alert>
      )}
      <form onSubmit={handlePassword} className="mt-6 grid grid-cols-[minmax(0,1fr)] max-[30rem]:flex max-[30rem]:grow max-[30rem]:flex-col">
        <FieldStack>
          <Field label="Email or username">
            {(f) => (
              <Input
                type="text"
                required
                autoFocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                invalid={failed}
                {...f}
                aria-describedby={failed ? errorId : f['aria-describedby']}
              />
            )}
          </Field>
          <Field label="Password" htmlFor={passwordId}>
            <span className="contents">
              <Input
                id={passwordId}
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                invalid={failed}
                aria-describedby={failed ? errorId : undefined}
                className={REVEAL_ROOM}
              />
              <RevealButton shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />
            </span>
          </Field>
        </FieldStack>

        {/* role="alert", so a failed sign-in is announced rather than
            silently appearing beside the fields. */}
        {failed && (
          <p id={errorId} role="alert" className="error-line mt-2">
            <Icon name="alert-triangle" size="md" className="mt-px" />
            <span>{error}</span>
          </p>
        )}

        <button type="button" onClick={() => setForgot(true)} className={TEXT_ACTION}>
          Forgot password?
        </button>

        <ThumbRoom />
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 max-[30rem]:mt-0">
          <Turnstile onToken={setCaptchaToken} resetSignal={captchaReset} stillCan="You can still sign in." align="start" />
          <Button type="submit" variant="primary" loading={status === 'sending'} className="btn-block">
            Sign in
          </Button>
        </div>
      </form>
    </AuthShell>
  )
}
