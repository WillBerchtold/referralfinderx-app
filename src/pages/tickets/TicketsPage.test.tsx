import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { NotificationsContext, type NotificationsState } from '../../lib/useNotifications'
import { AskOrReportContext } from '../../lib/tickets'
import type { AppNotification, CurrentUser } from '../../lib/types'
import { ticketFull, ticketRow } from './ticketFixtures'
import type { TicketRow } from '../../lib/ticketsApi'
import { howDoIIds } from '../../test/howDoIIds'

/**
 * "Tickets": the number box sends no words:
 * entering "Smith" (and "Smith 42", "#42a", "12345678") in the number box
 * makes no request (the fetch spy is never called) and shows "Search takes
 * a ticket number"; entering "#42" sends one request with `q=%2342`; typing
 * "Smith" into "Filter this page" makes no request; after each,
 * `window.location.search` and `history.length` are unchanged.
 *
 * The real `ticketsApi` runs here, on a stubbed `fetch`, so "no request" is
 * measured at the network, not at a mock.
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { getSession } } }))

import TicketsPage from './TicketsPage'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../../components/HowDoI', () => import('../howDoIStub'))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const fetchSpy = vi.fn()

function reply(rows: unknown[]) {
  return Promise.resolve(new Response(JSON.stringify(rows), {
    status: 200, headers: { 'Content-Type': 'application/json', 'X-Total-Count': String(rows.length) },
  }))
}

/** The list answers with `rows`; a ticket's own read answers with that
 *  ticket (beside the list, the view's first ticket opens by itself), and
 *  marking it seen answers nothing. */
function serve(rows: TicketRow[]) {
  return (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://tickets.example').pathname
    if (/\/tickets\/[^/]+\/seen$/.test(path)) return Promise.resolve(new Response(null, { status: 204 }))
    const one = /\/tickets\/([^/]+)$/.exec(path)
    if (one && one[1] !== 'summary') {
      const row = rows.find((r) => r.id === one[1]) ?? ticketRow({ id: one[1] })
      return Promise.resolve(new Response(JSON.stringify(ticketFull(['reply'], row)), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      }))
    }
    return reply(rows)
  }
}

/** The first ticket beside the list has opened and been marked seen: from
 *  here on, the page itself sends nothing more. */
async function firstTicketOpen() {
  await screen.findByRole('article', { name: /^Ticket #/ })
  await waitFor(() => expect(fetchSpy.mock.calls.some(([u]) => /\/seen$/.test(new URL(String(u), 'http://tickets.example').pathname))).toBe(true))
}

const basic: CurrentUser = {
  id: 'dev', username: 'dev', email: null, display_name: 'Dev Sample', role: 'staff', acting_role: 'staff',
  tutorial_dismissed_at: '2026-01-01T00:00:00Z', disabled_at: null, ui_prefs: {},
  created_at: '2026-01-01T00:00:00Z',
  teams: [{ id: 'ref', name: 'Referrals', ceiling: 'staff', team_role: 'staff', is_lead: false, has_queue: true }],
}
const master: CurrentUser = { ...basic, id: 'mau', display_name: 'Maureen Sample', role: 'owner', acting_role: 'owner', teams: [] }

const auth = (profile: CurrentUser): AuthState => ({
  session: {} as Session, profile, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
})

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{`${loc.pathname}${loc.search}`}</p>
}

type WithRows = Partial<NotificationsState> & { notifications?: AppNotification[] }

function renderPage(profile: CurrentUser = basic, at = '/tickets', notifications: WithRows = {}) {
  const open = vi.fn()
  const value: NotificationsState = {
    forMe: 0, unread: 0, refresh: () => {},
    summary: { for_me: 0, queues: [{ team_id: 'ref', name: 'Referrals', new: 2 }], triage_new: null, overdue: null },
    ...notifications,
  }
  render(
    <AuthContext.Provider value={auth(profile)}>
      <NotificationsContext.Provider value={value}>
        <AskOrReportContext.Provider value={{ open }}>
          <MemoryRouter initialEntries={[at]}>
            <Routes>
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:id" element={<TicketsPage />} />
            </Routes>
            <Routes><Route path="*" element={<Where />} /></Routes>
          </MemoryRouter>
        </AskOrReportContext.Provider>
      </NotificationsContext.Provider>
    </AuthContext.Provider>,
  )
  return { open }
}

/** A viewport the page can measure (the tests have no matchMedia): the ticket
 *  beside the list from 1024px, on its own below. */
function stubViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= width : false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
}

