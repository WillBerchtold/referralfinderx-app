import { describe, it, expect } from 'vitest'
import {
  NOTIFICATION_LINKS, NOTIFICATION_TYPES, TICKETS_LINK, TRIAGE_LINK, foldNotifications,
  notificationLink, officeLink, officeSectionAnchor, officeSectionFromHash, queueLink, teamsLink, ticketLink,
  worklistFromParams, worklistLink,
} from './deepLinks'
import { TICKET_TEAM_NOTIFICATION_TYPES, type AppNotification, type NotificationType } from './types'

// The one link module. `officeLink(id, "ages")` scrolls to the Ages line;
// `worklistLink("ages_to_confirm")` opens the Data quality tab on that list;
// `notificationLink` has an entry for every `NotificationType` (the
// `satisfies` check, plus a test iterating the types).
//
// `ticketLink`, `teamsLink`, the ticket notification types and the folding
// rule live here too, not in a second module.

const notice = (type: NotificationType, payload: AppNotification['payload'] = {}): AppNotification => ({
  id: 1, type, payload, created_at: '2026-09-25T00:00:00Z', dismissed_at: null,
})

const T = '3f9c2a10-0000-4000-8000-000000000001'

describe('deepLinks: the address builders', () => {
  it('officeLink points at the office page, and at a section by its anchor', () => {
    expect(officeLink(12)).toBe('/offices/12')
    expect(officeLink(12, 'ages')).toBe('/offices/12#ages')
    expect(officeLink(12, 'subspecialty')).toBe('/offices/12#subspecialty')
  })

  it('reads the section back from the address, and names the Ages line it scrolls to', () => {
    expect(officeSectionFromHash('#ages')).toBe('ages')
    expect(officeSectionFromHash('ages')).toBe('ages')
    expect(officeSectionFromHash('#subspecialty')).toBe('subspecialty')
    expect(officeSectionFromHash('')).toBeNull()
    expect(officeSectionFromHash('#/offices/12')).toBeNull()
    expect(officeSectionFromHash('#nonsense')).toBeNull()
    expect(officeSectionAnchor('ages')).toBe('office-section-ages')
  })

  it('worklistLink opens the Data quality tab on that list', () => {
    expect(worklistLink('ages_to_confirm')).toBe('/catalog?tab=quality&list=ages_to_confirm')
    expect(worklistFromParams(new URLSearchParams('tab=quality&list=ages_to_confirm'))).toBe('ages_to_confirm')
    expect(worklistFromParams(new URLSearchParams('tab=quality&list=no_town'))).toBe('no_town')
    expect(worklistFromParams(new URLSearchParams('tab=quality&list=bogus'))).toBeNull()
    expect(worklistFromParams(new URLSearchParams('tab=quality'))).toBeNull()
  })
})

describe('deepLinks: the ticket builders', () => {
  it('ticketLink opens the ticket, and a message on it by its anchor', () => {
    expect(ticketLink(T)).toBe(`/tickets/${T}`)
    expect(ticketLink(T, 7)).toBe(`/tickets/${T}#message-7`)
  })

  it('refuses an id that is not an id: no link rather than a path built from text', () => {
    expect(ticketLink('')).toBeNull()
    expect(ticketLink('../master')).toBeNull()
    expect(ticketLink('Smith Jones')).toBeNull()
    expect(ticketLink(T, 1.5)).toBe(`/tickets/${T}`)
  })

  it('teamsLink opens Settings on My teams; queueLink opens a team tab; triage and the page', () => {
    expect(teamsLink()).toBe('/settings?tab=teams')
    expect(queueLink('team-9')).toBe('/tickets?view=team&team=team-9')
    expect(queueLink('bad id')).toBe(TICKETS_LINK)
    expect(TRIAGE_LINK).toBe('/tickets?view=triage')
    expect(TICKETS_LINK).toBe('/tickets')
  })
})

