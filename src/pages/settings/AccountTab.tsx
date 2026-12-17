import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { actsBelowGranted, levelLabel } from '../../auth/authAccess'
import { api, ApiError } from '../../lib/api'
import { useSettings } from '../../lib/SettingsProvider'
import { IDLE_TIMEOUT_CHOICES, IDLE_TIMEOUT_LABELS } from '../../lib/themes'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Skeleton from '../../ui/Skeleton'
import ConfirmButton from '../../components/ConfirmButton'
import { ACTIONS, ErrorLine, FORM, PROFILE_SAVE_FALLBACK } from './accountForm'
import { PasswordCard, TwoFactorCard } from './SignInCards'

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
