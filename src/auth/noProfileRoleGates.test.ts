import { describe, expect, it } from 'vitest'

/**
 * No UI gates on `profile.role`: a source test over `src/`, with the label
 * sites pinned.
 *
 * Every gate reads the acting role through `auth/authAccess.ts` (`hasRole`,
 * `actingRole`). A read of `profile.role` anywhere else in `src/` is either a
 * label that names a person's own level (the label sites) or a gate
 * that has not moved yet, and each is pinned here by file and count with its
 * reason. A new read fails; so does a pinned entry that no longer matches
 * (a stale pin), so the list can only shrink by being edited.
 */

const PATTERN = /\bprofile(?:\?|!)?\.role\b/g

/** The label sites that stay on the granted role, and the one module
 *  allowed to read it for everyone else. */
const LABEL_SITES: Record<string, { count: number; reason: string }> = {
  'src/auth/authAccess.ts': { count: 8, reason: 'the chokepoint: actingRole falls back to the granted role; levelLabel, actsBelowGranted and actsAsRefusal compare it with the acting role (one in the header comment)' },
  'src/pages/settings/MyTeamsTab.tsx': { count: 1, reason: 'names the granted level beside the acting one (one sentence when you act below your granted level)' },
}

/** Gates that still read the granted role. Moving one to `actingRole`
 *  means deleting its pin here. */
const PENDING_GATES: Record<string, { count: number; reason: string }> = {
  'src/pages/catalog/QualityTab.tsx': { count: 1, reason: 'the worklist answer floor for age ranges; the server caps it' },
}

const files = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

function reads(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [path, source] of Object.entries(files)) {
    if (/\.test\.tsx?$/.test(path)) continue
    const n = source.match(PATTERN)?.length ?? 0
    if (n > 0) out[path.replace(/^\/+/, '')] = n
  }
  return out
}

describe('no UI gates on profile.role', () => {
  it('scans the source tree', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100)
  })

  it('every profile.role read is a pinned label site or a pinned pending gate', () => {
    const found = reads()
    const unpinned = Object.keys(found).filter((p) => !(p in LABEL_SITES) && !(p in PENDING_GATES))
    expect(unpinned, `unpinned profile.role reads: ${unpinned.join(', ')}`).toEqual([])
  })

  it('every pin still matches, at its count (a stale pin fails)', () => {
    const found = reads()
    for (const [path, pin] of Object.entries({ ...LABEL_SITES, ...PENDING_GATES })) {
      expect(found[path] ?? 0, `${path} pinned at ${pin.count}`).toBe(pin.count)
    }
  })

  it('the role-gated screens gate on the acting role only', () => {
    const found = reads()
    for (const owned of [
      'src/components/RequireRole.tsx', 'src/pages/Docs.tsx', 'src/pages/Settings.tsx',
      'src/pages/settings/AccountTab.tsx',
      'src/pages/master/MasterSettings.tsx', 'src/pages/master/UsersTab.tsx',
      'src/pages/master/MasterDashboard.tsx', 'src/pages/master/TeamsTab.tsx',
      // These read the acting role (the crumb, the guides options) or
      // `levelLabel` (the account menu's label).
      'src/components/AppShell.tsx', 'src/components/AvatarMenu.tsx', 'src/components/CommandPalette.tsx',
      'src/pages/tickets/TicketsPage.tsx', 'src/pages/tickets/TicketDetail.tsx', 'src/pages/tickets/AskOrReport.tsx',
      'src/components/NotificationBell.tsx', 'src/lib/NotificationsProvider.tsx',
    ]) {
      expect(found[owned] ?? 0, owned).toBe(0)
    }
  })
})
