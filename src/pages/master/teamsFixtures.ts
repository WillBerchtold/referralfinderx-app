import type { CurrentUser, Role } from '../../lib/types'
import type { Team, TeamMember } from '../../lib/teamsApi'

/**
 * Test-only data for the teams screens. Synthetic people
 * and teams, shaped exactly like the API's answers
 * (its team response models): `GET /teams` as a Master sees
 * it, and `GET /users`. Imported by the `*.test.tsx` files beside it only.
 *
 * The cast covers each way a level is worked out:
 *   Ana   granted Advanced, Referrals (Advanced) and Site A (Basic) -> Advanced
 *   Ben   granted Advanced, All staff only (Advanced)                -> Advanced, only through All staff
 *   Luis  granted Basic, Site A (Basic)                               -> Basic
 *   Rosa  granted Lite, Site B (Lite)                                 -> Lite
 *   Dev   granted Basic, Referrals (Advanced)                         -> Basic
 *   Nia   granted Basic, on no team                                   -> Lite, "No team"
 *   Maureen, Master, on no team                                       -> Master
 */

export function person(id: string, name: string, role: Role, extra: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id,
    username: name.toLowerCase(),
    email: null,
    display_name: name,
    role,
    tutorial_dismissed_at: null,
    disabled_at: null,
    created_at: '2026-09-01T12:00:00Z',
    ...extra,
  }
}

export const USERS: CurrentUser[] = [
  person('u-maureen', 'Maureen', 'owner'),
  person('u-ana', 'Ana', 'steward'),
  person('u-ben', 'Ben', 'steward'),
  person('u-luis', 'Luis', 'staff'),
  person('u-rosa', 'Rosa', 'lite'),
  person('u-dev', 'Dev', 'staff'),
  person('u-nia', 'Nia', 'staff'),
]

export function member(userId: string, name: string, granted: string, teamRole: string | null, extra: Partial<TeamMember> = {}): TeamMember {
  return {
    user_id: userId,
    name,
    granted_role: granted,
    team_role: teamRole,
    is_lead: false,
    can_work: teamRole !== null && teamRole !== 'Lite',
    disabled: false,
    ...extra,
  }
}

export const TRIAGE: Team = {
  id: 't-triage', name: 'Master triage', kind: 'master_triage', takes_tickets: true, ceiling: null,
  description: '', archived: false, members: [], acting_counts: {}, open_tickets: 2,
  receives: ['access', 'bug', 'feature_request'], has_lead: false, updated_at: '2026-09-25T10:00:00Z',
}

export const ALL_STAFF: Team = {
  id: 't-all', name: 'All staff', kind: 'all_staff', takes_tickets: true, ceiling: 'steward',
  description: '', archived: false,
  members: [member('u-ben', 'Ben', 'Advanced', 'Advanced')],
  acting_counts: { Advanced: 1 }, open_tickets: 1, receives: ['question'], has_lead: false,
  updated_at: '2026-09-25T10:00:00Z',
}

export const REFERRALS: Team = {
  id: 't-ref', name: 'Referrals', kind: 'team', takes_tickets: true, ceiling: 'steward',
  description: '', archived: false,
  members: [
    member('u-ana', 'Ana', 'Advanced', 'Advanced', { is_lead: true }),
    member('u-dev', 'Dev', 'Basic', 'Basic'),
  ],
  acting_counts: { Advanced: 1, Basic: 1 }, open_tickets: 3, receives: ['data_problem'], has_lead: true,
  updated_at: '2026-09-25T10:00:00Z',
}

export const SITE_A: Team = {
  id: 't-sa', name: 'Site A front desk', kind: 'team', takes_tickets: true, ceiling: 'staff',
  description: '', archived: false,
  members: [
    member('u-ana', 'Ana', 'Advanced', 'Basic'),
    member('u-luis', 'Luis', 'Basic', 'Basic'),
  ],
  acting_counts: { Advanced: 1, Basic: 1 }, open_tickets: 0, receives: [], has_lead: false,
  updated_at: '2026-09-25T10:00:00Z',
}

export const SITE_B: Team = {
  id: 't-sb', name: 'Site B front desk', kind: 'team', takes_tickets: false, ceiling: 'lite',
  description: '', archived: false,
  members: [member('u-rosa', 'Rosa', 'Lite', 'Lite')],
  acting_counts: { Lite: 1 }, open_tickets: 0, receives: [], has_lead: false,
  updated_at: '2026-09-25T10:00:00Z',
}

export const TEAMS: Team[] = [TRIAGE, ALL_STAFF, REFERRALS, SITE_A, SITE_B]
