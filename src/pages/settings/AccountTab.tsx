import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { actsBelowGranted, levelLabel } from '../../auth/authAccess'
import { emailFromAccessToken } from '../../auth/emailFreeStorage'
import MfaEnrollForm from '../../auth/MfaEnrollForm'
import { authErrorCode, authErrorText, passwordErrorText, PASSWORD_FALLBACK } from '../../auth/authErrors'
import { api, ApiError } from '../../lib/api'
import { OTHER_DEVICES_MAY_STAY, noticeWorthy } from '../../auth/passwordChangeMessage'
import { MIN_PASSWORD_LENGTH } from '../../lib/password'
import { useSettings } from '../../lib/SettingsProvider'
import { IDLE_TIMEOUT_CHOICES, IDLE_TIMEOUT_LABELS } from '../../lib/themes'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Icon from '../../ui/Icon'
import Skeleton from '../../ui/Skeleton'
import ConfirmButton from '../../components/ConfirmButton'
import { useToast } from '../../ui/Toast'

/** The spec's `.error-line`: the declined ink, its glyph, one sentence. */
function ErrorLine({ children }: { children: string }) {
  return (
    <p role="alert" className="error-line">
      <Icon name="alert-triangle" className="mt-px" />
      <span>{children}</span>
    </p>
  )
}

/** One wording for a password mismatch, shared with SetPassword. */
const MISMATCH = "Passwords don't match."

/** A failed profile save, in one plain line. Supabase-free, so the only
 *  server text worth showing is a patient-information refusal, which is
 *  already a finished sentence written for the person typing. */
const PROFILE_SAVE_FALLBACK = "Couldn't save your profile. Try again."

/** The form rhythm: one box per question, 16 apart, on one shrinkable track,
 *  so a wide child (the security check) never widens the form past its card.
 *  The action row sits one more 8 below the last
 *  field (ACTIONS), 24 in all. */
const FORM = 'grid max-w-sm grid-cols-[minmax(0,1fr)] gap-[var(--ds-space-2)]'
const ACTIONS = 'mt-[var(--ds-space-1)] flex flex-wrap items-center gap-3'

function ProfileCard() {
  const { profile, refreshProfile } = useAuth()
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '')
  const [email, setEmail] = useState(profile?.email ?? '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState('')

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- syncs local editable fields when the external profile (loaded/refreshed elsewhere) changes
    setDisplayName(profile?.display_name ?? '')
    setEmail(profile?.email ?? '')
  }, [profile?.id, profile?.display_name, profile?.email])

  const save = async () => {
    setStatus('saving')
    setError('')
    try {
      await api.updateMe({ display_name: displayName.trim(), email: email.trim() })
      await refreshProfile()
      setStatus('saved')
      setTimeout(() => setStatus('idle'), 1500)
    } catch (e) {
      setStatus('error')
      // Never e.message raw: a dropped connection reads "Failed to fetch" and
      // an unmapped server code is written for developers.
      setError(e instanceof ApiError && e.refusal ? e.message : PROFILE_SAVE_FALLBACK)
    }
  }

  if (!profile) {
    return (
      <Panel title="Profile" icon="user">
        <Skeleton rows={4} />
      </Panel>
    )
  }

  return (
    <Panel title="Profile" icon="user">
      <dl className="grid grid-cols-1 sm:grid-cols-[8.75rem_minmax(0,1fr)] items-baseline gap-y-2 gap-x-3 text-[length:var(--fs-14)] mb-4">
        <dt className="lbl">Username</dt>
        <dd className="text-[var(--ds-color-ink)]">{profile.username}</dd>
        <dt className="lbl">Access level</dt>
        {/* The granted level, and what a team's
            ceiling holds it to when the two differ. */}
        <dd className="text-[var(--ds-color-ink)]">
          {levelLabel(profile)}
          {actsBelowGranted(profile) && (
            <>
              {' '}
              <Link to="/settings?tab=teams" className="focus-inset underline underline-offset-[var(--underline-offset)] text-[var(--ds-color-accent)]">
                See My teams
              </Link>
            </>
          )}
        </dd>
      </dl>

      {/*
        These two labels were bare <label> elements with no htmlFor,
        sitting as grid siblings rather than parents -- so neither field had an
        accessible name at all. Field wires the id and aria-describedby.
      */}
      <form
        className={FORM}
        onSubmit={(e) => { e.preventDefault(); void save() }}
      >
        <Field label="Display name">
          {(f) => (
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional"
              {...f}
            />
          )}
        </Field>

        <Field label="Email" hint="For contact only.">
          {(f) => (
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional"
              {...f}
            />
          )}
        </Field>

        <div className={ACTIONS}>
          <Button type="submit" variant="primary" loading={status === 'saving'}>Save</Button>
          {/* The confirmation used to vanish after 1.5s with no live region, so
              a screen-reader user got no confirmation at all. A dot, a word
              and a colour, never the colour alone. */}
          <span role="status" aria-live="polite">
            {status === 'saved' && <span className="status ok">Saved</span>}
          </span>
        </div>
        {status === 'error' && <ErrorLine>{error}</ErrorLine>}
      </form>
    </Panel>
  )
}

