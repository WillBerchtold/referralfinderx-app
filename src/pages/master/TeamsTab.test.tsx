import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TicketRouteRow } from '../../lib/teamsApi'
import { TEAMS, USERS } from './teamsFixtures'

/**
 * "Master Settings > Teams": one card
 * per team (name, ceiling pill, leads, people counted by what they work as,
 * open tickets, what it receives, a red chip when no one can answer), the
 * fixed Master triage card, the people view, where tickets go, the setup
 * prompts, and the ceiling and archive dialogs.
 */

const h = vi.hoisted(() => ({
  listTeams: vi.fn(), listRoutes: vi.fn(), createTeam: vi.fn(), updateTeam: vi.fn(), putMember: vi.fn(),
  removeMember: vi.fn(), putRoutes: vi.fn(), ceilingPreview: vi.fn(), archiveTeam: vi.fn(), listUsers: vi.fn(),
}))
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return {
    ...real,
    teamsApi: {
      ...real.teamsApi,
      listTeams: h.listTeams, listRoutes: h.listRoutes, createTeam: h.createTeam, updateTeam: h.updateTeam,
      putMember: h.putMember, removeMember: h.removeMember, putRoutes: h.putRoutes,
      ceilingPreview: h.ceilingPreview, archiveTeam: h.archiveTeam,
    },
  }
})
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, api: { listUsers: h.listUsers } }
})
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))

import TeamsTab from './TeamsTab'

const ROUTES: TicketRouteRow[] = [
  { category: 'data_problem', team_id: 't-ref', team_name: 'Referrals', locked: false, to_masters: false },
  { category: 'question', team_id: 't-all', team_name: 'All staff', locked: false, to_masters: false },
  { category: 'access', team_id: 't-triage', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'bug', team_id: 't-triage', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'feature_request', team_id: 't-triage', team_name: 'Master triage', locked: true, to_masters: true },
]

beforeEach(() => {
  h.listTeams.mockResolvedValue(TEAMS)
  h.listRoutes.mockResolvedValue(ROUTES)
  h.listUsers.mockResolvedValue(USERS)
})
afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
  Object.values(h).forEach((fn) => fn.mockReset())
})

async function renderTab(url = '/master?tab=teams') {
  render(<MemoryRouter initialEntries={[url]}><TeamsTab /></MemoryRouter>)
  return screen.findByRole('region', { name: 'Referrals' })
}

