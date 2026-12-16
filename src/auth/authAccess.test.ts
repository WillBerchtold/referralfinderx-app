import { describe, expect, it } from 'vitest'
import type { CurrentUser, MyTeam, Role } from '../lib/types'
import { actingRole, actsAsRefusal, actsBelowGranted, hasRole, levelLabel } from './authAccess'

/**
 * `/me` keeps `role` as the
 * granted role and adds `acting_role` and `teams`. The client's `hasRole`
 * reads `acting_role`, falling back to `role` when a profile has none. The
 * server is the control; the
 * client reads the acting role for display and for what it offers.
 */

function profile(role: Role, acting?: Role | null, teams?: MyTeam[]): CurrentUser {
  return {
    id: 'u-1', username: 'ben', email: null, display_name: 'Ben', role,
    tutorial_dismissed_at: null, disabled_at: null,
    created_at: '2026-09-01T00:00:00Z',
    ...(acting !== undefined ? { acting_role: acting } : {}),
    ...(teams ? { teams } : {}),
  }
}

const SITE_A: MyTeam = { id: 't-sa', name: 'Site A front desk', ceiling: 'staff', team_role: 'staff', is_lead: false, has_queue: true }

describe('actingRole and hasRole read the acting role', () => {
  it('falls back to the granted role when the profile carries no acting role', () => {
    expect(actingRole(profile('steward'))).toBe('steward')
    expect(actingRole(profile('steward', null))).toBe('steward')
    expect(hasRole(profile('steward'), 'steward')).toBe(true)
  })

  it('an Advanced person acting as Basic fails an Advanced gate and passes a Basic one', () => {
    const ben = profile('steward', 'staff', [SITE_A])
    expect(actingRole(ben)).toBe('staff')
    expect(hasRole(ben, 'steward')).toBe(false)
    expect(hasRole(ben, 'staff')).toBe(true)
    expect(hasRole(ben, 'lite')).toBe(true)
  })

  it('a Master is never capped, and no profile has no role', () => {
    expect(hasRole(profile('owner', 'owner'), 'owner')).toBe(true)
    expect(actingRole(null)).toBeUndefined()
    expect(hasRole(null, 'lite')).toBe(false)
  })
})

describe('levelLabel names a person\'s own level', () => {
  it('reads "Advanced · acts as Basic" when the two differ', () => {
    expect(levelLabel(profile('steward', 'staff', [SITE_A]))).toBe('Advanced · acts as Basic')
    expect(actsBelowGranted(profile('steward', 'staff', [SITE_A]))).toBe(true)
  })

  it('reads the level alone when they agree or no acting role is sent', () => {
    expect(levelLabel(profile('steward', 'steward'))).toBe('Advanced')
    expect(levelLabel(profile('staff'))).toBe('Basic')
    expect(actsBelowGranted(profile('staff'))).toBe(false)
  })
})

describe('actsAsRefusal words the ceiling refusal as the server does', () => {
  it('names the level needed, the level acted at and the cause', () => {
    expect(actsAsRefusal(profile('steward', 'staff', [SITE_A]), 'steward')).toBe(
      'Needs Advanced. You act as Basic because your teams go up to Basic. Ask a Master.',
    )
  })

  it('says "on no team" for a person on none', () => {
    expect(actsAsRefusal(profile('staff', 'lite', []), 'staff')).toBe(
      'Needs Basic. You act as Lite because you are on no team. Ask a Master.',
    )
  })

  it('is null when the granted role is itself too low, or the gate passes', () => {
    expect(actsAsRefusal(profile('staff', 'staff'), 'steward')).toBeNull()
    expect(actsAsRefusal(profile('steward', 'steward'), 'steward')).toBeNull()
    expect(actsAsRefusal(profile('steward'), 'owner')).toBeNull()
  })
})