describe('deepLinks: notificationLink', () => {
  it('has an entry for every NotificationType (iterated, beside the satisfies check)', () => {
    // NOTIFICATION_TYPES is typed from NOTIFICATION_LINKS's keys, and the map
    // is `satisfies Record<NotificationType, ...>`: a type without a link
    // fails `tsc -b`. This walks the same list at run time.
    const expected: NotificationType[] = [
      'change_request_approved', 'change_request_rejected', 'ticket_reply', 'ticket_status_changed',
      'phi_removed', 'security_alert',
      // An earlier version's notice (opens Updates and data).
      'request_checked',
      ...TICKET_TEAM_NOTIFICATION_TYPES,
    ]
    expect(TICKET_TEAM_NOTIFICATION_TYPES).toHaveLength(5)
    expect([...NOTIFICATION_TYPES].sort()).toEqual([...expected].sort())
    for (const type of expected) {
      expect(typeof NOTIFICATION_LINKS[type]).toBe('function')
      // Every entry answers (a link or null) without throwing on an empty payload.
      const out = notificationLink(notice(type))
      expect(out === null || out.startsWith('/')).toBe(true)
    }
  })

  it('every ticket type opens its ticket, and a payload with no id opens nothing', () => {
    const types: NotificationType[] = [
      'ticket_new', 'ticket_moved_in', 'ticket_escalated', 'ticket_assigned', 'ticket_reply', 'ticket_status_changed',
    ]
    for (const type of types) {
      expect(notificationLink(notice(type, { ticket_id: T, number: 42 }))).toBe(`/tickets/${T}`)
      expect(notificationLink(notice(type, { number: 42 }))).toBeNull()
    }
  })

  it('team_access_changed opens Settings > My teams', () => {
    expect(notificationLink(notice('team_access_changed', { team_id: 'team-9' }))).toBe('/settings?tab=teams')
  })

  it('points the other types at the place they are about', () => {
    expect(notificationLink(notice('change_request_approved'))).toBe('/requests')
    expect(notificationLink(notice('change_request_rejected'))).toBe('/requests')
    expect(notificationLink(notice('security_alert'))).toBe('/master?tab=logs')
    expect(notificationLink(notice('phi_removed', { office_id: 9 }))).toBe('/offices/9')
    // A ticket notice carries the ticket's id and number.
    expect(notificationLink(notice('phi_removed', { ticket_id: T, ticket_filed: '2026-09-20' }))).toBe(`/tickets/${T}`)
    // An older notice with only the filing date opens the raiser's list.
    expect(notificationLink(notice('phi_removed', { ticket_filed: '2026-09-20' }))).toBe('/tickets?view=raised')
    expect(notificationLink(notice('phi_removed', {}))).toBeNull()
  })

  it('never builds a link from an office id that is not a whole number', () => {
    expect(notificationLink(notice('phi_removed', { office_id: 1.5 }))).toBeNull()
    expect(notificationLink(notice('phi_removed', { office_id: -3 }))).toBeNull()
  })

  it('an unknown type (a newer server) has no link rather than a guess', () => {
    expect(notificationLink(notice('some_new_type' as NotificationType))).toBeNull()
  })
})

describe('deepLinks: folding', () => {
  const row = (id: number, type: NotificationType, payload: AppNotification['payload']): AppNotification => ({
    id, type, payload, created_at: '2026-09-25T00:00:00Z', dismissed_at: null,
  })

  it('folds two or more new tickets for one queue into one item that opens the queue', () => {
    const rows = [
      row(1, 'ticket_new', { ticket_id: 'a', number: 1, team_id: 'ref', team_name: 'Referrals' }),
      row(2, 'ticket_moved_in', { ticket_id: 'b', number: 2, team_id: 'ref', team_name: 'Referrals' }),
      row(3, 'ticket_new', { ticket_id: 'c', number: 3, team_id: 'ref', team_name: 'Referrals' }),
      row(4, 'ticket_new', { ticket_id: 'd', number: 4, team_id: 'sch', team_name: 'Scheduling' }),
      row(5, 'ticket_reply', { ticket_id: 'a', number: 1, team_id: 'ref' }),
    ]
    const out = foldNotifications(rows)
    expect(out[0]).toEqual({
      kind: 'fold', key: 'fold:ref', teamId: 'ref', teamName: 'Referrals', ids: [1, 2, 3], count: 3, link: queueLink('ref'),
    })
    // The one new ticket in Scheduling and the reply stay single, in order.
    expect(out.slice(1).map((i) => (i.kind === 'single' ? i.notification.id : 0))).toEqual([4, 5])
  })

  it('never folds or pops a quiet row (a lead-less All staff); it stays for the bell', () => {
    const rows = [
      row(1, 'ticket_new', { ticket_id: 'a', number: 1, team_id: 'all', quiet: true }),
      row(2, 'ticket_new', { ticket_id: 'b', number: 2, team_id: 'all', quiet: true }),
    ]
    expect(foldNotifications(rows)).toEqual([])
  })

  it('a dismissed row never pops', () => {
    expect(foldNotifications([{ ...row(1, 'ticket_new', { ticket_id: 'a', team_id: 'x' }), dismissed_at: '2026-09-25T00:00:00Z' }])).toEqual([])
  })
})
