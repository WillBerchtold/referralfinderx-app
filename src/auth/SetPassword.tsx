import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthProvider'
import AuthShell from './AuthShell'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Field from '../ui/Field'
import Icon from '../ui/Icon'
import { MIN_PASSWORD_LENGTH as MIN_LENGTH } from '../lib/password'
import { passwordErrorText } from './authErrors'
import { api } from '../lib/api'
import { PASSWORD_CHANGED_NOT_TOLD, noticeWorthy, postPasswordNotice } from './passwordChangeMessage'
import { RevealButton, REVEAL_ROOM } from './authFields'

const MISMATCH = "Passwords don't match."

/** Landing page for invite links, password-recovery links, and first logins on
 * an administrator-provisioned temporary password -- in every case a session already
 * exists but the user must set their own password before entering the app
 * (AuthProvider.passwordRecovery gates this in App.tsx). The same card as
 * Login (AuthShell). */
export default function SetPassword() {
  const { clearPasswordRecovery, session, setupLinkError } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle')
  const [error, setError] = useState('')
  const [show, setShow] = useState(false)

  // A refused setup link leaves no session, so the form below could only fail
  // ("Auth session missing"). Say what happened and what to do instead.
  if (!session && setupLinkError) {
    return (
      <AuthShell title="This link didn't work">
        <p role="alert" className="error-line mt-6">
          <Icon name="alert-triangle" size="md" className="mt-px" />
          <span>{setupLinkError}</span>
        </p>
      </AuthShell>
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (password !== confirm) {
      setStatus('error')
      setError(MISMATCH)
      return
    }
    setStatus('saving')
    setError('')
    // Clear must_change_password in the same call so a temporary-password
    // login doesn't keep landing back here after this is set.
    let failure: unknown = null
    try {
      const { error } = await supabase.auth.updateUser({ password, data: { must_change_password: false } })
      failure = error
    } catch (thrown) {
      failure = thrown ?? new Error('update failed')
    }
    if (failure) {
      // By error.code, never error.message (authErrors.ts).
      setStatus('error')
      setError(passwordErrorText(failure))
    } else {
      // Tell the API so it ends the person's other sessions and keeps this one. The password did change, so a
      // failure here never blocks them and is no error: the standing toast says it plainly on the next screen,
      // and the card shows no red line.
      try {
        await api.passwordChanged()
      } catch (thrown) {
        if (noticeWorthy(thrown)) postPasswordNotice(PASSWORD_CHANGED_NOT_TOLD)
      }
      clearPasswordRecovery()
    }
  }

  const mismatch = status === 'error' && error === MISMATCH

  return (
    <AuthShell title="Set your password" lead="Choose a password to finish setting up your account." footNote>
      <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
        <Field label="New password" hint={`At least ${MIN_LENGTH} characters.`}>
          {(f) => (
            // Login's Show/Hide (authFields `RevealButton`). One toggle shows
            // both fields, so the person can check the two match by eye.
            <span className="contents">
              <Input
                type={show ? 'text' : 'password'}
                required
                autoFocus
                minLength={MIN_LENGTH}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={REVEAL_ROOM}
                {...f}
              />
              <RevealButton shown={show} onToggle={() => setShow((v) => !v)} what="passwords" />
            </span>
          )}
        </Field>
        <Field label="Confirm password" error={mismatch ? MISMATCH : undefined}>
          {(f) => (
            <Input
              type={show ? 'text' : 'password'}
              required
              minLength={MIN_LENGTH}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              invalid={mismatch}
              {...f}
            />
          )}
        </Field>
        {status === 'error' && !mismatch && (
          <p role="alert" className="error-line">
            <Icon name="alert-triangle" size="md" className="mt-px" />
            <span>{error}</span>
          </p>
        )}
        <Button type="submit" variant="primary" loading={status === 'saving'} className="btn-block mt-2">
          Set password
        </Button>
      </form>
    </AuthShell>
  )
}
