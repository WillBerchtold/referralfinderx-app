/**
 * The Settings password card tells the API after the
 * sign-in service accepted the new password (the same call SetPassword makes), and a failure of that call
 * never hides "Password changed". The plain notice is posted only on a network error, a 5xx or a 401; a 403
 * (not open yet, or not proven) says nothing. Fictional values only.
 */
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { OTHER_DEVICES_MAY_STAY, takePasswordNotice } from '../../auth/passwordChangeMessage'

const { signInWithPassword, updateUser, passwordChanged, toast } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(), updateUser: vi.fn(), passwordChanged: vi.fn(), toast: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithPassword, updateUser } } }))
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  }
  return { api: { passwordChanged, updateMe: vi.fn() }, ApiError }
})
vi.mock('../../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 60, update: () => {} }) }))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../../auth/MfaEnrollForm', () => ({ default: () => null }))

const base: AuthState = {
  session: { user: { email: 'ben@example.com' } } as Session, profile: null, loading: false, unprovisioned: false,
  passwordRecovery: false, clearPasswordRecovery: () => {}, setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' }, refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}
const OLD = 'old long enough pass'
const NEW = 'new long enough pass'

async function change() {
  const { default: AccountTab } = await import('./AccountTab')
  render(
    <AuthContext.Provider value={base}>
      <MemoryRouter><AccountTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
  const [current, next, confirm] = [
    screen.getByLabelText('Current password'), screen.getByLabelText('New password'), screen.getByLabelText('Confirm new password'),
  ]
  fireEvent.change(current, { target: { value: OLD } })
  fireEvent.change(next, { target: { value: NEW } })
  fireEvent.change(confirm, { target: { value: NEW } })
  fireEvent.click(screen.getByRole('button', { name: /change password/i }))
}

beforeEach(() => {
  takePasswordNotice()
  signInWithPassword.mockResolvedValue({ error: null })
  updateUser.mockResolvedValue({ error: null })
  passwordChanged.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Settings password change tells the API', () => {
  it('calls the API once, after the sign-in service accepted the change, and shows "Password changed" with no notice', async () => {
    await change()
    expect(await screen.findByText('Password changed')).toBeInTheDocument()
    expect(passwordChanged).toHaveBeenCalledTimes(1)
    expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(passwordChanged.mock.invocationCallOrder[0])
    expect(takePasswordNotice()).toBeNull()
  })

  it('does not call the API when the sign-in service refused the new password', async () => {
    updateUser.mockResolvedValue({ error: Object.assign(new Error('raw'), { code: 'weak_password' }) })
    await change()
    await screen.findByRole('alert')
    expect(passwordChanged).not.toHaveBeenCalled()
  })

  it('does not call the API when the current password was wrong', async () => {
    signInWithPassword.mockResolvedValue({ error: Object.assign(new Error('raw'), { code: 'invalid_credentials' }) })
    await change()
    await screen.findByText("That current password isn't right.")
    expect(passwordChanged).not.toHaveBeenCalled()
  })
})

describe('a failed call keeps "Password changed" and says the rest inside it', () => {
  // On this page the notice is the second sentence of the "Password changed" alert, in its success style (the
  // password did change), and no toast is posted: a standing toast here would queue behind the bell's notices and
  // repeat "Your password changed" beside the alert.
  const SENT = "You'll use the new one next time you sign in."
  it.each([
    ['a network error', () => new TypeError('Failed to fetch'), true],
    ['a 500', () => Object.assign(new Error('x'), { status: 500 }), true],
    ['a 503', () => Object.assign(new Error('x'), { status: 503 }), true],
    ['a 401', () => Object.assign(new Error('x'), { status: 401 }), true],
    ['a 403', () => Object.assign(new Error('x'), { status: 403 }), false],
  ])('%s', async (_name, make, told) => {
    passwordChanged.mockRejectedValue(make())
    await change()
    const alert = (await screen.findByText('Password changed')).closest('.notice') as HTMLElement
    expect(alert.getAttribute('data-intent')).toBe('positive')
    expect(alert.getAttribute('role')).toBe('status')
    expect(alert).toHaveTextContent(told
      ? `Password changed ${SENT} ${OTHER_DEVICES_MAY_STAY}`
      : `Password changed ${SENT} This device stays signed in.`)
    expect(alert.textContent).not.toMatch(/Your password changed/)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(takePasswordNotice()).toBeNull()
    expect(toast).not.toHaveBeenCalled()
  })

  it('a told API keeps the plain alert, no notice', async () => {
    await change()
    const alert = (await screen.findByText('Password changed')).closest('.notice') as HTMLElement
    expect(alert).toHaveTextContent(`Password changed ${SENT} This device stays signed in.`)
    expect(toast).not.toHaveBeenCalled()
  })
})
