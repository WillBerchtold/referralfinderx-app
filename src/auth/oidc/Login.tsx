/**
 * The sign-in page of an OpenID Connect build (replaces src/auth/Login.tsx at build time): one button that sends
 * the person to the clinic's own identity system, in the same card as the Supabase build's page. A setup link
 * (`/sign-in/link#code=…`) opens it with its own heading; the link's code rides in this tab's stored sign-in state
 * and is used once the person is back.
 */
import { useEffect, useState } from 'react'
import AuthShell from '../AuthShell'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import Icon from '../../ui/Icon'
import { useAuth } from '../authAccess'
import { forgetSignedOutReason, peekSignedOutReason } from '../signedOutReason'
import { hasLinkCode, LINK_PATH, takeLinkCode } from '../authFragment'
import { oidcSettings } from './config'
import { startSignIn } from './signIn'

const START_FAILED = "The sign-in page couldn't be reached. Check the connection and try again."

export default function Login() {
  const { setupLinkError } = useAuth()
  const [signedOut] = useState(peekSignedOutReason)
  // A setup link opened this page: its code was taken off the address bar before React (authFragment.ts).
  const [linking] = useState(() => window.location.pathname === LINK_PATH && hasLinkCode())
  // The link's page without its code (the page was reloaded): the code was never stored, so the link is opened again.
  const [linkLost] = useState(() => window.location.pathname === LINK_PATH && !hasLinkCode())
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle')
  useEffect(() => {
    if (signedOut) forgetSignedOutReason()
  }, [signedOut])

  const label = oidcSettings().buttonLabel
  const go = async () => {
    setStatus('sending')
    try {
      const here = window.location.pathname === LINK_PATH ? '/' : window.location.pathname + window.location.search
      await startSignIn(linking ? takeLinkCode() : null, here)
    } catch {
      setStatus('error')
    }
  }

  return (
    <AuthShell
      title={linking ? 'Set up your account' : 'Sign in'}
      lead={
        linking
          ? "Sign in with your organization's account to finish. Use the same address your clinic added you with."
          : linkLost
            ? 'To set up your account, open your setup link again. If your account is already set up, sign in here.'
            : "Use your organization's account."
      }
      footNote
    >
      {signedOut && (
        <Alert intent="caution" className="mt-6">
          {signedOut}
        </Alert>
      )}
      {setupLinkError && (
        <p role="alert" className="error-line mt-6">
          <Icon name="alert-triangle" size="md" className="mt-px" />
          <span>{setupLinkError}</span>
        </p>
      )}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 max-[30rem]:mt-auto">
        <Button variant="primary" className="btn-block" loading={status === 'sending'} onClick={() => void go()}>
          {label}
        </Button>
        {status === 'error' && (
          <p role="alert" className="error-line">
            <Icon name="alert-triangle" size="md" className="mt-px" />
            <span>{START_FAILED}</span>
          </p>
        )}
      </div>
    </AuthShell>
  )
}
