/**
 * The Account tab's sign-in card for an OpenID Connect build (replaces src/pages/settings/SignInCards.tsx at build
 * time): the password and the second step belong to the clinic's own identity system, so there is nothing to change
 * here, only where to change it.
 */
import Panel from '../../ui/Panel'

export function PasswordCard() {
  return (
    <Panel title="How you sign in" icon="shield" meta="Your organization's account">
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        You sign in with your organization's account. Your password and two-step sign-in are set there, by you or your
        organization's IT team, not in this app.
      </p>
    </Panel>
  )
}

export function TwoFactorCard() {
  return null
}
