import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type { CurrentUser } from '../../lib/types'

/**
 * ZAP rule 120001: the stored session does not hold the email
 * (auth/emailFreeStorage.ts), so after a reload `session.user.email` is gone. The password card's
 * re-check takes the sign-in identity from the access token's `email` claim instead. Fictional only.
 */

const { signInWithPassword, updateUser, updateMe } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(), updateUser: vi.fn(), updateMe: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithPassword, updateUser } } }))
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  }
  return { api: { updateMe }, ApiError }
})
vi.mock('../../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 60, update: () => {} }) }))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
vi.mock('../../auth/MfaEnrollForm', () => ({ default: () => null }))

const b64url = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const token = (claims: Record<string, unknown>) => `${b64url({ alg: 'ES256', typ: 'JWT' })}.${b64url(claims)}.sig`

const profile: CurrentUser = {
  id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
}

async function renderWith(session: Session) {
  const { default: AccountTab } = await import('./AccountTab')
  const value: AuthState = {
    session, profile, loading: false, unprovisioned: false, passwordRecovery: false,
    clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal1', next: 'aal1' },
    refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
  }
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter><AccountTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

function submitPassword() {
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password-1' } })
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password-12' } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-password-12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Password card: the sign-in identity after a reload (no email in the stored session)', () => {
  it('re-checks the password with the email claim from the access token', async () => {
    signInWithPassword.mockRejectedValue(new TypeError('Failed to fetch'))
    await renderWith({ access_token: token({ sub: 'u-ben', email: 'ben@example.com' }), user: { id: 'u-ben' } } as Session)
    submitPassword()
    await screen.findByRole('alert')
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'ben@example.com', password: 'old-password-1' })
    expect(screen.queryByText(/Couldn't identify this account/)).toBeNull()
  })

  it('still prefers the in-memory user email when the page has it (straight after sign-in)', async () => {
    signInWithPassword.mockRejectedValue(new TypeError('Failed to fetch'))
    await renderWith({ access_token: token({ sub: 'u-ben', email: 'ben@example.com' }), user: { id: 'u-ben', email: 'ben@example.com' } } as Session)
    submitPassword()
    await screen.findByRole('alert')
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'ben@example.com', password: 'old-password-1' })
  })

  it('with neither, says so as today and makes no sign-in call', async () => {
    await renderWith({ access_token: token({ sub: 'u-ben' }), user: { id: 'u-ben' } } as Session)
    submitPassword()
    expect(await screen.findByText("Couldn't identify this account. Sign out and back in, then try again.")).toBeInTheDocument()
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
})