const listCalls = () => fetchSpy.mock.calls.map(([url]) => String(url)).filter((u) => /\/tickets\?/.test(u))

beforeEach(() => {
  stubViewport(1280)
  fetchSpy.mockReset()
  fetchSpy.mockImplementation(serve([ticketRow()]))
  vi.stubGlobal('fetch', fetchSpy)
})

describe('Tickets page: the number box sends no words (test 29)', () => {
  it.each(['Smith', 'Smith 42', '#42a', '12345678'])('"%s" makes no request and says why', async (typed) => {
    renderPage()
    await screen.findByText(/Wrong phone or fax/)
    await firstTicketOpen()
    fetchSpy.mockClear()
    const search = window.location.search
    const length = window.history.length
    fireEvent.change(screen.getByLabelText('Ticket number'), { target: { value: typed } })
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Search takes a ticket number')).toBeInTheDocument()
    expect(window.location.search).toBe(search)
    expect(window.history.length).toBe(length)
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets$/)
  })

  it('"#42" sends one request with q=%2342, and the page address stays the same', async () => {
    renderPage()
    await screen.findByText(/Wrong phone or fax/)
    await firstTicketOpen()
    fetchSpy.mockClear()
    const length = window.history.length
    fireEvent.change(screen.getByLabelText('Ticket number'), { target: { value: '#42' } })
    await waitFor(() => expect(listCalls()).toHaveLength(1))
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
    expect(listCalls()).toHaveLength(1)
    expect(listCalls()[0]).toContain('q=%2342')
    expect(window.history.length).toBe(length)
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets$/)
  })

  it('"Filter this page" narrows loaded rows in the browser and sends nothing', async () => {
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'a1', number: 1, subject: 'Wrong phone or fax: Sample Clinic' }),
      ticketRow({ id: 'a2', number: 2, subject: 'Moved or closed: Other Sample Place' }),
    ]))
    renderPage()
    await screen.findByText('Moved or closed: Other Sample Place')
    await firstTicketOpen()
    fetchSpy.mockClear()
    const length = window.history.length
    fireEvent.change(screen.getByLabelText('Filter this page'), { target: { value: 'Smith' } })
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.queryByText('Moved or closed: Other Sample Place')).toBeNull()
    fireEvent.change(screen.getByLabelText('Filter this page'), { target: { value: 'moved' } })
    expect(screen.getByText('Moved or closed: Other Sample Place')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Tickets' })).queryByText('Wrong phone or fax: Sample Clinic')).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(window.history.length).toBe(length)
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets$/)
  })
})

