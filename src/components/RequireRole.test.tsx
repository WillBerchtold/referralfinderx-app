import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser, Role } from '../lib/types'
import RequireRole from './RequireRole'
import { HowDoIScreenContext } from './howDoIScreen'

/**
 * A gated page reads the acting role,
 * and its refusal names the cause the way the server's 403 does -- "Needs
 * Advanced. You act as Basic because your teams go up to Basic. Ask a
 * Master." -- with the person's own level read "Advanced · acts as Basic".
 */

const base: AuthState = {
  session: {} as Session,
  profile: null,
  loading: false,
  unprovisioned: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  setupLinkError: null,
  aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

function renderGate(role: Role, acting: Role | undefined, min: Role) {
  const profile: CurrentUser = {
    id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role,
    tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
    ...(acting ? { acting_role: acting, teams: [{ id: 't-sa', name: 'Site A front desk', ceiling: 'staff', team_role: 'staff', is_lead: false, has_queue: true }] } : {}),
  }
  return render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter>
        <RequireRole min={min}><p>Gated content</p></RequireRole>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

afterEach(() => cleanup())

describe('RequireRole', () => {
  it('lets the acting role through', () => {
    renderGate('steward', 'steward', 'steward')
    expect(screen.getByText('Gated content')).toBeInTheDocument()
  })

  it('refuses an Advanced person who acts as Basic, naming the cause', () => {
    renderGate('steward', 'staff', 'steward')
    expect(screen.queryByText('Gated content')).not.toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('This page needs Advanced access')
    expect(alert).toHaveTextContent('Needs Advanced. You act as Basic because your teams go up to Basic. Ask a Master.')
    expect(alert).toHaveTextContent('Advanced · acts as Basic')
  })

  it('keeps the plain refusal when the granted role is itself too low', () => {
    renderGate('staff', 'staff', 'steward')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent("You're signed in as Basic.")
    // The sentence says what the needed level adds,
    // never "Everything in Basic, plus ..." beside the person's own level.
    expect(alert).toHaveTextContent('Advanced access adds reviewing suggested changes and editing the lists (insurance, custom fields, areas).')
    expect(alert).not.toHaveTextContent('Everything in')
    expect(alert).not.toHaveTextContent('acts as')
    // One flat empty state: no "Access restricted" panel round it.
    expect(screen.queryByText('Access restricted')).not.toBeInTheDocument()
    expect(alert.querySelectorAll('.es')).toHaveLength(1)
    // One spelling of the way back, app-wide.
    expect(screen.getByRole('link', { name: 'Back to search' })).toHaveAttribute('href', '/')
    // The secondary button (44 on a phone), not the retired tokens.
    const back = screen.getByRole('link', { name: 'Back to search' })
    expect(back).toHaveClass('btn', 'btn-secondary')
    expect(back.className).not.toMatch(/--(ctl-h-md|r-xs|muted|ink)\b/)
  })

  it('falls back to the granted role for a profile with no acting role', () => {
    renderGate('owner', undefined, 'owner')
    expect(screen.getByText('Gated content')).toBeInTheDocument()
  })

  // A refusal claims the screen's one
  // "How do I…?" place with no link, so the top bar's copy steps aside; a
  // page that passes claims nothing of its own here.
  function renderClaimed(role: Role, min: Role) {
    let held = 0
    const claim = () => {
      held += 1
      return () => { held -= 1 }
    }
    const profile: CurrentUser = {
      id: 'u-lia', username: 'lia', email: null, display_name: 'Lia', role,
      tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
    }
    const view = render(
      <AuthContext.Provider value={{ ...base, profile }}>
        <HowDoIScreenContext.Provider value={claim}>
          <MemoryRouter>
            <RequireRole min={min}><p>Gated content</p></RequireRole>
          </MemoryRouter>
        </HowDoIScreenContext.Provider>
      </AuthContext.Provider>,
    )
    return { view, held: () => held }
  }

  it('claims the screen on a refusal so no "How do I…?" sits beside it, and lets go on leaving', () => {
    const { view, held } = renderClaimed('lite', 'owner')
    expect(screen.getByRole('alert')).toHaveTextContent('This page needs Master access')
    expect(screen.queryByRole('button', { name: /How do I/ })).not.toBeInTheDocument()
    expect(held()).toBe(1)
    view.unmount()
    expect(held()).toBe(0)
  })

  it('claims nothing when the role passes', () => {
    const { held } = renderClaimed('owner', 'owner')
    expect(screen.getByText('Gated content')).toBeInTheDocument()
    expect(held()).toBe(0)
  })
})
