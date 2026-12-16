import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import type { TicketRow } from '../../lib/ticketsApi'
import { REFERRALS, TEAMS, TRIAGE, USERS, person } from './teamsFixtures'

const m = vi.hoisted(() => ({
  listUsers: vi.fn(), listTeams: vi.fn(), ticketSummary: vi.fn(),
  listChangeRequests: vi.fn(), qualityWorklists: vi.fn(), listLogs: vi.fn(), phiReview: vi.fn(),
  ticketsList: vi.fn(), trainingTours: vi.fn(),
}))
vi.mock('../../lib/api', () => ({
  api: {
    listUsers: m.listUsers, listChangeRequests: m.listChangeRequests, qualityWorklists: m.qualityWorklists,
    listLogs: m.listLogs, phiReview: m.phiReview, trainingTours: m.trainingTours,
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  },
}))
// The dashboard reads the teams (the setup item and prompts) and the ticket
// summary through teamsApi, and the open tickets through ticketsApi.
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, listTeams: m.listTeams, ticketSummary: m.ticketSummary } }
})
vi.mock('../../lib/ticketsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/ticketsApi')>()
  return { ...real, ticketsApi: { ...real.ticketsApi, list: m.ticketsList } }
})
// The link itself is HowDoI's own tests'; here only which aid this screen asks for.
vi.mock('../../components/HowDoI', () => ({
  default: ({ ids, className }: { ids: string[]; className?: string }) => (
    <span data-testid="how-do-i" data-class={className ?? ''}>{ids.join(',')}</span>
  ),
}))

const render = (ui: ReactElement) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>)

const NOW = Date.now()
const iso = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString()

function ticket(over: Partial<TicketRow>): TicketRow {
  return {
    id: 't1', number: 1, category: 'question' as TicketRow['category'], category_label: 'Question', subject: 'A question',
    status: 'open', team_id: 'team-ref', team_name: 'Referrals', team_kind: 'team', team_archived: false, user_id: null,
    submitted_by: 'Ana', raised_by_app: false, holder_id: null, holder_name: '',
    escalated_at: null, escalated_by: '', message_count: 1,
    created_at: iso(2), updated_at: iso(1), resolved_at: null, about: null, context_route: '', overdue_reason: null,
    ...over,
  }
}

/** The tour read (GET /training/tours): one person in each of the five states. */
const TOURS = {
  self_reported: true,
  people: [
    { user_id: 'u-ana', username: 'ana', display_name: 'Ana', role: 'staff', state: 'not_started', chapter: null, at: null },
    { user_id: 'u-ben', username: 'ben', display_name: 'Ben', role: 'steward', state: 'in_progress', chapter: { id: 'search', title: 'Searching' }, at: null },
    { user_id: 'u-cy', username: 'cy', display_name: 'Cy', role: 'lite', state: 'paused', chapter: { id: 'saved', title: 'Saved searches' }, at: '2026-10-13T15:00:00Z' },
    { user_id: 'u-di', username: 'di', display_name: 'Di', role: 'staff', state: 'skipped', chapter: null, at: null },
    { user_id: 'u-rosa', username: 'rosa', display_name: 'Rosa', role: 'owner', state: 'finished', chapter: null, at: '2026-10-12T15:00:00Z' },
  ],
}
beforeEach(() => {
  m.listUsers.mockResolvedValue(USERS)
  m.listTeams.mockResolvedValue(TEAMS)
  m.ticketSummary.mockResolvedValue({ for_me: 0, queues: [], triage_new: 2, overdue: 1 })
  m.listChangeRequests.mockImplementation(async (status: string) => status === 'all'
    ? [
      { status: 'Pending', created_at: iso(4), processed_at: null },
      { status: 'Approved', created_at: iso(6), processed_at: iso(2) },
    ]
    : [{ status: 'Pending', created_at: iso(4), processed_at: null }, { status: 'Pending', created_at: iso(1), processed_at: null }])
  m.qualityWorklists.mockResolvedValue({
    no_town: { total: 0, items: [] }, town_unmatched: { total: 12, items: [] }, no_insurance: { total: 0, items: [] },
    ages_to_confirm: { total: 38, to_confirm: 38, snoozed: 0, items: [] },
  })
  m.listLogs.mockResolvedValue({ total: 2, rows: [{ details: { source: 'note' } }, { details: { source: 'note' } }] })
  m.trainingTours.mockResolvedValue(TOURS)
  m.ticketsList.mockImplementation(async ({ status }: { status: string }) => status === 'open'
    ? { rows: [ticket({ id: 'a' }), ticket({ id: 'b', team_id: 'tri', team_name: 'Master triage', team_kind: 'master_triage', subject: 'The export button does nothing', overdue_reason: 'no_reply' })], total: 2 }
    : { rows: [], total: 0 })
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetModules()
  Object.values(m).forEach((f) => { if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset() })
})

