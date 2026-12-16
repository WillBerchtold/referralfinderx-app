import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Team } from '../../lib/teamsApi'
import SetupPrompts, { setupPrompts } from './SetupPrompts'
import { ALL_STAFF, member, REFERRALS, SITE_A, SITE_B, TEAMS, TRIAGE, USERS } from './teamsFixtures'

/**
 * "Setup prompts": the teams screens' own cards, computed when read and
 * never stored (not rows in the API's office `nudges` table),
 * shown on the Teams page and the Master Dashboard, each opening the place
 * it is fixed.
 */

afterEach(() => cleanup())

const texts = (teams: Team[]) => setupPrompts({ teams, users: USERS }).map((p) => p.text)

describe('setupPrompts', () => {
  it('computes every prompt the fixture clinic has', () => {
    expect(texts(TEAMS)).toEqual([
      'Site A front desk has no lead: new tickets go to both members',
      'One person is on no team and works as Lite',
      'One person gets their access only from All staff',
      'All staff has no lead, so new tickets only reach the bell',
      'All staff still receives Questions',
    ])
  })

  it('keeps a team link short and puts the whole team name in its accessible name and tooltip', () => {
    const name = 'Pediatric Developmental Evaluations and Neurodevelopmental Referral Coordination'
    const stranded: Team = {
      ...REFERRALS, name, takes_tickets: false, has_lead: false,
      members: [member('u-rosa', 'Rosa', 'Lite', 'Lite')], acting_counts: { Lite: 1 },
    }
    const noLead: Team = { ...SITE_A, name, has_lead: false, members: [member('u-x', 'X', 'Basic', 'Basic')] }
    const prompts = setupPrompts({ teams: [TRIAGE, stranded, noLead], users: USERS })
    const open = prompts.find((p) => p.key.startsWith('stranded-'))!
    expect(open.action).toBe('Open the team')
    expect(open.actionFull).toBe(`Open the team: ${name}`)
    const lead = prompts.find((p) => p.key.startsWith('no-lead-'))!
    expect(lead.action).toBe('Pick a lead')
    expect(lead.actionFull).toBe(`Pick a lead for ${name}`)
    render(<MemoryRouter><SetupPrompts prompts={[open, lead]} /></MemoryRouter>)
    const link = screen.getByRole('link', { name: `Open the team: ${name}` })
    expect(link).toHaveTextContent(/^Open the team$/)
    expect(link).toHaveAttribute('title', `Open the team: ${name}`)
    expect(screen.getByRole('link', { name: `Pick a lead for ${name}` })).toHaveTextContent(/^Pick a lead$/)
  })

  it('names a team that can no longer answer tickets, and says where they go', () => {
    const stranded: Team = {
      ...REFERRALS, takes_tickets: false, has_lead: false,
      members: [member('u-rosa', 'Rosa', 'Lite', 'Lite')], acting_counts: { Lite: 1 },
    }
    expect(texts([TRIAGE, stranded, SITE_B])).toContain(
      'Referrals can no longer answer tickets. Its tickets and ticket kinds go to Master triage',
    )
  })

  it('never prompts about a Lite team having no queue, or a team with a lead', () => {
    const all = texts(TEAMS)
    expect(all.some((t) => t.startsWith('Site B front desk'))).toBe(false)
    expect(all.some((t) => t.startsWith('Referrals'))).toBe(false)
  })

  it('says "no one who can answer" rather than "all no members" when nobody on the team can work tickets', () => {
    const nobody: Team = {
      ...SITE_A, has_lead: false,
      members: [member('u-x', 'X', 'Lite', 'Lite')],
    }
    expect(texts([TRIAGE, nobody])).toContain('Site A front desk has no lead and no one who can answer')
  })

  it('counts with words, and says "all four members" past two', () => {
    const big: Team = {
      ...SITE_A, has_lead: false,
      members: ['a', 'b', 'c', 'd'].map((id) => member(`u-${id}`, id, 'Basic', 'Basic')),
    }
    expect(texts([TRIAGE, big])).toContain('Site A front desk has no lead: new tickets go to all four members')
  })

  it('has nothing to say for a clinic set up cleanly', () => {
    const clean: Team[] = [TRIAGE, { ...ALL_STAFF, archived: true, members: [] }, REFERRALS]
    const users = USERS.filter((u) => ['u-maureen', 'u-ana', 'u-dev'].includes(u.id))
    expect(setupPrompts({ teams: clean, users })).toEqual([])
  })

  it('computes no prompt for a clinic not yet on teams', () => {
    expect(setupPrompts({ teams: [TRIAGE], users: USERS })).toEqual([])
  })
})

describe('<SetupPrompts>', () => {
  it('renders each prompt as a card that opens the place it is fixed', () => {
    render(<MemoryRouter><SetupPrompts prompts={setupPrompts({ teams: TEAMS, users: USERS })} /></MemoryRouter>)
    const list = screen.getByRole('list', { name: 'Setup prompts' })
    const cards = within(list).getAllByRole('listitem')
    expect(cards).toHaveLength(5)
    expect(within(cards[0]).getByRole('link', { name: 'Pick a lead for Site A front desk' }))
      .toHaveAttribute('href', '/master?tab=teams#team-t-sa')
    expect(within(cards[0]).getByText('Site A front desk has no lead: new tickets go to both members.')).toBeTruthy()
    expect(within(cards[1]).getByRole('link', { name: 'Place people on a team' }))
      .toHaveAttribute('href', '/master?tab=teams#teams-people')
    expect(within(cards[4]).getByRole('link', { name: 'Change where tickets go' }))
      .toHaveAttribute('href', '/master?tab=teams#teams-routes')
  })

  // Every prompt ends with a period, here and on the dashboard.
  it('draws each prompt\'s words as a sentence, one row per prompt', () => {
    const prompts = setupPrompts({ teams: TEAMS, users: USERS })
    render(<MemoryRouter><SetupPrompts prompts={prompts} /></MemoryRouter>)
    const list = screen.getByRole('list', { name: 'Setup prompts' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(prompts.length)
    for (const p of prompts) expect(within(list).getByText(`${p.text}.`)).toBeTruthy()
  })

  // The Teams tab's Needs attention is one column of
  // rows, as the dashboard's list is, never two columns of cards.
  it('is one column of the dashboard\'s own rows, at every width', () => {
    render(<MemoryRouter><SetupPrompts prompts={setupPrompts({ teams: TEAMS, users: USERS })} /></MemoryRouter>)
    const list = screen.getByRole('list', { name: 'Setup prompts' })
    expect(list.className).toContain('grid-cols-[minmax(0,1fr)]')
    expect(list.className).not.toMatch(/(^|\s)(sm|md|lg|xl|@[a-z-]*\[?[0-9a-z.]*\]?):grid-cols-2/)
    const rows = within(list).getAllByRole('listitem')
    expect(rows.length).toBeGreaterThan(1)
    for (const row of rows) {
      expect(row).toHaveAttribute('data-prompt')
      // The same row as the dashboard: the stripe, the icon first, the text, then the button.
      expect(row.className).toContain('max-[30rem]:grid-cols-[auto_minmax(0,1fr)]')
      expect(row.firstElementChild!.tagName.toLowerCase()).toBe('svg')
    }
  })

  it('renders nothing when there is nothing to say', () => {
    const { container } = render(<MemoryRouter><SetupPrompts prompts={[]} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})