/**
 * Self-service password change.
 *
 * Without it the only ways to change a password are the invite/recovery gate and
 * a Master issuing a reset from Master Settings -- and self-service email reset
 * is switched off. So every password change would go through a Master, including
 * for people who know their current password and simply want a different one.
 *
 * Two decisions worth keeping:
 *
 * 1. **The current password is required**, even though Supabase's `updateUser`
 *    does not ask for it. These accounts are used on shared clinic
 *    workstations; without re-authentication, a session left open is enough for
 *    a passer-by to lock its owner out of their own account. The re-auth is a
 *    real sign-in against the same identity, so a wrong current password fails
 *    here rather than half-way through.
 * 2. **`must_change_password` is cleared in the same call**, exactly as the
 *    invite gate does. Leaving it set would bounce a user who had just chosen a
 *    password straight back to the "choose a password" screen.
 */
function PasswordCard() {
  const { session } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  // The API could not be told (network error, 5xx, 401): other devices may stay signed in.
  const [notTold, setNotTold] = useState(false)

  const mismatch = Boolean(confirm) && next !== confirm
  // The auth identity, not the contact email: accounts provisioned by username
  // have a synthetic address, and legacy invite accounts have a real one.
  // Deriving it from the username would be wrong for exactly the legacy set.
  // The stored session holds no email (auth/emailFreeStorage.ts, ZAP 120001),
  // so after a reload it comes from the access token's own `email` claim.
  const authEmail = session?.user?.email || emailFromAccessToken(session?.access_token)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next !== confirm) {
      setStatus('error')
      setError(MISMATCH)
      return
    }
    if (!authEmail) {
      setStatus('error')
      setError("Couldn't identify this account. Sign out and back in, then try again.")
      return
    }

    setStatus('saving')
    setError('')

    // Verified twice, on purpose, because the two checks fail in different
    // places and only one of them is guaranteed to be switched on.
    //
    // This sign-in is the check that always runs: it proves the person at the
    // keyboard knows the password, whatever the project is configured to do.
    // It also produces a fresh session, which satisfies the "Secure password
    // change" rule that the session be recent.
    //
    // No captcha widget here. This page is signed in,
    // and Cloudflare's script is loaded only on the signed-out pages that need
    // it (sign-in and forgot password). With a captcha
    // switched on in Supabase this sign-in would be refused, so turning the
    // captcha on first needs a server-side current-password check for this
    // form (recorded in the audit-fix PR).
    let reauthError: unknown = null
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: current,
      })
      reauthError = error
    } catch (thrown) {
      // A throw the client didn't wrap (a dropped connection) must still end
      // the spinner with words, as Login does.
      reauthError = thrown ?? new Error('re-auth failed')
    }
    if (reauthError) {
      setStatus('error')
      // By code, never Supabase's message: a wrong password says so; a rate
      // limit or anything else gets its own plain line.
      setError(
        authErrorCode(reauthError) === 'invalid_credentials'
          ? "That current password isn't right."
          : authErrorText(reauthError, PASSWORD_FALLBACK),
      )
      return
    }

    let updateError: unknown = null
    try {
      const { error } = await supabase.auth.updateUser({
        password: next,
        // Honoured only when the project has "Require current password when
        // updating" enabled, and ignored otherwise -- so passing it costs
        // nothing today and means this form keeps working, unchanged, if that
        // setting is ever turned on. Without it, enabling that setting would
        // break password changes for everyone with no warning.
        current_password: current,
        data: { must_change_password: false },
      })
      updateError = error
    } catch {
      // Same as the re-auth above: a dropped connection ends the spinner
      // with the plain password line, never a stuck "saving".
      setStatus('error')
      setError(PASSWORD_FALLBACK)
      return
    }
    if (updateError) {
      setStatus('error')
      setError(passwordErrorText(updateError))
      return
    }

    // Tell the API so it ends the person's other sessions and keeps this one (the re-auth above made this
    // the fresh session). The password did change, so a failure never hides "Password changed": the plain
    // notice is the alert's second sentence, in its success style, and no toast is posted on this page
    // (a standing toast here would queue behind the bell's notices and say "Your password changed" a
    // second time beside the alert).
    let told = true
    try {
      await api.passwordChanged()
    } catch (thrown) {
      if (noticeWorthy(thrown)) told = false
    }

    setCurrent(''); setNext(''); setConfirm('')
    setNotTold(!told)
    setStatus('done')
  }

  return (
    <Panel title="Password" icon="shield" meta="Used to sign in">
      {status === 'done' && (
        <Alert intent="positive" className="mb-3" title="Password changed" onDismiss={() => setStatus('idle')}>
          You'll use the new one next time you sign in. {notTold ? OTHER_DEVICES_MAY_STAY : 'This device stays signed in.'}
        </Alert>
      )}

      <form onSubmit={submit} className={FORM}>
        <Field label="Current password">
          {(f) => (
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              {...f}
            />
          )}
        </Field>

        <Field label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          {(f) => (
            <Input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              {...f}
            />
          )}
        </Field>

        <Field label="Confirm new password" error={mismatch ? MISMATCH : undefined}>
          {(f) => (
            <Input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              invalid={mismatch}
              aria-invalid={mismatch || undefined}
              {...f}
            />
          )}
        </Field>

        <div className={ACTIONS}>
          <Button
            type="submit"
            variant="primary"
            loading={status === 'saving'}
            disabled={!current || !next || mismatch}
          >
            Change password
          </Button>
        </div>

        {status === 'error' && <ErrorLine>{error}</ErrorLine>}
      </form>
    </Panel>
  )
}

