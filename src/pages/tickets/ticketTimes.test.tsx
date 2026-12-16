// A New York clock, four hours behind UTC on the test date.
// Set before anything formats a date; the forks pool gives this file its own
// process, so no other file is affected.
process.env.TZ = 'America/New_York'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { NotificationsContext, type NotificationsState } from '../../lib/useNotifications'
import { AskOrReportContext } from '../../lib/tickets'
import type { CurrentUser } from '../../lib/types'
import type { TicketRow } from '../../lib/ticketsApi'
import { ticketFull, ticketRow } from './ticketFixtures'

/**
 * Ticket times in the viewer's local time, whether the server sends the
 * moment with `Z` or without any offset (Postgres `timestamp` columns such as
 * `ticket_events.created_at` serializes with none).
 * Reading a UTC clock as local shows one time in the queue and another in
 * the ticket. 15:27 UTC is 11:27 in New York on 28 Sep (EDT); the app prints
 * the 24-hour clock everywhere, so it reads "11:27" and the wrong reading
 * would be "15:27".
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { getSession } } }))

import TicketsPage from './TicketsPage'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../../components/HowDoI', () => import('../howDoIStub'))

const master: CurrentUser = {
  id: 'mau', username: 'mau', email: null, display_name: 'Maureen Sample', role: 'owner', acting_role: 'owner',
  tutorial_dismissed_at: '2026-01-01T00:00:00Z', disabled_at: null, ui_prefs: {},
  created_at: '2026-01-01T00:00:00Z', teams: [],
}
const auth: AuthState = {
  session: {} as Session, profile: master, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}
const notifications: NotificationsState = {
  forMe: 0, unread: 0, refresh: () => {},
  summary: { for_me: 0, queues: [], triage_new: 0, overdue: null },
}

const json = (body: unknown, headers: Record<string, string> = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...headers } }))

/** One ticket, every time on it written the same way: `zone` is '' (the
 *  offset-less form the server sends for `timestamp` columns) or 'Z'. */
function serve(zone: '' | 'Z') {
  const at = (clock: string) => `2026-09-28T${clock}${zone}`
  const row: TicketRow = ticketRow({ created_at: at('15:27:00'), updated_at: at('15:27:00') })
  const base = ticketFull(['reply'], row)
  const full = {
    ...base,
    messages: base.messages.map((m) => ({ ...m, created_at: at('15:27:00') })),
    events: base.events.map((e) => ({ ...e, created_at: at('15:27:00') })),
  }
  return (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://tickets.example').pathname
    if (/\/seen$/.test(path)) return Promise.resolve(new Response(null, { status: 204 }))
    if (/\/tickets\/[^/]+$/.test(path) && !path.endsWith('/summary')) return json(full)
    return json([row], { 'X-Total-Count': '1' })
  }
}

function renderPage() {
  render(
    <AuthContext.Provider value={auth}>
      <NotificationsContext.Provider value={notifications}>
        <AskOrReportContext.Provider value={{ open: vi.fn() }}>
          <MemoryRouter initialEntries={['/tickets']}>
            <Routes>
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:id" element={<TicketsPage />} />
            </Routes>
          </MemoryRouter>
        </AskOrReportContext.Provider>
      </NotificationsContext.Provider>
    </AuthContext.Provider>,
  )
}

beforeAll(() => {
  // Only the clock is fixed ("today"); timers stay real so the page's reads settle.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-28T18:00:00Z'))
})
afterAll(() => vi.useRealTimers())

beforeEach(() => {
  // The list with the ticket beside it (jsdom has no matchMedia).
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= 1280 : false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ticket times, New York', () => {
  it('the test really runs four hours behind UTC', () => {
    expect(new Date('2026-09-28T15:27:00Z').getHours()).toBe(11)
  })

  it.each([
    ['without an offset', '' as const],
    ["with 'Z'", 'Z' as const],
  ])('a time sent %s shows the same local time in the list and the ticket', async (_label, zone) => {
    vi.stubGlobal('fetch', vi.fn(serve(zone)))
    renderPage()

    const ticket = await screen.findByRole('article', { name: /^Ticket #/ })
    const timeline = await within(ticket).findByRole('list', { name: 'Timeline' })
    const list = document.querySelector('[data-tour="ticket-row"]')!
    expect(list).not.toBeNull()

    // The queue card and the raiser's first message, each in New York time.
    expect(list.textContent).toMatch(/today at 11:27(?!:)/u)
    expect(timeline.textContent).toMatch(/today at 11:27(?!:)/u)

    // Never the UTC clock read as local.
    expect(document.body.textContent).not.toMatch(/15:27|[AP]M/u)
  })
})
