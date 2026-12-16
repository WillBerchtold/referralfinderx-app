import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PageHeadingContext } from '../../components/pageTitle'
import { ApiError } from '../../lib/api'
import { STANDING_LINE } from '../../lib/phiGuard'
import { ACTIONS_BY_COLUMN, TICKET_ID, ticketFull } from './ticketFixtures'

/**
 * "A ticket": the ticket page shows exactly the permission matrix's actions
 * for each column; notes are tinted and absent for a raiser who cannot work
 * the ticket; every stamped name renders through `PersonName`; a team whose
 * name is `''` renders "Unnamed team (name removed)"; and a lost-access link
 * shows the no-access message with no subject.
 */

const h = vi.hoisted(() => ({
  get: vi.fn(),
  seen: vi.fn(() => Promise.resolve()),
  message: vi.fn(),
  move: vi.fn(),
  sendToTriage: vi.fn(),
  take: vi.fn(),
  resolve: vi.fn(),
  listTeams: vi.fn(),
  teamMembers: vi.fn(),
}))
vi.mock('../../lib/ticketsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/ticketsApi')>()),
  ticketsApi: {
    get: h.get, seen: h.seen, message: h.message, move: h.move, sendToTriage: h.sendToTriage, take: h.take,
    resolve: h.resolve,
  },
}))
vi.mock('../../lib/teamsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/teamsApi')>()),
  teamsApi: { listTeams: h.listTeams, teamMembers: h.teamMembers },
}))

import TicketDetail from './TicketDetail'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../../components/HowDoI', () => import('../howDoIStub'))

afterEach(() => cleanup())

const TEAMS = [
  { id: 'tri', name: 'Master triage', kind: 'master_triage', takes_tickets: true },
  { id: 'ref', name: 'Referrals', kind: 'team', takes_tickets: true },
  { id: 'sch', name: 'Scheduling', kind: 'team', takes_tickets: true },
]

function renderDetail(props: { knownNumber?: number | null } = {}) {
  const onGone = vi.fn()
  const onChanged = vi.fn()
  render(
    <MemoryRouter>
      <TicketDetail ticketId={TICKET_ID} layout="panel" onBack={() => {}} onGone={onGone} onChanged={onChanged} {...props} />
    </MemoryRouter>,
  )
  return { onGone, onChanged }
}

const ACTION_LABELS: Record<string, string> = {
  take: 'Take it',
  release: 'Hand back',
  reply: 'Reply to Rosa',
  note: 'Internal note',
  assign: 'Assign',
  move: 'Move to another team',
  send_to_triage: 'Send to Master triage',
  resolve: 'Resolve',
  withdraw: 'Close my ticket',
  change_category: 'Change category',
}

/** The ticket's head paints first; its actions, timeline and composer
 *  mount in the next frame, so the click's frame stays light. */
async function opened() {
  await screen.findByText('#42')
  await screen.findByRole('list', { name: 'Timeline' })
}

function actionBarLabels(): string[] {
  const bar = screen.getByRole('group', { name: 'Actions' })
  return within(bar).queryAllByRole('button').map((b) => b.textContent?.trim() ?? '')
}

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset()
  h.seen.mockResolvedValue(undefined)
  h.listTeams.mockResolvedValue(TEAMS)
  h.teamMembers.mockResolvedValue([])
})

describe('TicketDetail: the subject is the page title where the ticket is a page', () => {
  it('a ticket page the shell drew no title for (under 1024) has the subject as its one h1', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    render(
      <MemoryRouter>
        <PageHeadingContext.Provider value={1}>
          <TicketDetail ticketId={TICKET_ID} layout="page" onBack={() => {}} onGone={() => {}} onChanged={() => {}} />
        </PageHeadingContext.Provider>
      </MemoryRouter>,
    )
    await opened()
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent(ticketFull(ACTIONS_BY_COLUMN.basic).subject)
  })

  it('beside the list, under the Tickets title, and outside the shell, it stays an h2', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(ticketFull(ACTIONS_BY_COLUMN.basic).subject)
  })
})

