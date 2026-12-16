import { useContext } from 'react'
import type { CurrentUser, Role } from '../lib/types'
import { ROLE_LABEL } from '../lib/roles'
import { AuthContext } from './authContext'

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

/** The same role order the API uses. Comparison order only, never stored. */
export const ROLE_RANK: Record<CurrentUser['role'], number> = { lite: 0, staff: 1, steward: 2, owner: 3 }

/**
 * What the person acts as:
 * `/me`'s `acting_role`, falling back to the granted `role` when a profile
 * has none. Every gate in the
 * client reads this, never `profile.role` (noProfileRoleGates.test.ts): a ceiling
 * caps the whole role, reads included. The server is the control -- this
 * decides what the client offers, not what anyone may do.
 */
export function actingRole(profile: CurrentUser | null | undefined): Role | undefined {
  if (!profile) return undefined
  return profile.acting_role ?? profile.role
}

export function hasRole(profile: CurrentUser | null, min: CurrentUser['role']): boolean {
  const role = actingRole(profile)
  if (!role) return false
  return ROLE_RANK[role] >= ROLE_RANK[min]
}

/** True when a ceiling holds the person below their granted level. */
export function actsBelowGranted(profile: CurrentUser | null | undefined): boolean {
  const acting = actingRole(profile)
  return Boolean(profile && acting && ROLE_RANK[acting] < ROLE_RANK[profile.role])
}

/**
 * A person's own level, as the labels print it: "Advanced",
 * or "Advanced · acts as Basic" when a ceiling holds them lower.
 */
export function levelLabel(profile: CurrentUser): string {
  const granted = ROLE_LABEL[profile.role]
  const acting = actingRole(profile) ?? profile.role
  return actsBelowGranted(profile) ? `${granted} · acts as ${ROLE_LABEL[acting]}` : granted
}

/** Why the person acts at that level, in the refusal's words. */
export function actingCause(profile: CurrentUser): string {
  const acting = actingRole(profile) ?? profile.role
  return profile.teams && profile.teams.length > 0
    ? `because your teams go up to ${ROLE_LABEL[acting]}`
    : 'because you are on no team'
}

/**
 * The refusal the server's `require_role` words for a ceiling (the refusal
 * names the cause): "Needs Advanced. You act as Basic because
 * your teams go up to Basic. Ask a Master." Null when the granted role is
 * itself too low (the ordinary refusal applies) or when the gate passes.
 */
export function actsAsRefusal(profile: CurrentUser | null, min: Role): string | null {
  if (!profile || hasRole(profile, min)) return null
  if (ROLE_RANK[profile.role] < ROLE_RANK[min]) return null
  const acting = actingRole(profile) ?? profile.role
  return `Needs ${ROLE_LABEL[min]}. You act as ${ROLE_LABEL[acting]} ${actingCause(profile)}. Ask a Master.`
}
