import { describe, expect, it } from 'vitest'
import { isSystemName, shownName, SYSTEM_NAME } from './systemActor'
import { ticketNotificationText } from './tickets'
import type { AppNotification } from './types'

// The app names itself one way wherever a person reads it, whichever name
// the API's version sends: a clinic may update the app before the server.
// Every person here is fictional.

const EARLIER = ['ReferralFinderX data hygiene engine', 'Data hygiene engine', 'Harvest pipeline']

describe('shownName', () => {
  it('is one name for today\'s and every earlier one', () => {
    expect(SYSTEM_NAME).toBe('ReferralFinderX (automatic)')
    for (const name of [SYSTEM_NAME, ...EARLIER]) {
      expect(isSystemName(name), name).toBe(true)
      expect(shownName(name)).toBe(SYSTEM_NAME)
      expect(shownName(`Dana Whitmore and ${name}`)).toBe(`Dana Whitmore and ${SYSTEM_NAME}`)
    }
  })

  it('leaves a person\'s name as sent', () => {
    for (const name of ['', 'Dana Whitmore', 'Dana and Rosa Whitmore', 'data hygiene', 'Harvest Moon']) {
      expect(isSystemName(name), name).toBe(false)
      expect(shownName(name)).toBe(name)
    }
    expect(isSystemName(null)).toBe(false)
  })
})

describe('a ticket notice from an API that still sends an earlier name', () => {
  it.each(EARLIER)('"%s" reads as the one name', (name) => {
    const notice = (payload: Record<string, unknown>) => ticketNotificationText({
      id: 1, type: 'ticket_reply', created_at: '2026-10-15T14:00:00Z', dismissed_at: null, payload: { number: 12, ...payload },
    } as unknown as AppNotification)
    expect(notice({ author_name: name })?.title).toMatch(/^ReferralFinderX \(automatic\) replied on /)
    expect(notice({ actor_id: 'u-1', actor_name: name })?.title).toMatch(/^ReferralFinderX \(automatic\) replied on /)
  })
})