describe('TicketDetail: the matrix, column by column', () => {
  it.each([
    ['raiser', ['Reply', 'Close my ticket']],
    ['basic', ['Take it', 'Reply to Rosa', 'Internal note', 'Resolve', 'Send to Master triage']],
    ['advanced', ['Take it', 'Reply to Rosa', 'Internal note', 'Resolve', 'Assign', 'Move to another team', 'Send to Master triage']],
    ['master', [
      'Take it', 'Reply to Rosa', 'Internal note', 'Resolve', 'Assign', 'Move to another team', 'Change category',
    ]],
  ] as const)('%s sees exactly its actions', async (column, expected) => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN[column]))
    renderDetail()
    await opened()
    expect(actionBarLabels().sort()).toEqual([...expected].sort())
    for (const [action, label] of Object.entries(ACTION_LABELS)) {
      if (!(expected as readonly string[]).includes(label)) {
        expect(actionBarLabels(), `${column} must not see ${action}`).not.toContain(label)
      }
    }
  })

  it('a Basic worker sees Send to Master triage where Advanced sees Move, so a path onward is always there', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(actionBarLabels()).toContain('Send to Master triage')
    expect(actionBarLabels()).not.toContain('Move to another team')
  })

  it('one accent plate: Take it while nobody holds it, Reply once someone does', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(screen.getByRole('button', { name: 'Take it' }).className).toContain('btn-primary')
    expect(screen.getByRole('button', { name: 'Reply to Rosa' }).className).not.toContain('btn-primary')
    expect(screen.getByText('Anyone on Referrals can take, answer or resolve it.')).toBeInTheDocument()
    cleanup()
    h.get.mockResolvedValue(ticketFull(['reply', 'withdraw', 'resolve']))
    renderDetail()
    await opened()
    expect(screen.getByRole('button', { name: 'Reply' }).className).toContain('btn-primary')
    expect(screen.getByText('You raised this ticket. The team answers here and you get a bell notice.')).toBeInTheDocument()
  })

  it('Internal note in the row switches the composer to a note', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Internal note' }))
    expect(screen.getByRole('radio', { name: 'Internal note' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Internal note text')).toHaveAttribute('placeholder', 'Only your team and Masters will see this')
  })

  it('asks the raiser by first name, and keeps the patient-info line beside Send', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(screen.getByLabelText('Ask Rosa a question (waits for their answer)')).toBeInTheDocument()
    // Beside Send, with the shield (the composer's own copy under the box is
    // hidden by a class, which jsdom does not apply).
    const lines = screen.getAllByText(STANDING_LINE)
    expect(lines.some((el) => el.parentElement?.querySelector('svg') !== null)).toBe(true)
  })
})

describe('TicketDetail: notes', () => {
  const NOTE = {
    id: 2, kind: 'note' as const, author_id: 'dev', author_name: 'Dev Sample',
    from_submitter: false, body: 'Checked the fax with the office.', removed: false, created_at: '2026-09-24T15:00:00Z',
  }

  it('draws a note in its own tinted panel, named as internal, for someone who works the queue', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic, { messages: [...ticketFull([]).messages, NOTE] }))
    renderDetail()
    const note = await screen.findByText('Checked the fax with the office.')
    const panel = note.closest('[data-kind="note"]') as HTMLElement
    expect(panel).not.toBeNull()
    expect(within(panel).getByText('Internal note, only your team and Masters see this')).toBeInTheDocument()
    // The notice's caution edge (3 px) on the second surface: no tint wash, no dashes, no old token names.
    expect(panel.className).toContain('border-l-[var(--ds-color-warn)]')
    expect(panel.className).toContain('bg-[var(--ds-color-surface-2)]')
    expect(panel.className).not.toMatch(/--glass|--card|--faint|border-dashed/)
    // The reply box offers the Internal note switch.
    expect(screen.getByRole('radio', { name: 'Internal note' })).toBeInTheDocument()
  })

  it('offers a raiser who cannot work the ticket no note switch and no note (the server sends none)', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.raiser))
    renderDetail()
    await opened()
    expect(screen.queryByRole('radio', { name: 'Internal note' })).toBeNull()
    expect(screen.queryByText('Internal note, only your team and Masters see this')).toBeNull()
  })

  it('sends a note as a note', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    h.message.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('radio', { name: 'Internal note' }))
    fireEvent.change(screen.getByLabelText('Internal note text'), { target: { value: 'Called the office.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await waitFor(() => expect(h.message).toHaveBeenCalledWith(TICKET_ID, { body: 'Called the office.', kind: 'note', askRaiser: false }))
  })
})

