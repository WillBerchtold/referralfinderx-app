import type { Role } from './types'

/**
 * The user-facing names for the four roles, in one place so they cannot
 * drift apart.
 *
 * The labels are deliberately not the internal names. "Lite" is what the role
 * is called to the people choosing it, and it describes the offer -- a lighter
 * version of the app -- rather than a demotion.
 */
export const ROLE_LABEL: Record<Role, string> = {
  lite: 'Lite',
  staff: 'Basic',
  steward: 'Advanced',
  owner: 'Master',
}

/** What each level can actually do, for the places that explain the choice. */
export const ROLE_DESCRIPTION: Record<Role, string> = {
  lite: 'Search the directory, save filters, export results, and copy provider details. No change requests, new offices, or personal notes.',
  staff: 'Everything in Lite, plus personal notes, marking records verified, and submitting change requests for review.',
  steward: 'Everything in Basic, plus reviewing suggested changes and editing the lists (insurance, custom fields, areas).',
  owner: 'Everything in Advanced, plus managing people and undoing admin changes.',
}

export const ROLE_ORDER: Role[] = ['lite', 'staff', 'steward', 'owner']
