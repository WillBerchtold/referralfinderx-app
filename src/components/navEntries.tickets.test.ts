import { describe, expect, it } from 'vitest'
import { NAV, OFF_PHONE_BAR, PHONE_BAR_MAX, PHONE_NAV, breadcrumbFor } from './navEntries'
import { ROLE_RANK } from '../auth/authAccess'
import type { Role } from '../lib/types'

/**
 * `NAV` has Tickets for every role; `PHONE_NAV` stays within
 * `PHONE_BAR_MAX`; the badge renders the For me count (the rendering half is
 * in `AppShell.tickets.test.tsx`).
 */

const forRole = (entries: typeof NAV, role: Role) =>
  entries.filter((e) => !e.min || ROLE_RANK[role] >= ROLE_RANK[e.min])

describe('Tickets in the menus', () => {
  it('is the second NAV entry, for every role, carrying the For me badge source', () => {
    expect(NAV[1]).toEqual({ to: '/tickets', icon: 'ticket', label: 'Tickets', badge: 'tickets_for_me', group: 'work' })
    for (const role of ['lite', 'staff', 'steward', 'owner'] as Role[]) {
      expect(forRole(NAV, role).some((e) => e.to === '/tickets'), role).toBe(true)
    }
  })

  it('is on the phone bar: Search, Tickets, Updates, Settings (shell.css .tabbar), at most four; Lite gets three', () => {
    expect(PHONE_NAV.map((e) => e.label)).toEqual(['Search', 'Tickets', 'Updates', 'Settings'])
    expect(PHONE_NAV.length).toBeLessThanOrEqual(PHONE_BAR_MAX)
    expect(forRole(PHONE_NAV, 'lite').map((e) => e.label)).toEqual(['Search', 'Tickets', 'Settings'])
    expect(PHONE_NAV.find((e) => e.to === '/tickets')?.badge).toBe('tickets_for_me')
    expect(OFF_PHONE_BAR.some((e) => e.to === '/tickets')).toBe(false)
  })

  it('names the Tickets page and a ticket in the top bar; Get help is gone', () => {
    expect(breadcrumbFor('/tickets')).toEqual({ title: 'Tickets' })
    expect(breadcrumbFor('/tickets/3f9c2a10-0000-4000-8000-000000000001')).toEqual({ section: 'Tickets', title: 'Ticket' })
    expect(breadcrumbFor('/help')).toEqual({ title: 'Page not found' })
  })
})