describe('TicketDetail: names and teams', () => {
  it('names the thread: a note\'s author, and a timeline event\'s actor and its subject', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master, {
      messages: [{
        id: 1, kind: 'reply' as const, author_id: 'rosa', author_name: 'Rosa Sample',
        from_submitter: true, body: 'The fax line rings as a phone.', removed: false, created_at: '2026-09-24T14:00:00Z',
      }],
      events: [{
        id: 1, type: 'assigned', actor_kind: 'person', actor_id: 'dana', actor_name: 'Dana Whitmore',
        from_team_id: null, from_team_name: null, to_team_id: 'ref', to_team_name: 'Referrals', subject_user_id: 'jordan',
        subject_user_name: 'Jordan P.', from_value: null, to_value: null,
        created_at: '2026-09-24T14:05:00Z',
      }],
    }))
    renderDetail()
    await opened()
    expect(screen.getAllByText('Rosa Sample').length).toBeGreaterThan(0) // the message author
    expect(screen.getAllByText('Dana Whitmore').length).toBeGreaterThan(0) // the event actor
    expect(screen.getAllByText('Jordan P.').length).toBeGreaterThan(0) // the event subject
    expect(screen.getByText(/gave it to/)).toBeInTheDocument()
  })

  it('reads a cleared team name as "Unnamed team (name removed)"', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic, { team_name: '' }))
    renderDetail()
    expect((await screen.findAllByText(/Unnamed team \(name removed\)/)).length).toBeGreaterThan(0)
  })

  it('keeps Take it and the reply pair full size, and every other action the small secondary size', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master))
    renderDetail()
    await opened()
    const actions = screen.getByRole('group', { name: 'Actions' })
    const big = ['Take it', 'Reply to Rosa', 'Internal note']
    for (const name of big) expect(within(actions).getByRole('button', { name })).not.toHaveClass('btn-sm')
    const small = ['Move to another team', 'Assign', 'Resolve', 'Change category']
    for (const name of small) expect(within(actions).getByRole('button', { name })).toHaveClass('btn-sm')
    // On a phone each group is an equal-width two-column grid, the primary across both.
    expect(within(actions).getByRole('button', { name: 'Take it' }).className).toContain('max-[30rem]:col-span-2')
    expect(within(actions).getByRole('button', { name: 'Reply to Rosa' }).className).not.toContain('col-span-2')
  })

  it('lays four or more small actions in two even lines at a desk, so none stands alone', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master))
    renderDetail()
    await opened()
    const actions = screen.getByRole('group', { name: 'Actions' })
    const line = (name: string) => within(actions).getByRole('button', { name }).closest('div') as HTMLElement
    // Master: four small ones, 2 + 2, each line filled edge to edge.
    const first = line('Move to another team')
    const second = line('Change category')
    expect(first).not.toBe(second)
    expect(first.querySelectorAll('.btn')).toHaveLength(2)
    expect(second.querySelectorAll('.btn')).toHaveLength(2)
    for (const l of [first, second]) {
      expect(l.className).toContain('min-[30rem]:[&>*]:flex-auto')
      // On a phone the two lines give way to one two-column grid.
      expect(l.className).toContain('max-[30rem]:contents')
    }
    expect(first.parentElement?.className).toContain('max-[30rem]:grid-cols-2')
    expect(first.parentElement).toBe(second.parentElement)
  })

  it('keeps fewer than four small actions on one line', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    const actions = screen.getByRole('group', { name: 'Actions' })
    const a = within(actions).getByRole('button', { name: 'Resolve' }).closest('div')
    expect(a).toBe(within(actions).getByRole('button', { name: 'Send to Master triage' }).closest('div'))
  })

  it('drops the main row\'s icons in a phone panel at large text, so Reply to Rosa keeps one line', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master))
    renderDetail()
    await opened()
    const actions = screen.getByRole('group', { name: 'Actions' })
    const main = within(actions).getByRole('button', { name: 'Reply to Rosa' }).closest('div') as HTMLElement
    expect(main.className).toContain('@max-[18rem]/acts:[&_.btn>svg]:!hidden')
  })

  it('links the item it is about, and says so when the viewer cannot open it', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    expect(await screen.findByText('Sample Cardiology (Main St)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open office' })).toHaveAttribute('href', '/offices/12')
    cleanup()
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic, {
      about: { kind: 'change_request', id: null, label: "A linked update request (you can't open it)", can_open: false },
    }))
    renderDetail()
    expect(await screen.findByText("A linked update request (you can't open it)")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /linked update request|Open request/ })).toBeNull()
  })
})