describe('team cards', () => {
  it('shows the ceiling, the people by what they work as, leads, open tickets and what it receives', async () => {
    const card = await renderTab()
    expect(card).toHaveTextContent('Up to Advanced')
    expect(card).toHaveTextContent('1 Advanced · 1 Basic')
    expect(card).toHaveTextContent('Leads: Ana')
    expect(card).toHaveTextContent('3 open tickets')
    expect(card).toHaveTextContent('Receives: Wrong or missing directory info')
    expect(within(card).queryByText('No one here can work tickets')).not.toBeInTheDocument()
  })

  it('puts a red chip on a team no one can answer', async () => {
    await renderTab()
    const siteB = screen.getByRole('region', { name: 'Site B front desk' })
    expect(within(siteB).getByText('No one here can work tickets')).toBeInTheDocument()
    expect(siteB).toHaveTextContent('Up to Lite')
    expect(siteB).toHaveTextContent('No lead')
  })

  it('keeps the Master triage card fixed, with its locked kinds', async () => {
    await renderTab()
    const triage = screen.getByRole('region', { name: 'Master triage' })
    expect(triage).toHaveTextContent("Its workers are the clinic's Masters.")
    expect(triage).toHaveTextContent("Always receives: Can't get in or needs different access, Something in the app is broken, Ideas for the app")
    expect(within(triage).queryByRole('button', { name: /Archive/ })).not.toBeInTheDocument()
    expect(within(triage).queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('shows the setup prompts on the page', async () => {
    await renderTab()
    expect(screen.getByRole('list', { name: 'Setup prompts' })).toHaveTextContent('All staff still receives Questions')
  })

  it('ends each prompt with a period, as the dashboard does', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Setup prompts' })
    for (const p of Array.from(list.querySelectorAll('li > div > p'))) expect(p.textContent).toMatch(/\.$/)
    expect(list).toHaveTextContent('All staff still receives Questions.')
  })

  it('lets each team card be only as tall as its content, so a short card leaves no empty space under it', async () => {
    await renderTab()
    const grid = screen.getByRole('region', { name: 'Master triage' }).parentElement!
    expect(grid).toHaveClass('grid', 'items-start', 'lg:grid-cols-2')
    expect(grid).not.toHaveClass('items-stretch')
    expect(grid).toContainElement(screen.getByRole('region', { name: 'Referrals' }))
  })

  it('opens the ceiling dialog when a ceiling is changed', async () => {
    h.ceilingPreview.mockResolvedValue({
      team_id: 't-sa', team_name: 'Site A front desk', from_ceiling: 'staff', to_ceiling: 'lite', people: [], leads_lost: [],
      held_tickets: [], open_tickets: 0, routes: [], needs_destination: false, preview_token: 'p',
    })
    await renderTab()
    const siteA = screen.getByRole('region', { name: 'Site A front desk' })
    fireEvent.click(within(siteA).getByRole('combobox', { name: 'Site A front desk access level' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Lite' }))
    expect(await screen.findByRole('dialog', { name: 'Lower Site A front desk from Basic to Lite?' })).toBeInTheDocument()
    expect(h.ceilingPreview).toHaveBeenCalledWith('t-sa', 'lite')
  })

  it('opens the archive dialog from a team card', async () => {
    await renderTab()
    const siteB = screen.getByRole('region', { name: 'Site B front desk' })
    // Archiving deletes nothing, so Archive carries no trash glyph.
    expect(within(siteB).getByRole('button', { name: 'Archive' }).querySelector('svg')).toBeNull()
    fireEvent.click(within(siteB).getByRole('button', { name: 'Archive' }))
    expect(screen.getByRole('dialog', { name: 'Archive Site B front desk?' })).toBeInTheDocument()
  })
})

describe('people on a team', () => {
  it('marks a lead and places a person, through PUT /teams/{id}/members/{user_id}', async () => {
    h.putMember.mockResolvedValue({})
    const card = await renderTab()
    fireEvent.click(within(card).getByRole('checkbox', { name: 'Dev leads Referrals' }))
    await waitFor(() => expect(h.putMember).toHaveBeenCalledWith('t-ref', 'u-dev', true))

    const siteA = screen.getByRole('region', { name: 'Site A front desk' })
    fireEvent.click(within(siteA).getByRole('combobox', { name: 'Add a person to Site A front desk' }))
    const options = await screen.findAllByRole('option')
    // People already on it are not offered; a Master may join (to lead it)
    // and says so.
    expect(options.map((o) => o.textContent)).not.toContain('Luis')
    expect(options.map((o) => o.textContent)).toContain('Maureen (Master)')
    fireEvent.click(options.find((o) => o.textContent === 'Dev')!)
    fireEvent.click(within(siteA).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(h.putMember).toHaveBeenCalledWith('t-sa', 'u-dev', false))
  })

  it('removes a person after a confirm', async () => {
    h.removeMember.mockResolvedValue(undefined)
    const card = await renderTab()
    fireEvent.click(within(card).getByRole('button', { name: 'Remove Dev from Referrals' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Yes' }))
    await waitFor(() => expect(h.removeMember).toHaveBeenCalledWith('t-ref', 'u-dev'))
  })
})

describe('creating a team', () => {
  it('sends the name, the description and the ceiling', async () => {
    h.createTeam.mockResolvedValue({ ...TEAMS[2], id: 't-new', name: 'Scheduling' })
    await renderTab()
    const form = screen.getByRole('form', { name: 'Create a team' })
    fireEvent.change(within(form).getByLabelText('Team name'), { target: { value: '  Scheduling ' } })
    fireEvent.click(within(form).getByRole('radio', { name: /^Basic: also answers tickets and suggests updates/ }))
    fireEvent.click(within(form).getByRole('button', { name: 'Create team' }))
    await waitFor(() => expect(h.createTeam).toHaveBeenCalledWith({ name: 'Scheduling', description: '', ceiling: 'staff' }))
  })

  it('refuses patient information in the browser and sends nothing', async () => {
    await renderTab()
    const form = screen.getByRole('form', { name: 'Create a team' })
    fireEvent.change(within(form).getByLabelText('Team name'), { target: { value: 'SSN 123-45-6789' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Create team' }))
    expect(await within(form).findByText(/^Not saved\./)).toBeInTheDocument()
    expect(h.createTeam).not.toHaveBeenCalled()
  })
})

describe('where tickets go', () => {
  it('routes a routed kind to a team that can answer, and never offers one that cannot', async () => {
    h.putRoutes.mockResolvedValue(ROUTES)
    await renderTab()
    const routes = screen.getByRole('region', { name: 'Where tickets go' })
    expect(routes).toHaveTextContent("Goes to your clinic's Masters")
    fireEvent.click(within(routes).getByRole('combobox', { name: 'Questions go to' }))
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).not.toContain('Site B front desk')
    fireEvent.click(options.find((o) => o.textContent === 'Referrals')!)
    fireEvent.click(within(routes).getByRole('button', { name: 'Save where tickets go' }))
    await waitFor(() => expect(h.putRoutes).toHaveBeenCalledWith({ question: 't-ref' }))
  })
})

describe('the people view', () => {
  it('lists each person with their teams and what they work as', async () => {
    await renderTab()
    const people = screen.getByRole('region', { name: 'People' })
    const nia = within(people).getByRole('listitem', { name: 'Nia' })
    expect(nia).toHaveTextContent('No team')
    expect(nia).toHaveTextContent('Basic · works as Lite')
    const ben = within(people).getByRole('listitem', { name: 'Ben' })
    expect(ben).toHaveTextContent('All staff')
    expect(within(people).queryByRole('listitem', { name: 'Maureen' })).toHaveTextContent('Master')
  })

  // A name cut to one
  // line says itself on hover; the teams take their own line when the row is
  // narrow, so the "No team" pill never sits past it.
  it('cuts a long name with its whole text on hover, and lets the teams wrap to their own line', async () => {
    await renderTab()
    const people = screen.getByRole('region', { name: 'People' })
    const nia = within(people).getByRole('listitem', { name: 'Nia' })
    expect(nia.className).toContain('flex-wrap')
    const name = within(nia).getByText('Nia')
    expect(name).toHaveClass('truncate')
    expect(name).toHaveAttribute('title', 'Nia')
    const teams = within(nia).getByText('No team').closest('span.flex') as HTMLElement
    expect(teams.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_8rem]', 'flex-wrap']))
  })

  // The row is an ActionRow (the role drops under, at the
  // right), and on a phone, with no hover, the name wraps instead of "...".
  it('is an ActionRow: name and teams on the text side, the role on the actions side; the name wraps on a phone', async () => {
    await renderTab()
    const people = screen.getByRole('region', { name: 'People' })
    const nia = within(people).getByRole('listitem', { name: 'Nia' })
    const [text, actions] = Array.from(nia.children) as HTMLElement[]
    expect(nia.children).toHaveLength(2)
    expect(text.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_12rem]']))
    expect(text).toHaveTextContent('Nia')
    expect(text).toHaveTextContent('No team')
    expect(actions.className).toContain('ml-auto')
    expect(actions).toHaveTextContent('Basic · works as Lite')
    expect(within(nia).getByText('Nia').className).toContain('max-[47.5rem]:whitespace-normal')
    // A long name with no spaces still breaks inside the row on a phone.
    expect(within(nia).getByText('Nia').className).toContain('max-[47.5rem]:[overflow-wrap:anywhere]')
  })

  // The team chips in a person's row. On a computer a long team name ends in
  // "..." with the whole name on hover; on a phone (no hover) the chip wraps it.
  it('gives each team chip its whole name on hover, and wraps it on a phone', async () => {
    await renderTab()
    const people = screen.getByRole('region', { name: 'People' })
    const chips = Array.from(people.querySelectorAll('span.chip')) as HTMLElement[]
    expect(chips.length).toBeGreaterThan(0)
    for (const chip of chips.filter((c) => c.parentElement?.getAttribute('title'))) {
      expect(chip.parentElement!.getAttribute('title')!.length).toBeGreaterThan(0)
      expect(chip.className).toContain('max-[47.5rem]:[&>span]:whitespace-normal')
      expect(chip.className).toContain('max-[47.5rem]:[&>span]:[overflow-wrap:anywhere]')
    }
    expect(chips.some((c) => c.parentElement?.getAttribute('title'))).toBe(true)
  })
})

describe('team members', () => {
  // Each member row is an ActionRow list item. The person asks for 6rem, so Lead and Remove stay beside a name that
  // fits on a phone and drop under it, at the right, only when it does not.
  it('lays a member out as an ActionRow: the person, then Lead and Remove', async () => {
    const card = await renderTab()
    const list = within(card).getByRole('list', { name: 'People on Referrals' })
    const dev = within(list).getAllByRole('listitem').find((li) => li.textContent?.includes('Dev')) as HTMLElement
    expect(dev.className).toContain('flex-wrap')
    const [text, actions] = Array.from(dev.children) as HTMLElement[]
    expect(text.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_6rem]']))
    expect(text).toHaveTextContent('Dev')
    expect(actions).toContainElement(within(dev).getByRole('checkbox', { name: 'Dev leads Referrals' }))
    expect(actions).toContainElement(within(dev).getByRole('button', { name: 'Remove Dev from Referrals' }))
  })
})

describe('team card names', () => {
  it('keep one line with "..." and the whole name on hover', async () => {
    const card = await renderTab()
    const heading = within(card).getByRole('heading', { name: 'Referrals' })
    expect(heading).toHaveClass('truncate')
    expect(heading).toHaveAttribute('title', 'Referrals')
    // a phone has no hover: there the whole name wraps
    expect(heading.className).toContain('max-[47.5rem]:whitespace-normal')
  })
})

describe('setup', () => {
  it('opens the setup steps from the page, and from ?setup=1', async () => {
    render(<MemoryRouter initialEntries={['/master?tab=teams&setup=1']}><TeamsTab /></MemoryRouter>)
    expect(await screen.findByRole('region', { name: 'Set up your teams' })).toBeInTheDocument()
    cleanup()
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Set up your teams' }))
    expect(await screen.findByRole('region', { name: 'Set up your teams' })).toBeInTheDocument()
  })

  it('lets a Master skip straight to Create a team, from the page or from inside the wizard', async () => {
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Only need a team or two? Create them one at a time' }))
    const form = screen.getByRole('form', { name: 'Create a team' })
    expect(screen.queryByRole('region', { name: 'Set up your teams' })).not.toBeInTheDocument()
    await waitFor(() => expect(within(form).getByLabelText('Team name')).toHaveFocus())

    fireEvent.click(screen.getByRole('button', { name: 'Set up your teams' }))
    expect(await screen.findByRole('region', { name: 'Set up your teams' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('region', { name: 'Set up your teams' }))
      .getByRole('button', { name: 'Only need a team or two? Create them one at a time' }))
    expect(screen.queryByRole('region', { name: 'Set up your teams' })).not.toBeInTheDocument()
    const form2 = await screen.findByRole('form', { name: 'Create a team' })
    await waitFor(() => expect(within(form2).getByLabelText('Team name')).toHaveFocus())
  })
})

describe('the write controls', () => {
  it('are drawn for a Master', async () => {
    const card = await renderTab()
    expect(screen.getByRole('button', { name: 'Set up your teams' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Create a team' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Remove Dev from Referrals' })).toBeInTheDocument()
    expect(within(card).getByRole('checkbox', { name: 'Dev leads Referrals' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save where tickets go' })).toBeInTheDocument()
  })
})
