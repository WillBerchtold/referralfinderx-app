import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type { CurrentUser, MyTeam, Role } from '../../lib/types'
import MyTeamsTab from './MyTeamsTab'

/**
 * "Settings > My teams": each team, its ceiling,
 * the level you act at there, whether you lead it, and one sentence when you
 * act below your granted level. Read from `/me`'s `teams`; a
 * team whose name the daily patient-info check cleared prints "Unnamed team (name removed)".
 */

const base: AuthState = {
  session: {} as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

function renderTab(role: Role, acting: Role, teams: MyTeam[]) {
  const profile: CurrentUser = {
    id: 'u-ana', username: 'ana', email: null, display_name: 'Ana', role, acting_role: acting, teams,
    tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
  }
  return render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter><MyTeamsTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

const REFERRALS: MyTeam = { id: 't-ref', name: 'Referrals', ceiling: 'steward', team_role: 'steward', is_lead: true, has_queue: true }
const SITE_A: MyTeam = { id: 't-sa', name: 'Site A front desk', ceiling: 'staff', team_role: 'staff', is_lead: false, has_queue: true }
const SITE_B: MyTeam = { id: 't-sb', name: 'Site B front desk', ceiling: 'lite', team_role: 'lite', is_lead: false, has_queue: false }

afterEach(() => cleanup())

describe('Settings > My teams', () => {
  it('lists each team with its ceiling, the level acted at there and the lead mark', () => {
    renderTab('steward', 'steward', [REFERRALS, SITE_A])
    const list = screen.getByRole('list', { name: 'My teams' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Referrals')
    expect(rows[0]).toHaveTextContent('Up to Advanced')
    expect(rows[0]).toHaveTextContent('You work as Advanced here')
    expect(rows[0]).toHaveTextContent('Lead')
    expect(rows[1]).toHaveTextContent('Site A front desk')
    expect(rows[1]).toHaveTextContent('Up to Basic')
    expect(rows[1]).toHaveTextContent('You work as Basic here')
    expect(rows[1]).not.toHaveTextContent('Lead')
    // Ana works as Advanced overall, so there is no sentence about acting below.
    expect(screen.queryByText(/Your own level is/)).not.toBeInTheDocument()
    // ...but she works below her level on Site A, and that team says why.
    expect(rows[1]).toHaveTextContent('Site A front desk goes up to Basic')
  })

  it('says one sentence when the person acts below the granted level', () => {
    renderTab('steward', 'staff', [SITE_A])
    expect(screen.getByText(/Your own level is Advanced\. You work as Basic because your teams go up to Basic\./)).toBeInTheDocument()
  })

  it('says whether each team has a ticket queue', () => {
    renderTab('lite', 'lite', [SITE_B])
    expect(screen.getByRole('listitem')).toHaveTextContent('No ticket queue')
  })

  it('prints a cleared name as "Unnamed team (name removed)"', () => {
    renderTab('staff', 'staff', [{ ...SITE_A, name: '' }])
    expect(screen.getByRole('listitem')).toHaveTextContent('Unnamed team (name removed)')
  })

  it('explains no team at all, for a person and for a Master', () => {
    renderTab('staff', 'lite', [])
    // A distinct title and body, not the same sentence twice.
    expect(screen.getByText("You're not on a team yet")).toBeInTheDocument()
    expect(screen.getByText('Until a Master adds you to one, you have Lite access.')).toBeInTheDocument()
    cleanup()
    renderTab('owner', 'owner', [])
    expect(screen.getByText(/Masters aren't limited by teams/)).toBeInTheDocument()
  })
})