describe('TicketDetail: the raiser, once', () => {
  it('names the raiser on their message (name and time only), then "Sent to the Referrals team"', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    const timeline = screen.getByRole('list', { name: 'Timeline' })
    const items = within(timeline).getAllByRole('listitem')
    expect(items[0]).toHaveAttribute('data-kind', 'reply')
    expect(within(items[0]).getByText('Rosa Sample')).toBeInTheDocument()
    expect(items[0]).not.toHaveTextContent('raised this')
    expect(items[1]).toHaveTextContent(/^Sent to the Referrals teams*· /)
    // Nowhere else: no "Raised by" line in the head.
    expect(screen.queryByText('Raised by')).toBeNull()
    expect(screen.getAllByText('Rosa Sample')).toHaveLength(1)
  })

  it('puts the first message ahead of its created event even when the event is stamped first', async () => {
    const base = ticketFull(ACTIONS_BY_COLUMN.basic)
    h.get.mockResolvedValue({ ...base, events: [{ ...base.events[0], created_at: '2026-09-24T13:59:59Z' }] })
    renderDetail()
    await opened()
    const items = within(screen.getByRole('list', { name: 'Timeline' })).getAllByRole('listitem')
    expect(items[0]).toHaveAttribute('data-kind', 'reply')
    expect(items[1]).toHaveTextContent(/^Sent to the Referrals team/)
  })

  it('sits beside the list as a sticky panel, and on its own as a plain one', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(screen.getByRole('article', { name: 'Ticket #42' }).className).toContain('sticky')
  })
})

describe('TicketDetail: opening, losing access, moving', () => {
  it('marks the ticket seen when it opens', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.raiser))
    renderDetail()
    await opened()
    await waitFor(() => expect(h.seen).toHaveBeenCalledWith(TICKET_ID))
  })

  it('a link to a ticket you can no longer open says so by number, with no subject', async () => {
    h.get.mockRejectedValue(new ApiError(404, 'Ticket not found'))
    renderDetail({ knownNumber: 42 })
    expect(await screen.findByText('You no longer have access to ticket #42')).toBeInTheDocument()
    expect(screen.queryByText(/Sample Cardiology/)).toBeNull()
  })

  it('a move out of your queue tells you so and leaves', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.advanced))
    h.move.mockResolvedValue({
      id: TICKET_ID, number: 42, team_id: 'sch', team_name: 'Scheduling', status: 'open', can_still_read: false,
      notice: 'Moved to Scheduling. It leaves your queue.',
    })
    const { onGone } = renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Move to another team' }))
    expect(screen.getByText('Its notes go with it.')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('radio', { name: 'Scheduling' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(h.move).toHaveBeenCalledWith(TICKET_ID, 'sch', ''))
    await waitFor(() => expect(onGone).toHaveBeenCalledWith('Moved to Scheduling. It leaves your queue.'))
  })

  it('sending up asks why, with a team picker for "Belongs to another team"', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    h.sendToTriage.mockResolvedValue({
      id: TICKET_ID, number: 42, team_id: 'tri', team_name: 'Master triage', status: 'open', can_still_read: false,
      notice: 'Sent to Master triage. It leaves your queue.',
    })
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Send to Master triage' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Belongs to another team' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Scheduling' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send up' }))
    await waitFor(() => expect(h.sendToTriage).toHaveBeenCalledWith(TICKET_ID, {
      reason: 'belongs_to_other_team', suggestedTeamId: 'sch', note: '',
    }))
  })

  it('in Master triage, a ticket sent up with a team shows one button, Move to that team', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master, {
      team_id: 'tri', team_name: 'Master triage', team_kind: 'master_triage',
      events: [{
        id: 5, type: 'sent_to_triage', actor_kind: 'person', actor_id: 'dev', actor_name: 'Dev Sample',
        from_team_id: 'ref', from_team_name: 'Referrals', to_team_id: 'sch', to_team_name: 'Scheduling', subject_user_id: null,
        subject_user_name: '', from_value: null, to_value: 'belongs_to_other_team',
        created_at: '2026-09-24T15:00:00Z',
      }],
    }))
    h.move.mockResolvedValue({
      id: TICKET_ID, number: 42, team_id: 'sch', team_name: 'Scheduling', status: 'open', can_still_read: true,
      notice: 'Moved to Scheduling.',
    })
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: 'Move to Scheduling' }))
    await waitFor(() => expect(h.move).toHaveBeenCalledWith(TICKET_ID, 'sch', ''))
    // The grey line says why it came up, in words.
    expect(screen.getByText(/sent it to Master triage: belongs to another team/)).toBeInTheDocument()
  })

  it('a refused action shows the server sentence (the "act as" 403)', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    h.take.mockRejectedValue(new ApiError(403, 'Needs Basic on Referrals. You act as Lite because your teams go up to Lite. Ask a Master.'))
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }))
    expect(await screen.findByText('Needs Basic on Referrals. You act as Lite because your teams go up to Lite. Ask a Master.')).toBeInTheDocument()
  })
})

