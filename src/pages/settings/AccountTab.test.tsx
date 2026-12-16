import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type { CurrentUser, Role } from '../../lib/types'

/**
 * The labels that name a person's own level (AccountTab's among them) show "Advanced · acts as Basic"
 * when the granted and acting roles differ.
 */

const { signInWithPassword, updateUser, updateMe } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(), updateUser: vi.fn(), updateMe: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithPassword, updateUser } } }))
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) { super(message); this.status = status }
  }
  return { api: { updateMe }, ApiError }
})
vi.mock('../../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 60, update: () => {} }) }))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
vi.mock('../../auth/MfaEnrollForm', () => ({ default: () => null }))

const base: AuthState = {
  session: { user: { email: 'ben@example.com' } } as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal1', next: 'aal1' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

async function renderTab(role: Role, acting?: Role) {
  const { default: AccountTab } = await import('./AccountTab')
  const profile: CurrentUser = {
    id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role,
    tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
    ...(acting ? { acting_role: acting, teams: [{ id: 't-sa', name: 'Site A front desk', ceiling: 'staff' as const, team_role: 'staff' as const, is_lead: false, has_queue: true }] } : {}),
  }
  return render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter><AccountTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Account > Profile, access level', () => {
  it('reads "Advanced · acts as Basic" when the two differ, with a way to My teams', async () => {
    await renderTab('steward', 'staff')
    expect(screen.getByText('Advanced · acts as Basic')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See My teams' })).toHaveAttribute('href', '/settings?tab=teams')
  })

  it('reads the level alone when they agree', async () => {
    await renderTab('steward', 'steward')
    expect(screen.getByText('Advanced')).toBeInTheDocument()
    expect(screen.queryByText(/acts as/)).not.toBeInTheDocument()
  })
})

describe('Account tab copy', () => {
  it('the email field says "For contact only." and nothing about sign-in or future use', async () => {
    await renderTab('staff')
    expect(screen.getByText('For contact only.')).toBeInTheDocument()
    expect(screen.queryByText(/Not used to sign in/)).toBeNull()
    expect(screen.queryByPlaceholderText(/future use/)).toBeNull()
  })

  it('drops the current-password explanation', async () => {
    await renderTab('staff')
    expect(screen.getByLabelText('Current password')).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByText(/unattended session/)).toBeNull()
  })

  it('the idle sign-out hint reads "Only on this computer."', async () => {
    await renderTab('staff')
    expect(screen.getByText('Only on this computer.')).toBeInTheDocument()
    expect(screen.queryByText(/A screen lock rather than a policy/)).toBeNull()
  })

  it('names the second step "Two-step sign-in", never "two-factor"', async () => {
    await renderTab('staff')
    expect(screen.getByRole('heading', { name: 'Two-step sign-in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set up two-step sign-in' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/two-factor/i)
  })
})

describe('Account tab layout', () => {
  it('the Profile list sits label and value on one baseline, in a rem column', async () => {
    const { container } = await renderTab('staff')
    const dl = container.querySelector('dl')!
    expect(dl).toHaveClass('items-baseline', 'sm:grid-cols-[8.75rem_minmax(0,1fr)]')
    expect(dl.className).not.toMatch(/\d+px/)
  })

  it('says "Only on this computer." once: no "Saved to this browser" meta', async () => {
    await renderTab('staff')
    expect(screen.queryByText('Saved to this browser')).toBeNull()
    expect(screen.getAllByText('Only on this computer.')).toHaveLength(1)
  })

  it('a failed profile save reads one plain line, never the raw error', async () => {
    updateMe.mockRejectedValue(new TypeError('Failed to fetch'))
    await renderTab('staff')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your profile. Try again.")
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()
  })

  it('a patient-information refusal keeps its own sentence', async () => {
    const { ApiError } = await import('../../lib/api')
    const err = new ApiError(422, 'Not saved. This looks like patient information.')
    err.refusal = { field: 'display_name', rules: ['name'] }
    updateMe.mockRejectedValue(err)
    await renderTab('staff')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. This looks like patient information.')
  })

  it("words a mismatch as SetPassword does, with its full stop", async () => {
    await renderTab('staff')
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'abcdefghijkl' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'abcdefghijkx' } })
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument()
    expect(screen.queryByText("The new passwords don't match.")).toBeNull()
  })

  it('a re-auth that throws ends the spinner with the plain password line', async () => {
    signInWithPassword.mockRejectedValue(new TypeError('Failed to fetch'))
    const { PASSWORD_FALLBACK } = await import('../../auth/authErrors')
    await renderTab('staff')
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password-1' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password-12' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-password-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(PASSWORD_FALLBACK)
    expect(screen.getByRole('button', { name: 'Change password' })).not.toHaveAttribute('aria-busy', 'true')
    expect(updateUser).not.toHaveBeenCalled()
    // No captcha configured in tests: the re-auth is the plain request.
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'ben@example.com', password: 'old-password-1' })
  })

  it('a password save that throws after the re-auth ends the spinner with the plain password line', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    updateUser.mockRejectedValue(new TypeError('Failed to fetch'))
    const { PASSWORD_FALLBACK } = await import('../../auth/authErrors')
    await renderTab('staff')
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password-1' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password-12' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-password-12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(PASSWORD_FALLBACK)
    expect(screen.getByRole('button', { name: 'Change password' })).not.toHaveAttribute('aria-busy', 'true')
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Password changed')).toBeNull()
  })
})