async function mount(selfId?: string) {
  const { default: MasterDashboard } = await import('./MasterDashboard')
  if (!selfId) return render(<MasterDashboard />)
  // Imported after the page, so both share the module instance vi.resetModules left.
  const { AuthContext } = await import('../../auth/authContext')
  const auth = { profile: { id: selfId, username: 'rosa', display_name: 'Rosa', role: 'owner' } } as never
  return render(<AuthContext.Provider value={auth}><MasterDashboard /></AuthContext.Provider>)
}

/** The first card's to-dos: the page has drawn its first reads. */
const needs = async () => screen.findByRole('list', { name: 'Things that need you' })

describe('MasterDashboard, How do I', () => {
  it('places the one "How do I…?" on the screen, with the Master dashboard aid', async () => {
    await mount()
    await needs()
    expect(screen.getAllByTestId('how-do-i')).toHaveLength(1)
    expect(screen.getByTestId('how-do-i')).toHaveTextContent('master-dashboard')
  })

  it('puts it on its own line under the intro, 44 tall on a phone', async () => {
    await mount()
    await needs()
    const link = screen.getByTestId('how-do-i')
    expect(link.getAttribute('data-class')).toContain('max-[30rem]:min-h-11')
    // A block of its own after the intro line, not inline beside it.
    expect(link.parentElement).toHaveClass('mt-1.5')
    expect(link.parentElement!.previousElementSibling!.tagName).toBe('P')
  })
})