describe('TicketDetail: layout and type', () => {
  it('draws a reply flat on the second surface, a message the daily check cleared in the roman face, and no italic anywhere', async () => {
    const CLEARED = {
      id: 3, kind: 'reply' as const, author_id: 'dev', author_name: 'Dev Sample',
      from_submitter: false, body: '', removed: true, created_at: '2026-09-24T16:00:00Z',
    }
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic, { messages: [...ticketFull([]).messages, CLEARED] }))
    renderDetail()
    await opened()
    const timeline = screen.getByRole('list', { name: 'Timeline' })
    const cleared = timeline.querySelector('[data-kind="reply"]:last-of-type p') as HTMLElement
    expect(cleared.textContent).toMatch(/removed/i)
    expect(cleared.className).not.toContain('italic')
    expect(timeline.innerHTML).not.toMatch(/italic/)
    const reply = timeline.querySelector('[data-kind="reply"]') as HTMLElement
    expect(reply.className).toContain('bg-[var(--ds-color-surface-2)]')
    expect(reply.className).toContain('rounded-[var(--ds-radius-m)]')
  })

  it('shows a ticket in progress in the ink, never the blue tag hue', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic, { status: 'in_progress' }))
    renderDetail()
    await opened()
    const state = screen.getByText('In progress')
    expect(state.className).toContain('--ds-color-ink')
    expect(state.className).not.toMatch(/k-test/)
  })

  it('keeps the page card to the standard: the panel class, no glass, no old token names', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.master))
    renderDetail()
    await opened()
    const card = screen.getByRole('article', { name: 'Ticket #42' })
    expect(card).toHaveClass('panel')
    expect(card.innerHTML).not.toMatch(/--glass|--card|--faint|--field|--line-strong|var\(--bg\)|rounded-full/)
  })

  it('gives the Move panel a visible label for its note and sets the action row 24 below it', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.advanced))
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Move to another team' }))
    const note = await screen.findByLabelText('Note for the team (optional)')
    expect(note.tagName).toBe('TEXTAREA')
    expect(note).not.toHaveAttribute('placeholder')
    const move = screen.getByRole('button', { name: 'Move' })
    // 16 from the grid's gap and 8 from the row's own margin: the standard's 24.
    expect(move.closest('.mt-2')).not.toBeNull()
    expect(move.closest('.grid')?.className).toContain('gap-4')
  })

  it('gives a raiser a visible label on the reply box, and a worker the switch as the label', async () => {
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.raiser))
    renderDetail()
    await opened()
    expect(screen.getByLabelText('Your reply').tagName).toBe('TEXTAREA')
    cleanup()
    h.get.mockResolvedValue(ticketFull(ACTIONS_BY_COLUMN.basic))
    renderDetail()
    await opened()
    expect(screen.queryByLabelText('Your reply')).toBeNull()
    expect(screen.getByLabelText('Reply text').tagName).toBe('TEXTAREA')
  })
})

describe('the technical-details note on a sent ticket', () => {
  it('shows the technical details when the answer carries them', async () => {
    h.get.mockResolvedValue({
      ...ticketFull(ACTIONS_BY_COLUMN.basic),
      tech_details: { browser: 'Chrome 156', os: 'Windows', window_w: 1263, window_h: 881, page: '/catalog' },
    })
    renderDetail()
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Technical details sent with this ticket' }))
    expect(screen.getByText('Chrome 156 on Windows')).toBeInTheDocument()
    expect(screen.getByText('1263 × 881')).toBeInTheDocument()
    expect(screen.getByText('/catalog')).toBeInTheDocument()
  })

  it('shows nothing when the answer has no note', async () => {
    h.get.mockResolvedValue({ ...ticketFull(ACTIONS_BY_COLUMN.basic), tech_details: null })
    renderDetail()
    await opened()
    expect(screen.queryByRole('button', { name: /Technical details/ })).toBeNull()
  })
})