describe('Tickets page: views and rows', () => {
  it('a worker gets For me, Raised by me and one tab per team named after it with its New count', async () => {
    renderPage()
    const tabs = await screen.findByRole('tablist', { name: 'Ticket views' })
    const names = within(tabs).getAllByRole('tab').map((t) => t.textContent)
    expect(names).toEqual(['For me', 'Raised by me', 'Referrals · 2 new'])
    expect(names.join()).not.toContain('Team queue')
    expect(listCalls()[0]).toContain('view=for_me')
  })

  it('a Master also gets Master triage, Overdue and All teams', async () => {
    renderPage(master, '/tickets', {
      summary: { for_me: 1, queues: [], triage_new: 3, overdue: 1 },
    })
    const tabs = await screen.findByRole('tablist', { name: 'Ticket views' })
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'For me', 'Raised by me', 'Master triage · 3 new', 'Overdue · 1', 'All teams',
    ])
  })

  it('a team tab puts only its view and team id in the address', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('tab', { name: 'Referrals · 2 new' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/tickets?view=team&team=ref'))
    await waitFor(() => expect(listCalls().at(-1)).toContain('view=team&team_id=ref'))
  })

  it('a card carries the number, state, subject, kind, team and raiser', async () => {
    fetchSpy.mockImplementation(serve([ticketRow({ overdue_reason: 'no_reply', status: 'waiting' })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    expect(within(list).getByText('#42')).toBeInTheDocument()
    expect(within(list).getByText('Overdue')).toBeInTheDocument()
    expect(within(list).getByText('Wrong phone or fax: Sample Cardiology (Main St)')).toBeInTheDocument()
    expect(within(list).getByText('Wrong or missing directory info')).toBeInTheDocument()
    expect(within(list).getByText('Referrals')).toBeInTheDocument()
    expect(within(list).getByText('Rosa Sample')).toBeInTheDocument()
    expect(within(list).getByText('No reply in 5 days: resolve or chase')).toBeInTheDocument()
  })

  it('a waiting ticket reads "Waiting on Rosa" to the team, and your own raise reads You', async () => {
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'w1', number: 7, status: 'waiting' }),
      ticketRow({ id: 'w2', number: 8, status: 'in_progress', user_id: 'dev', submitted_by: 'Dev Sample', team_id: 'other' }),
    ]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    expect(within(list).getByText('Waiting on Rosa')).toBeInTheDocument()
    expect(within(list).getByText('In progress')).toBeInTheDocument()
    expect(within(list).getByText('You')).toBeInTheDocument()
  })

  it('dots a card with a bell notice still showing, joined on ticket_id, with no call of its own', async () => {
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'a1', number: 1 }),
      ticketRow({ id: 'a2', number: 2 }),
    ]))
    const now = new Date().toISOString()
    renderPage(basic, '/tickets', {
      notifications: [
        { id: 1, type: 'ticket_reply', payload: { ticket_id: 'a1' }, created_at: now, dismissed_at: null },
        { id: 2, type: 'ticket_reply', payload: { ticket_id: 'a2' }, created_at: now, dismissed_at: now },
      ],
    })
    const list = await screen.findByRole('list', { name: 'Tickets' })
    const cards = within(list).getAllByRole('link')
    expect(cards[0]).toHaveAttribute('data-unread', 'true')
    expect(within(cards[0]).getByText('New activity.')).toBeInTheDocument()
    expect(cards[1]).not.toHaveAttribute('data-unread')
    expect(fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => /notifications/.test(u))).toHaveLength(0)
  })

  it('names the raiser and the holder through PersonName', async () => {
    fetchSpy.mockImplementation(serve([ticketRow({
      submitted_by: 'Dana Whitmore',
      holder_id: 'jordan', holder_name: 'Jordan P.',
    })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    expect(within(list).getByText('Dana Whitmore')).toBeInTheDocument()
    expect(within(list).getByText(/Held by/)).toBeInTheDocument()
    expect(within(list).getByText('Jordan P.')).toBeInTheDocument()
  })

  it('an empty For me points at the next place', async () => {
    fetchSpy.mockImplementation(serve([]))
    renderPage()
    // The tab already says "2 new": the empty state does not say it again.
    expect(await screen.findByText('Nothing needs you. Referrals has new tickets.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Referrals' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/tickets?view=team&team=ref'))
  })

  it('an empty Raised by me teaches where tickets come from', async () => {
    fetchSpy.mockImplementation(serve([]))
    renderPage(basic, '/tickets?view=raised')
    expect(await screen.findByText(/press Ask or report on any page/)).toBeInTheDocument()
  })

  it('states what For me means, and what the page holds', async () => {
    renderPage()
    expect(await screen.findByText('Tickets you hold, and new ones in your team.')).toBeInTheDocument()
    expect(screen.getByText(/Questions and problems from your clinic/)).toBeInTheDocument()
    // The top bar already says Tickets: no heading repeats it.
    expect(screen.queryByRole('heading', { name: 'Tickets' })).toBeNull()
  })

  it("a Master's For me says it holds the Masters' new tickets", async () => {
    renderPage(master, '/tickets', { summary: { for_me: 1, queues: [], triage_new: 3, overdue: 1 } })
    expect(await screen.findByText('Tickets you hold, and new tickets for the Masters.')).toBeInTheDocument()
  })

  it('beside the list, the view\'s first ticket opens by itself, and the address stays /tickets', async () => {
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'a1', number: 1, subject: 'First sample subject' }),
      ticketRow({ id: 'a2', number: 2, subject: 'Second sample subject' }),
    ]))
    renderPage()
    expect(await screen.findByRole('article', { name: 'Ticket #1' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list', { name: 'Tickets' })).getAllByRole('link')
    expect(cards[0]).toHaveAttribute('aria-current', 'true')
    expect(cards[1]).not.toHaveAttribute('aria-current')
    expect(screen.queryByText('Pick a ticket')).toBeNull()
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets$/)
  })

  it('State is Open by default; resolved tickets show under Any', async () => {
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'a1', number: 1, subject: 'Still open sample', status: 'in_progress' }),
      ticketRow({ id: 'a2', number: 2, subject: 'Resolved sample', status: 'resolved' }),
    ]))
    renderPage()
    const state = await screen.findByRole('combobox', { name: 'State' })
    expect(state).toHaveTextContent('Open')
    expect(await screen.findByText('Still open sample')).toBeInTheDocument()
    expect(screen.queryByText('Resolved sample')).toBeNull()
    expect(listCalls()[0]).not.toContain('status=')
    fireEvent.click(state)
    fireEvent.click(await screen.findByRole('option', { name: 'Any' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/tickets?status=any'))
    expect(await screen.findByText('Resolved sample')).toBeInTheDocument()
    expect(listCalls().at(-1)).not.toContain('status=')
  })

  it("a raiser's own overdue card reads the raiser's line, not the team's instruction", async () => {
    fetchSpy.mockImplementation(serve([ticketRow({
      status: 'waiting', overdue_reason: 'no_reply', user_id: 'dev', submitted_by: 'Dev Sample', team_id: 'other',
    })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    expect(within(list).getByText('Waiting on your answer for over 5 days')).toBeInTheDocument()
    expect(within(list).queryByText('No reply in 5 days: resolve or chase')).toBeNull()
  })

  it('keeps the view pills on a phone, wrapping, never a select', async () => {
    stubViewport(390)
    renderPage()
    expect(await screen.findByRole('tablist', { name: 'Ticket views' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Ticket views' })).toBeNull()
  })
})

// One "How do I…?" for the tickets screens, on the
// working-tickets aid. Beside the list it is the list's; the ticket beside it
// does not add a second. A ticket on a screen of its own carries it.
describe('Tickets page: "How do I…?"', () => {
  it('beside the list there is exactly one, on the list screen', async () => {
    renderPage()
    await screen.findByRole('article', { name: /^Ticket #/ })
    expect(howDoIIds()).toEqual([['working-tickets']])
    expect(howDoIIds(screen.getByRole('article', { name: /^Ticket #/ }))).toEqual([])
  })

  it('on a phone, the list screen has one', async () => {
    stubViewport(390)
    renderPage()
    await screen.findByRole('tablist', { name: 'Ticket views' })
    expect(howDoIIds()).toEqual([['working-tickets']])
  })

  it('on a phone, an opened ticket is a screen of its own and has one', async () => {
    stubViewport(390)
    renderPage(basic, `/tickets/${ticketRow().id}`)
    await screen.findByRole('article', { name: /^Ticket #/ })
    expect(howDoIIds()).toEqual([['working-tickets']])
  })
})

describe('Tickets page: the drawer and /help', () => {
  it('?ask=1 opens Ask or report and leaves the address', async () => {
    const { open } = renderPage(basic, '/tickets?ask=1&category=feature_request')
    await waitFor(() => expect(open).toHaveBeenCalledWith({ category: 'feature_request' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets$/))
  })

  it('the page has its own Ask or report', async () => {
    const { open } = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Ask or report' }))
    expect(open).toHaveBeenCalled()
  })
})

describe('Tickets page: the card meta and the live count', () => {
  it('keeps each separator dot with the item after it, and cuts away the dot that starts a line', async () => {
    fetchSpy.mockImplementation(serve([ticketRow({ holder_id: 'priya', holder_name: 'Priya Sample' })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    const dots = list.querySelectorAll('span[aria-hidden="true"][data-sep].flex-none')
    // Kind, team, raiser and holder each follow a dot, in one unit.
    expect(dots.length).toBeGreaterThanOrEqual(4)
    for (const dot of dots) {
      const pair = dot.parentElement as HTMLElement
      // 10 of lead, the 3 dot, 10 of gap: every item's lead is the same 23.
      expect(pair).toHaveClass('pl-2.5', 'gap-2.5')
      expect(pair.firstElementChild).toBe(dot)
      expect(pair.textContent?.trim()).not.toBe('')
    }
    const texts = [...dots].map((d) => d.parentElement?.textContent)
    expect(texts).toEqual(expect.arrayContaining(['Referrals', 'Rosa Sample', 'Held byPriya Sample']))
    // The row is pulled 23 left inside a box that clips sideways (never a
    // scroller), so whichever item starts a line loses its lead and its dot.
    const row = list.querySelector('[data-meta]') as HTMLElement
    expect(row).toHaveClass('-ml-[1.4375rem]', 'flex-wrap')
    expect(row.className).not.toMatch(/gap-x-/)
    expect(row.parentElement).toHaveClass('overflow-x-clip')
    expect(row.parentElement?.className).not.toMatch(/overflow-(x-)?(hidden|auto|scroll)/)
  })

  it('opened by link, brings the detail panel below the top bar once, and not on a later click', async () => {
    // Scrolling the list's card into view would jump main by however far the
    // card sits down a long list, which drags the sticky detail panel's own
    // "ride to the ticket's foot" tracking with it -- the panel's head ("#2"
    // and its title) could land
    // scrolled out from under the top bar. Aligning the detail panel's own
    // wrapper to 'start' keeps its head in view regardless of the card.
    fetchSpy.mockImplementation(serve([
      ticketRow({ id: 'a1', number: 1, subject: 'First sample subject' }),
      ticketRow({ id: 'a2', number: 2, subject: 'Second sample subject' }),
    ]))
    const seen: string[] = []
    const scroll = vi.fn(function (this: HTMLElement, opts?: ScrollIntoViewOptions) {
      seen.push(`${this.hasAttribute('data-ticket-detail')}:${opts?.block}`)
    })
    Element.prototype.scrollIntoView = scroll
    try {
      renderPage(basic, '/tickets/a2')
      const list = await screen.findByRole('list', { name: 'Tickets' })
      await waitFor(() => expect(seen).toEqual(['true:start']))
      fireEvent.click(within(list).getByText('First sample subject'))
      await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/tickets\/a1$/))
      expect(seen).toEqual(['true:start'])
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('says "1 ticket." for one, "2 tickets." for two', async () => {
    renderPage()
    await screen.findByRole('list', { name: 'Tickets' })
    await waitFor(() => expect(screen.getByText('1 ticket.')).toBeInTheDocument())
    cleanup()
    fetchSpy.mockImplementation(serve([ticketRow({ id: 'a1', number: 1 }), ticketRow({ id: 'a2', number: 2 })]))
    renderPage()
    await waitFor(() => expect(screen.getByText('2 tickets.')).toBeInTheDocument())
  })
})

describe('Tickets page: layout and type', () => {
  it('draws the views as the shared folder tabs: one chosen, filed forward, wrapping, no pills', async () => {
    renderPage()
    const tablist = await screen.findByRole('tablist', { name: 'Ticket views' })
    expect(tablist).toHaveClass('tabs')
    expect(tablist.className).not.toMatch(/overflow|scroll/)
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs.length).toBeGreaterThanOrEqual(3)
    for (const tab of tabs) {
      expect(tab).toHaveClass('tab')
      expect(tab.className).not.toMatch(/rounded-(full|\[var\(--r-pill)|--glass/)
    }
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1)
    // The new count is a count badge, with its word, on the accent plate.
    const team = within(tablist).getByRole('tab', { name: /Referrals/ })
    expect(team).toHaveTextContent('2 new')
    expect(within(team).getByText('2 new').className).toContain('bg-[var(--ds-color-accent)]')
  })

  it('on a phone (under 30rem) draws the views as the shared small Select labelled View, with the counts, and no tabs', async () => {
    window.matchMedia = ((query: string) => ({
      matches: /max-width/.test(query), media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    try {
      renderPage()
      const view = await screen.findByRole('combobox', { name: 'View' })
      expect(screen.queryByRole('tablist')).toBeNull()
      expect(view).toHaveClass('input', 'input-sm')
      expect(view).toHaveTextContent('For me')
      fireEvent.click(view)
      const options = screen.getAllByRole('option').map((o) => o.textContent)
      expect(options).toEqual(expect.arrayContaining(['For me', 'Raised by me', 'Referrals (2 new)']))
    } finally {
      // @ts-expect-error the tests have no matchMedia; put it back as it was
      delete window.matchMedia
    }
  })

  it('draws the number box and the page filter as the shared small field, and State and Kind as the shared select', async () => {
    renderPage()
    const number = await screen.findByLabelText('Ticket number')
    expect(number).toHaveClass('input', 'input-sm')
    expect(screen.getByLabelText('Filter this page')).toHaveClass('input', 'input-sm')
    expect(screen.getByRole('combobox', { name: 'State' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Kind' })).toBeInTheDocument()
    // On a phone the number box grows like the filter
    // beside it, so once the two stack (125 % text) both are full width.
    const numberCell = number.closest('div.w-47\\.5') as HTMLElement
    expect(numberCell.className).toContain('max-[30rem]:flex-1')
    expect(numberCell.className).toContain('max-[30rem]:min-w-36')
  })

  it('draws a ticket row flat on the surface at radius 6, and the open one filed forward with the green cap', async () => {
    fetchSpy.mockImplementation(serve([ticketRow(), ticketRow({ id: 'second-ticket', number: 43 })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    const cards = within(list).getAllByRole('link')
    const open = cards.find((c) => c.getAttribute('aria-current') === 'true')!
    const other = cards.find((c) => c.getAttribute('aria-current') !== 'true')!
    for (const card of [open, other]) {
      expect(card.className).toContain('rounded-[var(--ds-radius-m)]')
      expect(card.className).not.toMatch(/--glass|--card|rounded-\[1\.125rem\]/)
    }
    expect(open.className).toContain('shadow-[inset_0_var(--ds-line-cap)_0_var(--ds-color-accent)]')
    expect(other.className).toContain('bg-[var(--ds-color-surface)]')
  })

  it('shows a ticket that is in progress in the ink, not a blue', async () => {
    fetchSpy.mockImplementation(serve([ticketRow({ status: 'in_progress' })]))
    renderPage()
    const list = await screen.findByRole('list', { name: 'Tickets' })
    const state = within(list).getByText('In progress')
    expect(state.className).toContain('--ds-color-ink')
    expect(state.className).not.toMatch(/k-test|blue/)
  })
})