// "Needs you today": the review queue, Master triage and data quality, with
// the teams setup first until the clinic has a team.
describe('MasterDashboard, Needs you today', () => {
  it('lists the waiting changes with the oldest wait, opening the review queue', async () => {
    await mount()
    const item = within(await needs()).getByText('Changes waiting for review').closest('li')!
    expect(item).toHaveTextContent('2')
    expect(item).toHaveTextContent('The oldest has waited 4 days.')
    expect(within(item).getByRole('link', { name: 'Review now' })).toHaveAttribute('href', '/requests')
  })

  it('shows the new tickets in Master triage with the overdue count, naming the one overdue ticket', async () => {
    await mount()
    // "New" (not yet picked up), so it never reads against the Tickets card's open count.
    const item = within(await needs()).getByText('New tickets in Master triage').closest('li')!
    expect(item).toHaveTextContent('2')
    await waitFor(() => expect(item).toHaveTextContent('Not picked up yet. 1 ticket overdue: “The export button does nothing”.'))
    expect(within(item).getByRole('link', { name: 'Open triage' })).toHaveAttribute('href', '/tickets?view=triage')
  })

  it('shows the data-quality lists, and nothing about who has not been seen', async () => {
    await mount()
    const list = await needs()
    const quality = within(list).getByText('Offices need their ages confirmed').closest('li')!
    expect(quality).toHaveTextContent('38')
    expect(quality).toHaveTextContent('Plus 12 offices with a town not on the town list.')
    expect(within(quality).getByRole('link', { name: 'Open data quality' })).toHaveAttribute('href', '/catalog?tab=quality&list=ages_to_confirm')
    expect(within(list).queryByText(/not seen/)).not.toBeInTheDocument()
  })

  it('leads with setting teams up until the clinic has an active team of kind team', async () => {
    m.listTeams.mockResolvedValue([TRIAGE, { ...TEAMS[1] }])
    await mount()
    const item = within(await needs()).getByText('Set up your teams').closest('li')!
    expect(item).toHaveTextContent('Your people aren’t sorted into teams yet. Set up teams in five short steps.')
    expect(within(item).getByRole('link', { name: 'Set up teams' })).toHaveAttribute('href', '/master?tab=teams&setup=1')
  })

  it('drops the setup item once a team exists, and an archived one does not count', async () => {
    await mount()
    await screen.findByRole('list', { name: 'Setup prompts' })
    expect(screen.queryByText('Set up your teams')).not.toBeInTheDocument()
    cleanup()
    m.listTeams.mockResolvedValue([TRIAGE, { ...REFERRALS, archived: true }])
    await mount()
    expect(await screen.findByText('Set up your teams')).toBeInTheDocument()
  })

  it('shows the setup prompts, each opening the Teams page', async () => {
    await mount()
    const prompts = await screen.findByRole('list', { name: 'Setup prompts' })
    expect(prompts).toHaveTextContent('Site A front desk has no lead')
    expect(within(prompts).getAllByRole('link')[0].getAttribute('href')).toMatch(/^\/master\?tab=teams#/)
    // One full-width list on the to-do surface, each row with its own button.
    for (const row of within(prompts).getAllByRole('listitem')) {
      expect(within(row).getByRole('link')).toHaveClass('btn', 'btn-secondary')
    }
  })

  it('says nothing needs you when every list is clear', async () => {
    m.listChangeRequests.mockResolvedValue([])
    m.ticketSummary.mockResolvedValue({ for_me: 0, queues: [], triage_new: 0, overdue: 0 })
    m.qualityWorklists.mockResolvedValue({ no_town: { total: 0, items: [] }, town_unmatched: { total: 0, items: [] }, no_insurance: { total: 0, items: [] }, ages_to_confirm: { total: 0, to_confirm: 0, snoozed: 0, items: [] } })
    // Only the Master, on a clinic whose one team has a lead: no setup prompt either.
    m.listUsers.mockResolvedValue([USERS[0]])
    m.listTeams.mockResolvedValue([REFERRALS])
    await mount()
    expect(await screen.findByText('Nothing needs you today.')).toBeInTheDocument()
  })
})

describe('MasterDashboard, each card reads its own source', () => {
  it('sends each named read, and never /phi-review', async () => {
    await mount()
    await needs()
    await waitFor(() => expect(m.listLogs).toHaveBeenCalled())
    await waitFor(() => expect(m.trainingTours).toHaveBeenCalled())
    expect(m.listChangeRequests).toHaveBeenCalledWith('Pending')
    expect(m.listChangeRequests).toHaveBeenCalledWith('all')
    expect(m.qualityWorklists).toHaveBeenCalled()
    expect(m.listUsers).toHaveBeenCalled()
    expect(m.listTeams).toHaveBeenCalled()
    expect(m.ticketSummary).toHaveBeenCalled()
    expect(m.ticketsList).toHaveBeenCalledWith(expect.objectContaining({ view: 'all', status: 'open' }))
    expect(m.listLogs).toHaveBeenCalledWith(expect.objectContaining({ event_type: 'phi.swept', days: 30 }))
    expect(m.phiReview).not.toHaveBeenCalled()
  })

  it('draws the five cards in order, on a grid of full rows: 12, then 7 and 5, then 12 and 12', async () => {
    await mount()
    await needs()
    const regions = screen.getAllByRole('region')
    expect(regions.map((r) => r.querySelector('h3')!.textContent)).toEqual([
      'Needs you today', 'Suggested changes', 'Tickets', 'Tour', 'Account safety',
    ])
    const wide = regions.map((r) => r.className.split(/\s+/).find((c) => c.startsWith('min-[68.8125rem]:col-span-')) ?? 'col-span-12')
    expect(wide).toEqual([
      'col-span-12', 'min-[68.8125rem]:col-span-7', 'min-[68.8125rem]:col-span-5', 'col-span-12', 'col-span-12',
    ])
  })

  it('draws suggested changes, tickets and account safety', async () => {
    await mount()
    const changes = await screen.findByRole('region', { name: 'Suggested changes' })
    await waitFor(() => expect(within(changes).getByRole('img')).toHaveAccessibleName(/1 waiting now; 1 reviewed over the period/))

    const tickets = screen.getByRole('region', { name: 'Tickets' })
    await waitFor(() => expect(tickets).toHaveTextContent('2Open'))
    await waitFor(() => expect(tickets).toHaveTextContent('Open tickets by team'))
    expect(tickets).toHaveTextContent('1Overdue')

    const safety = screen.getByRole('region', { name: 'Account safety' })
    // The glyphs: a padlock here, a circled "!" on Needs you today (never a second shield).
    expect(safety.querySelector('[data-glyph="lock"]')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Needs you today' }).querySelector('[data-glyph="alert-circle"]')).not.toBeNull()
    await waitFor(() => expect(safety).toHaveTextContent('0Accounts switched off'))
    await waitFor(() => expect(safety).toHaveTextContent('2Notes removed by the patient info check'))
  })

  it('puts a plain line under the overdue figure when it has no reading yet', async () => {
    m.ticketSummary.mockResolvedValue({ for_me: 0, queues: [], triage_new: 0 })
    await mount()
    const tickets = await screen.findByRole('region', { name: 'Tickets' })
    await waitFor(() => expect(tickets).toHaveTextContent('—OverdueNot counted yet'))
  })

  it('reloads the period read when the period changes', async () => {
    await mount()
    await needs()
    expect(screen.getByText(/directory and team, last 30 days\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '90 days' }))
    await waitFor(() => expect(m.listLogs).toHaveBeenCalledWith(expect.objectContaining({ event_type: 'phi.swept', days: 90 })))
    expect(screen.getByText(/directory and team, last 90 days\./)).toBeInTheDocument()
  })
})

describe('MasterDashboard, failures', () => {
  it('says the dashboard could not load, and tries again', async () => {
    m.listUsers.mockRejectedValueOnce(new Error('down'))
    await mount()
    expect(await screen.findByText('Couldn’t load the dashboard. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/application lifetime/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(m.listUsers).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('Couldn’t load the dashboard. Try again.')).not.toBeInTheDocument())
    expect(await needs()).toBeInTheDocument()
  })

  it('leaves the rest of the page alone when the teams or tickets reads fail', async () => {
    m.listTeams.mockRejectedValue(new Error('down'))
    m.ticketSummary.mockRejectedValue(new Error('down'))
    m.ticketsList.mockRejectedValue(new Error('down'))
    await mount()
    expect(await needs()).toBeInTheDocument()
    expect(screen.queryByText('Tickets in Master triage')).not.toBeInTheDocument()
    expect(screen.queryByText('Couldn’t load the dashboard. Try again.')).not.toBeInTheDocument()
    const tickets = screen.getByRole('region', { name: 'Tickets' })
    await waitFor(() => expect(tickets).toHaveTextContent('Couldn’t load this part.'))
  })
})

describe('MasterDashboard, the tour', () => {
  it('lists every person in the five states, says the state is self-reported, and counts who has not finished', async () => {
    vi.resetModules()
    await mount('u-rosa')
    const card = (await screen.findByRole('list', { name: 'Tour progress' })).closest('section')!
    expect(within(card).getByText(/Self-reported/)).toBeInTheDocument()
    // Not finished is the first view: four of five.
    expect(card.querySelector('[data-unfinished]')).toHaveAttribute('data-unfinished', '4')
    expect(within(card).getByText(/of 5 have not finished/)).toBeInTheDocument()
    expect(within(card).getByText('Basic · Not started')).toBeInTheDocument()
    expect(within(card).getByText('Advanced · In progress at Searching')).toBeInTheDocument()
    expect(within(card).getByText(/Lite · Paused at Saved searches · 13 Oct 2026/)).toBeInTheDocument()
    expect(within(card).getByText('Basic · Skipped')).toBeInTheDocument()
    expect(within(card).queryByText(/Finished/, { selector: 'span' })).not.toBeInTheDocument()
    // The tour states only: no row carries a button.
    for (const row of within(card).getAllByRole('listitem')) expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it('filters by state, as plain words, never boxed chips', async () => {
    vi.resetModules()
    await mount('u-rosa')
    const card = (await screen.findByRole('list', { name: 'Tour progress' })).closest('section')!
    const group = within(card).getByRole('group', { name: 'Show' })
    const labels = within(group).getAllByRole('button').map((b) => b.textContent)
    expect(labels).toEqual(['Not finished 4', 'Everyone 5', 'Not started 1', 'In progress 1', 'Paused 1', 'Skipped 1', 'Finished 1'])
    for (const b of within(group).getAllByRole('button')) expect(b.className).not.toMatch(/\bchip\b/)
    fireEvent.click(within(group).getByRole('button', { name: 'Finished 1' }))
    expect(within(group).getByRole('button', { name: 'Finished 1' })).toHaveAttribute('aria-pressed', 'true')
    const rows = within(card).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Finished 12 Oct 2026')
  })

  it('lists the people two across where the full-width card has room', async () => {
    await mount()
    const list = await screen.findByRole('list', { name: 'Tour progress' })
    expect(list.className).toContain('@min-[50rem]:grid-cols-2')
  })
})

describe('MasterDashboard, setup prompt rows on a phone', () => {
  it('lets a long team name wrap inside its row: the text breaks anywhere and the list has one shrinkable column', async () => {
    vi.resetModules()
    await mount('u-rosa')
    const prompts = await screen.findByRole('list', { name: 'Setup prompts' })
    expect(prompts.className).toMatch(/grid-cols-\[minmax\(0,1fr\)\]/)
    const text = prompts.querySelector('li span.min-w-0')!
    expect(text.className).toMatch(/\[overflow-wrap:anywhere\]/)
  })
})

describe('MasterDashboard: layout details', () => {
  it('draws the period control as an equal-width grid: 4 across, 2 by 2 under 30rem', async () => {
    await mount()
    await needs()
    const seg = screen.getByRole('radiogroup', { name: 'Period' })
    expect(seg.className).toContain('grid-cols-4')
    expect(seg.className).toContain('max-[30rem]:grid-cols-2')
    expect(seg.className).toContain('max-[30rem]:w-full')
    expect(within(seg).getAllByRole('radio')).toHaveLength(4)
  })

  it('keeps a long team name out of the prompt row\'s button and the icon at the start of the text', async () => {
    const name = 'Pediatric Developmental Evaluations and Neurodevelopmental Referral Coordination'
    m.listTeams.mockResolvedValue([
      TRIAGE,
      { ...REFERRALS, name, id: 't-long', takes_tickets: false, has_lead: false, ceiling: 'staff', members: [{ ...REFERRALS.members![0], is_lead: false, can_work: false, team_role: 'Lite' }] },
    ])
    await mount()
    const prompts = await screen.findByRole('list', { name: 'Setup prompts' })
    const row = within(prompts).getByText(new RegExp(`^${name} can no longer answer tickets`)).closest('li')!
    const button = within(row).getByRole('link', { name: `Open the team: ${name}` })
    expect(button).toHaveTextContent(/^Open the team$/)
    expect(button).toHaveAttribute('title', `Open the team: ${name}`)
    // A grid of icon, then text and button, on a phone.
    expect(row.className).toContain('max-[30rem]:grid-cols-[auto_minmax(0,1fr)]')
    expect(row.firstElementChild!.tagName.toLowerCase()).toBe('svg')
    expect(button.className).toContain('max-[30rem]:col-start-2')
  })

  it('tightens the Tour filter row so seven filters never leave one alone on a line', async () => {
    await mount()
    const group = await screen.findByRole('group', { name: 'Show' })
    expect(group).toHaveClass('gap-x-2')
    // Where the card is narrower than one row of seven needs (a 1280 screen), a 4 and 3 grid, not six and one.
    expect(group.className).toContain('@min-[24rem]:@max-[36rem]:grid-cols-4')
    expect(within(group).getAllByRole('button')).toHaveLength(7)
  })

  it('uses no tag color outside tags: no blue or violet in the dashboard', async () => {
    const { container } = await mount('u-rosa')
    await needs()
    await screen.findByRole('list', { name: 'Setup prompts' })
    expect(container.innerHTML).not.toMatch(/--k-(test|serv|proc|cond|sub)/)
  })
})

describe('MasterDashboard on a phone: greeting, buttons, card links and bars', () => {
  it('draws the greeting a step under the page title: 22 on a phone, where the title is 26', async () => {
    await mount()
    const greeting = await screen.findByRole('heading', { level: 2, name: /^Good (morning|afternoon|evening)/ })
    expect(greeting.className).toContain('text-[length:var(--fs-26)]')
    expect(greeting.className).toContain('max-[47.5rem]:text-[length:var(--fs-22)]')
  })

  it('leaves a to-do button no phone height of its own, so the shared rule gives the primary 48 and the others 44', async () => {
    await mount()
    const link = within(await screen.findByRole('list', { name: 'Things that need you' })).getByRole('link', { name: 'Review now' })
    expect(link.className).toContain('btn-primary')
    expect(link.className).not.toContain('max-[30rem]:min-h-11')
    expect(link.className).toContain('min-[30.0625rem]:min-h-8.5')
    expect(link.className).not.toMatch(/(^|\s)min-h-8\.5/)
  })

  it('keeps a card link at the end of the heading line on a phone, the title wrapping instead', async () => {
    await mount()
    const card = await screen.findByRole('region', { name: 'Suggested changes' })
    const head = card.querySelector('h3')!.parentElement!
    expect(head.className).toContain('max-[30rem]:flex-nowrap')
    expect(card.querySelector('h3')!.className).toContain('min-w-0')
    const more = within(card).getByRole('link', { name: /Updates and data/ })
    expect(head).toContainElement(more)
    expect(more.className).toContain('shrink-0')
  })

  it('keeps the Tickets card\'s team bars at the normal rhythm, not spread over the row', async () => {
    await mount()
    const bars = await screen.findByLabelText('Open tickets by team')
    expect(bars.className).not.toContain('content-between')
    expect(bars.className).not.toContain('flex-1')
    expect(bars.className).toContain('gap-2.5')
  })

  // One people total: the Tour leaves a switched-off account out of its
  // counts, filters and list, and Account safety counts it as switched off.
  it('leaves a switched-off account out of the tour and counts it under account safety', async () => {
    vi.resetModules()
    const off = person('u-off', 'Offa', 'staff', { disabled_at: iso(3) })
    const everyone = [...USERS, off]
    m.listUsers.mockResolvedValue(everyone)
    m.trainingTours.mockResolvedValue({
      self_reported: true,
      people: everyone.map((u, i) => ({
        user_id: u.id, username: u.username, display_name: u.display_name, role: u.role,
        state: i === 0 ? 'finished' : 'not_started', chapter: null, at: null,
      })),
    })
    await mount('u-maureen')
    const total = USERS.length
    // Tour card: every count and filter says 7, never 8, and the list leaves her out.
    const tour = (await screen.findByRole('list', { name: 'Tour progress' })).closest('section')!
    expect(tour).toHaveTextContent(new RegExp(`of ${total} have not finished`))
    const group = within(tour).getByRole('group', { name: 'Show' })
    expect(within(group).getByRole('button', { name: `Everyone ${total}` })).toBeInTheDocument()
    expect(within(tour).queryByText(/Offa/)).not.toBeInTheDocument()
    expect(within(tour).queryByText(/switched off/)).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Account safety' })).toHaveTextContent('1Account switched off')
  })
})
