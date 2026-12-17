/**
 * The Account tab's sign-in card for an OpenID Connect build (replaces src/pages/settings/SignInCards.tsx at build
 * time): the password and the second step belong to the clinic's own identity system, so there is nothing to change
 * here, only where to change it, and "Sign in again" for a change that needs a recent sign-in (an email address).
 */
import { useState } from 'react'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import { signInAgain } from './signIn'

export function PasswordCard() {
  const [sending, setSending] = useState(false)
  const again = async () => {
    setSending(true)
    try {
      await signInAgain(window.location.pathname + window.location.search)
    } catch {
      setSending(false)
    }
  }
  return (
    <Panel title="How you sign in" icon="shield" meta="Your organization's account">
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        You sign in with your organization's account. Your password and two-step sign-in are set there, by you or your
        organization's IT team, not in this app.
      </p>
      <p className="mt-3 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        Changing your email address needs a sign-in in the last 10 minutes. Sign in again first; you come back here.
      </p>
      <div className="mt-3">
        <Button size="sm" variant="secondary" loading={sending} onClick={() => void again()}>
          Sign in again
        </Button>
      </div>
    </Panel>
  )
}

export function TwoFactorCard() {
  return null
}
