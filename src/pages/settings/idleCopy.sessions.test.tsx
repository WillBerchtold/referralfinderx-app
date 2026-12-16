import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type { CurrentUser } from '../../lib/types'
import { IDLE_TIMEOUT_CHOICES, IDLE_TIMEOUT_LABELS } from '../../lib/themes'
import bodies from '../../lib/docsBundle/bodies.json'

// Copy check: every piece of help that talks about the idle setting names the choices the app offers
// (15 minutes, 30 minutes, 1 hour) and none it does not ("never", 2 hours).

vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithPassword: vi.fn(), updateUser: vi.fn() } } }))
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  }
  return { api: { updateMe: vi.fn() }, ApiError }
})
vi.mock('../../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 60, update: () => {} }) }))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
vi.mock('../../auth/MfaEnrollForm', () => ({ default: () => null }))

const auth: AuthState = {
  session: { user: { email: 'ben@example.com' } } as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal1', next: 'aal1' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}
const profile: CurrentUser = {
  id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
}

const GONE = /\bnever\b|\b2 hours|leaving on/i // word bounds: "12 hours" is the new limit, not "2 hours"
const LABELS = IDLE_TIMEOUT_CHOICES.map((m) => IDLE_TIMEOUT_LABELS[m])

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('help that mentions the idle setting', () => {
  it('Settings > Account offers exactly the new choices and says nothing about turning it off', async () => {
    const { default: AccountTab } = await import('./AccountTab')
    render(
      <AuthContext.Provider value={{ ...auth, profile }}>
        <MemoryRouter><AccountTab /></MemoryRouter>
      </AuthContext.Provider>,
    )
    const select = screen.getByLabelText('Sign out when idle')
    // The app's own dropdown: its list opens, in a portal, on a click.
    fireEvent.click(select)
    const options = within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['After 15 minutes idle', 'After 30 minutes idle', 'After 1 hour idle'])
    // The Automatic sign-out panel: the smallest box holding both its title and the choice.
    let panel: HTMLElement = screen.getByText('Automatic sign-out')
    while (!panel.contains(select) && panel.parentElement) panel = panel.parentElement
    expect(panel.textContent).not.toMatch(GONE)
    expect(panel.textContent).toMatch(/1 hour/)
    expect(panel.textContent).toMatch(/12 hours/)
  })

  it('the user guide names the same choices and the 12-hour limit', () => {
    const text = JSON.stringify((bodies as Record<string, unknown>)['signing-in'])
    for (const label of LABELS) expect(text).toContain(label)
    expect(text).not.toMatch(/Never sign out automatically|After 2 hours idle|After 30 minutes with no clicks/)
    expect(text).toMatch(/After 60 minutes with no clicks or typing/)
    expect(text).toMatch(/12 hours/)
  })
})