/**
 * Automatic sign-out after a period of no interaction.
 *
 * Lives beside the password rather than under Appearance because it is a
 * security control, not a preference about how the app looks -- and because the
 * caveat below belongs next to it.
 */
function SessionCard() {
  const { idleTimeoutMinutes, update } = useSettings()

  return (
    <Panel title="Automatic sign-out" icon="clock">
      <p className="text-[length:var(--fs-14)] mb-3 text-[var(--ds-color-muted)]">
        Signs you out after a stretch with no clicks or typing, with a minute's warning first.
        The longest wait is 1 hour. However busy you are, a sign-in also ends after 12 hours.
      </p>

      <div className="max-w-sm">
        <Field
          label="Sign out when idle"
          hint="Only on this computer."
        >
          {(f) => (
            <Select
              value={idleTimeoutMinutes}
              onChange={(e) => update({ idleTimeoutMinutes: Number(e.target.value) })}
              {...f}
            >
              {IDLE_TIMEOUT_CHOICES.map((m) => (
                <option key={m} value={m}>{IDLE_TIMEOUT_LABELS[m]}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Panel>
  )
}

/**
 * Sign this account out on every device, this one included.
 *
 * For "I left myself signed in on the front desk computer" without waiting for
 * a Master. The API ends every session first; only once it has does this
 * browser sign out. If the API refuses, nothing is signed out here either, and
 * the card says so, so nobody walks away believing a sign-out that did not
 * happen.
 */
function SignOutEverywhereCard() {
  const { signOut } = useAuth()
  const [error, setError] = useState('')

  const signOutEverywhere = async () => {
    setError('')
    try {
      await api.signOutEverywhere()
    } catch {
      setError('We could not sign you out everywhere. Your devices are still signed in. Please try again in a minute.')
      return
    }
    await signOut()
  }

  return (
    <Panel title="Sign out everywhere" icon="log-out">
      <p className="text-[length:var(--fs-14)] mb-3 text-[var(--ds-color-muted)]">
        Signs out every computer and phone signed in to your account, this one included. Use it if you left
        yourself signed in somewhere, or think someone else may be using your sign-in.
      </p>
      <ConfirmButton
        label="Sign out everywhere"
        confirmLabel="Sign out on every device, this one included"
        yesLabel="Yes, sign out everywhere"
        keepLabel="Stay signed in"
        variant="secondary"
        icon="log-out"
        onConfirm={signOutEverywhere}
      />
      {error && <div className="mt-3"><ErrorLine>{error}</ErrorLine></div>}
    </Panel>
  )
}

/**
 * Status, plus the only route to enrolling before enforcement is switched on.
 *
 * That second part is not a nicety, it is what makes the rollout possible. The
 * sign-in gate only appears once the server reports `mfa_required`, so without
 * a voluntary path here the rollout -- deploy with enforcement off, let everyone
 * enroll, then switch it on -- has no middle step. Enforcement would have to be
 * turned on to make enrollment reachable, which is exactly the ordering that
 * locks out an organization that has not enrolled yet.
 *
 * There is deliberately no "turn this off" control. Where enforcement is on it
 * is not the individual's decision to make, and where it is off, removing a
 * factor someone chose to add is a support action with an audit record
 * (Master Settings → Users → Reset 2FA), not a toggle.
 */
function TwoFactorCard() {
  const { aal, profile, refreshAal } = useAuth()
  const [enrolling, setEnrolling] = useState(false)
  const { toast } = useToast()

  const enrolled = aal?.current === 'aal2' || aal?.next === 'aal2'
  const required = profile?.mfa_required ?? false

  const finish = async () => {
    await refreshAal()
    setEnrolling(false)
    toast({
      intent: 'positive',
      title: 'Two-step sign-in is on',
      body: "You'll type a code from your authenticator app each time you sign in.",
    })
  }

  return (
    <Panel
      title="Two-step sign-in"
      icon="shield"
      meta={enrolled ? 'On' : required ? 'Required' : 'Off'}
    >
      {enrolling ? (
        <MfaEnrollForm
          onEnrolled={finish}
          onCancel={() => setEnrolling(false)}
          intro="This takes about a minute. After this, you'll type a code from your phone each time you sign in."
        />
      ) : (
        <>
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            {enrolled
              ? 'You type a code from your authenticator app each time you sign in.'
              : required
                ? "Your clinic asks for it. You'll set it up the next time you sign in."
                : 'You sign in with a password only. Turning this on means a stolen password is not enough on its own.'}
          </p>
          {enrolled ? (
            <p className="mt-2 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
              Lost your phone? A Master at your clinic can reset two-step sign-in for you.
            </p>
          ) : (
            <Button className="mt-3.5" icon="shield" onClick={() => setEnrolling(true)}>
              Set up two-step sign-in
            </Button>
          )}
        </>
      )}
    </Panel>
  )
}

/* Two columns where the page has the room (a container query, in rem, so the
   Appearance zoom moves the break with the text). Who you are and how you
   sign in on the left; what protects the account on the right, so the
   security controls sit on the first screen. The reading order is the same
   as the one-column order. */
export default function AccountTab() {
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 @min-[64rem]:grid-cols-[repeat(2,minmax(0,1fr))]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <ProfileCard />
          <PasswordCard />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <TwoFactorCard />
          <SessionCard />
          <SignOutEverywhereCard />
        </div>
      </div>
    </div>
  )
}
