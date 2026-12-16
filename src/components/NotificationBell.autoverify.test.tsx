import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { NotificationsContext, type NotificationsState } from '../lib/useNotifications'
import type { AppNotification } from '../lib/types'
import { BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, bannedHits, flat, readStrings } from '../test/autoverifyKit'

// The "was checked" notice in the bell. The API writes a
// `request_checked` notification to the sender and their
// Advanced colleagues when a check returns; the bell prints one sentence and,
// on its second line, the engine's signature before the time.
//
// The contract pinned here: type `request_checked`, payload { request_id, change_type, offices: [name],
// office_count, author_name: "Data hygiene engine", text: the sentence }. The
// bell prints `text` as the API wrote it (the API's words, as state_line is).
// Every name here is fictional.

const h = vi.hoisted(() => ({
  bell: vi.fn(),
  dismissMany: vi.fn(() => Promise.resolve([])),
  dismissNotification: vi.fn(() => Promise.resolve({})),
}))
vi.mock('../lib/ticketsApi', () => ({
  ticketsApi: { bell: h.bell, dismissMany: h.dismissMany, seen: vi.fn(() => Promise.resolve()) },
  BELL_PAGE: 100,
}))
vi.mock('../lib/api', () => ({ api: { dismissNotification: h.dismissNotification } }))

import NotificationBell from './NotificationBell'

afterEach(() => cleanup())
beforeEach(() => {
  h.bell.mockReset()
  h.dismissNotification.mockClear()
})

const LONG_NAME = 'Hartlemere Lane Cardiology and Vascular Medicine of Southwyn County'
const SENTENCE = (office: string) => `Your change to ${office} was checked. A reviewer can approve it now.`

const checked = (id: number, office: string, createdAt: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id, type: 'request_checked', created_at: createdAt, dismissed_at: null,
  payload: {
    request_id: `cr-${id}`, change_type: 'update', offices: [office], office_count: 1,
    author_name: 'Data hygiene engine', text: SENTENCE(office),
  },
  ...over,
} as unknown as AppNotification)

const older: AppNotification = {
  id: 1, type: 'change_request_approved', created_at: '2026-10-15T14:00:00Z', dismissed_at: '2026-10-15T15:00:00Z',
  payload: { request_id: 'cr-0', change_type: 'update', offices: ['Brindlecove Pulmonary Associates'], office_count: 1 },
} as AppNotification

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

async function openBell() {
  h.bell.mockResolvedValue([
    checked(3, 'Hartlemere Lane Cardiology', '2026-10-16T18:05:00Z'),
    checked(2, LONG_NAME, '2026-10-16T15:48:00Z'),
    older,
  ])
  const value: NotificationsState = { forMe: 0, unread: 2, summary: null, refresh: vi.fn() }
  render(
    <MemoryRouter initialEntries={['/']}>
      <NotificationsContext.Provider value={value}>
        <NotificationBell />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </NotificationsContext.Provider>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
  return screen.findByRole('dialog', { name: 'Notifications' })
}

const rowOf = (panel: HTMLElement, office: string) =>
  within(panel).getAllByRole('listitem').find((li) => flat(li).includes(`Your change to ${office} was`)) as HTMLElement | undefined

describe('the bell: a change was checked', () => {
  it('one fixed sentence per notice, the full name when it is long, bold while unread', async () => {
    const panel = await openBell()
    for (const office of ['Hartlemere Lane Cardiology', LONG_NAME]) {
      const li = rowOf(panel, office)
      expect(li, office).toBeDefined()
      const sentence = within(li!).getByText(SENTENCE(office))
      expect(sentence.className).toContain('font-semibold')
    }
  })

  it('signed "Data hygiene engine" on the second line, before the time', async () => {
    const panel = await openBell()
    const li = rowOf(panel, 'Hartlemere Lane Cardiology')!
    const second = li.querySelector('small') as HTMLElement
    const signed = second.querySelector('.av-signed') as HTMLElement
    expect(flat(signed)).toBe('Data hygiene engine')
    // Signature, then the separator, then the time.
    expect(flat(second)).toMatch(/^Unread\. Data hygiene engine · \S/)
    expect(second.querySelector('.num')).not.toBeNull()
    // The live notices on the same list are not signed.
    const live = within(panel).getAllByRole('listitem').find((l) => flat(l).includes('Brindlecove Pulmonary Associates')) as HTMLElement
    expect(live.querySelector('.av-signed')).toBeNull()
  })

  it('a "was checked" notice sent with no name is signed by the engine', async () => {
    h.bell.mockResolvedValue([checked(4, 'Hartlemere Lane Cardiology', '2026-10-16T18:05:00Z', {
      payload: { request_id: 'cr-4', change_type: 'update', offices: ['Hartlemere Lane Cardiology'], office_count: 1, author_name: '  ', text: SENTENCE('Hartlemere Lane Cardiology') },
    } as Partial<AppNotification>)])
    const value: NotificationsState = { forMe: 0, unread: 1, summary: null, refresh: vi.fn() }
    render(
      <MemoryRouter initialEntries={['/']}>
        <NotificationsContext.Provider value={value}>
          <NotificationBell />
        </NotificationsContext.Provider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    const li = rowOf(panel, 'Hartlemere Lane Cardiology')!
    expect(flat(li.querySelector('.av-signed') as HTMLElement)).toBe('Data hygiene engine')
  })

  it('Open goes to Updates and data and marks the notice read', async () => {
    const panel = await openBell()
    const li = rowOf(panel, 'Hartlemere Lane Cardiology')!
    fireEvent.click(within(li).getByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/requests')
    expect(h.dismissNotification).toHaveBeenCalledWith(3)
  })

  it('the notice\'s strings pass the sealed-word test', async () => {
    const panel = await openBell()
    const strings = [rowOf(panel, 'Hartlemere Lane Cardiology')!, rowOf(panel, LONG_NAME)!].flatMap((li) => readStrings(li))
    expect(strings).toContain(SENTENCE('Hartlemere Lane Cardiology'))
    expect(strings).toContain('Data hygiene engine')
    expect(bannedHits(strings, [BANNED_CLINIC_WORDS, BANNED_EVERYWHERE])).toEqual([])
  })
})
