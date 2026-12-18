import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthProvider'
import AuthShell, { AuthGlyph, AuthHelp } from './AuthShell'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import MfaEnrollForm from './MfaEnrollForm'
import CodeCells from './CodeCells'
import { ThumbRoom } from './authFields'
import { CODE_LENGTH } from './mfaCode'
import { authErrorText } from './authErrors'
import { APP_NAME } from '../lib/appName'

/** Shown when the account holds no authenticator to check a code against. */
export const NO_FACTOR = 'This account has no authenticator app set up. A Master at your clinic can reset two-step sign-in for you.'

/**
 * The second factor at sign-in: enrol if there isn't one, enter a code if there is.
 *
 * Both states live in one component because they are one moment for the user --
 * "finish signing in" -- and splitting them would mean two screens that have to
 * agree about which one is showing. Which state applies is read from Supabase's
 * assurance level rather than tracked here: `aal1`/`aal2` means a factor exists
 * and the code has not been entered yet; `aal1`/`aal1` means nothing is enrolled.
 *
 * This screen decides nothing. The API refuses under-authenticated requests on
 * its own (`require_verified_user`), so what is rendered here is a convenience,
 * not the control -- the same reason the role gates are enforced server-side.
 *
 * Reached only when the server says enforcement is on. Voluntary enrolment
 * before that happens lives in Settings → Account and shares the same form.
 */
export default function MfaGate() {
  const { aal, refreshAal, signOut } = useAuth()

  // Until the assurance level has actually been read, neither branch is known to
  // be the right one -- and "not enrolled" is the expensive guess, because the
  // enrolment form begins by enrolling. On an account that already holds a
  // verified factor that call can only fail.
  if (!aal) {
    return (
      <AuthShell title="Two-step sign-in">
        <p className="mt-2 text-[length:var(--fs-15)] text-[var(--ds-color-muted)]" role="status">Checking your sign-in…</p>
        {/* A read that never succeeds would otherwise leave this screen with no
            control on it, which is the lockout the rest of this work removed. */}
        <SwitchUser onClick={() => void signOut()} />
      </AuthShell>
    )
  }

  const enrolled = aal.next === 'aal2'

  if (enrolled) return <Challenge onVerified={refreshAal} onGiveUp={() => signOut()} />

  return (
    <AuthShell
      wide
      // The sprite's shield; `.icon` is unlayered, so its 20 needs the `!`.
      badge={<Icon name="shield" className="size-5!" />}
      title="Set up two-step sign-in"
      lead="Your clinic asks for a code from your phone each time you sign in. This takes about a minute."
      footNote
    >
      <MfaEnrollForm onEnrolled={refreshAal} stepLevel={2} />
      <AuthHelp>
        Keep the app on a phone you'll have with you. If you lose it, a Master at your clinic can reset this.
      </AuthHelp>
      <SwitchUser onClick={() => void signOut()} />
    </AuthShell>
  )
}

/**
 * The quiet button that leaves this account, a 44 target. Its words start on
 * the column edge with everything above them: the button is pulled left by
 * its own side padding (`.btn-quiet`'s 12).
 */
function SwitchUser({ onClick }: { onClick: () => void }) {
  return (
    <p className="mt-2">
      <Button type="button" variant="quiet" onClick={onClick} className="ml-[calc(var(--ds-space-1h)*-1)] min-h-[var(--ds-size-touch)]">Sign in as someone else</Button>
    </p>
  )
}

function Challenge({ onVerified, onGiveUp }: { onVerified: () => Promise<void>; onGiveUp: () => Promise<void> }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const codeRef = useRef<HTMLInputElement>(null)
  // A synchronous guard: `busy` is React state (its update is batched), so it
  // cannot by itself stop a same-tick second call -- the auto-submit effect
  // below firing and a stray Enter/Verify click landing in the same
  // microtask. This ref is set the instant a check starts and cleared only
  // when it is done, so whichever call arrives second always sees it set.
  const verifying = useRef(false)

  const verify = async (candidate: string) => {
    if (verifying.current || candidate.length < CODE_LENGTH) return
    verifying.current = true
    setBusy(true)
    setError('')
    try {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
      if (listError) throw listError
      const factor = factors?.totp?.[0]
      if (!factor) {
        setError(NO_FACTOR)
        verifying.current = false
        setBusy(false)
        return
      }

      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: candidate,
      })
      if (verifyError) throw verifyError
      // The session is now aal2. Re-reading it is what moves the app past this
      // screen -- deliberately not a local flag, so the gate always reflects the
      // token rather than what this component believes about it.
      await onVerified()
    } catch (err) {
      // A wrong code must not sign anyone out -- "try again" has to leave the
      // session it is retrying against intact. The words come from the
      // error's code, never its developer-facing message.
      setError(authErrorText(err))
      setCode('')
      verifying.current = false
      setBusy(false)
      // Disabled while checking, the input lost focus; hand it back.
      requestAnimationFrame(() => codeRef.current?.focus())
    }
  }

  // Auto-submit: a complete code checks itself, whether it arrived by
  // typing, a paste, or the phone's autofill -- all three land here as one
  // `setCode` call once `code` reaches six digits. `code` is the only
  // dependency, so this runs once per distinct six-digit value; a failed
  // check clears `code` (above), so the same wrong code is never re-checked
  // on its own, only if the person types it in again. The Verify button and
  // Enter still work -- they call the same `verify`, which `verifying` keeps
  // from running twice for the one check already in flight.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- auto-submit: a complete code starts its check, whichever way it arrived
    if (code.length === CODE_LENGTH) void verify(code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void verify(code)
  }

  return (
    <AuthShell
      badge={<AuthGlyph name="app" />}
      title="Enter your code"
      lead={`Open your authenticator app and type the 6-digit code for ${APP_NAME}.`}
      footNote
    >
      {/* On a phone the form is a flex column and ThumbRoom takes the room, so
          Verify sits at the thumb, as Sign in does (Login). */}
      <form onSubmit={submit} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 max-[30rem]:flex max-[30rem]:grow max-[30rem]:flex-col" data-mfa-step="code">
        <CodeCells
          code={code}
          setCode={(v) => { setCode(v); if (error) setError('') }}
          disabled={busy}
          error={error}
          inputRef={codeRef}
        />
        <ThumbRoom />
        <Button type="submit" variant="primary" className="btn-block" loading={busy} disabled={code.length < CODE_LENGTH}>
          Verify
        </Button>
      </form>
      <AuthHelp>
        Lost your phone? A Master at your clinic can reset{' '}
        <span className="whitespace-nowrap">two-step sign-in</span> for you.
      </AuthHelp>
      <SwitchUser onClick={() => void onGiveUp()} />
    </AuthShell>
  )
}
