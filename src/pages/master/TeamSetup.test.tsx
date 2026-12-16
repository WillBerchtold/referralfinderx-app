import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Team, TicketRouteRow } from '../../lib/teamsApi'
import { ALL_STAFF, member, TRIAGE, USERS } from './teamsFixtures'

/**
 * "Setting up": five steps, one screen each --
 * name the teams (starters Referrals, Scheduling, Front desk); set each
 * ceiling (one line per choice); place people ("Placing someone here takes
 * them off All staff"; Next is never held on who is left -- they simply
 * stay on All staff, named by count and name, placeable later from the
 * Teams page); pick leads; route tickets -- then a review, by name, before
 * the one save.
 */

const h = vi.hoisted(() => ({
  createTeam: vi.fn(), putMember: vi.fn(), removeMember: vi.fn(), putRoutes: vi.fn(),
  updateTeam: vi.fn(), ceilingPreview: vi.fn(),
}))
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, ...h } }
})

import TeamSetup from './TeamSetup'

// Day one: every account below Master is on All staff, and All staff takes
// the two routed kinds.
const DAY_ONE_ALL_STAFF: Team = {
  ...ALL_STAFF,
  members: [
    member('u-ana', 'Ana', 'Advanced', 'Advanced'), member('u-ben', 'Ben', 'Advanced', 'Advanced'),
    member('u-luis', 'Luis', 'Basic', 'Basic'), member('u-rosa', 'Rosa', 'Lite', 'Lite'),
    member('u-dev', 'Dev', 'Basic', 'Basic'), member('u-nia', 'Nia', 'Basic', 'Basic'),
  ],
  receives: ['data_problem', 'question'],
}
const TEAMS: Team[] = [TRIAGE, DAY_ONE_ALL_STAFF]
const ROUTES: TicketRouteRow[] = ['data_problem', 'question'].map((category) => ({
  category, team_id: 't-all', team_name: 'All staff', locked: false, to_masters: false,
}))

afterEach(() => {
  cleanup()
  Object.values(h).forEach((fn) => fn.mockReset())
})

function next() {
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
}

describe('TeamSetup', () => {
  it('walks the five steps and saves once, in order', async () => {
    h.createTeam.mockImplementation(async (body: { name: string }) => ({
      id: body.name === 'Referrals' ? 'n-ref' : 'n-fd', name: body.name, kind: 'team', takes_tickets: false,
    }))
    h.putMember.mockResolvedValue({})
    h.putRoutes.mockResolvedValue([])
    const onDone = vi.fn()
    render(<TeamSetup teams={TEAMS} users={USERS} routes={ROUTES} onClose={() => {}} onDone={onDone} />)
    const region = screen.getByRole('region', { name: 'Set up your teams' })

    // 1. Names, from the starters.
    expect(within(region).getByRole('heading', { name: 'Step 1 of 5: Name the teams' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    fireEvent.click(within(region).getByRole('button', { name: 'Add Referrals' }))
    fireEvent.click(within(region).getByRole('button', { name: 'Add Front desk' }))
    expect(within(region).getByRole('button', { name: 'Add Scheduling' })).toBeInTheDocument()
    next()

    // 2. Ceilings, one line per choice.
    expect(within(region).getByRole('heading', { name: "Step 2 of 5: Set each team's access level" })).toBeInTheDocument()
    expect(region).toHaveTextContent('Lite: looks things up and raises tickets')
    expect(region).toHaveTextContent('Basic: also answers tickets and suggests updates')
    expect(region).toHaveTextContent('Advanced: also edits the directory and approves updates')
    fireEvent.click(within(within(region).getByRole('radiogroup', { name: 'Referrals goes up to' })).getByRole('radio', { name: /^Advanced/ }))
    fireEvent.click(within(within(region).getByRole('radiogroup', { name: 'Front desk goes up to' })).getByRole('radio', { name: /^Lite/ }))
    next()

    // 3. People: Next is never held on who is left; they stay on All staff.
    expect(within(region).getByRole('heading', { name: 'Step 3 of 5: Place people' })).toBeInTheDocument()
    expect(region).toHaveTextContent('Placing someone here takes them off All staff.')
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    expect(region).toHaveTextContent(
      'Six people stay on All staff for now: Ana, Ben, Luis, Rosa, Dev, Nia. You can place them later on the Teams page.',
    )
    expect(within(region).queryByRole('checkbox', { name: /^Maureen on/ })).not.toBeInTheDocument()
    for (const name of ['Ana', 'Ben', 'Dev']) fireEvent.click(within(region).getByRole('checkbox', { name: `${name} on Referrals` }))
    for (const name of ['Luis', 'Rosa']) fireEvent.click(within(region).getByRole('checkbox', { name: `${name} on Front desk` }))
    expect(region).toHaveTextContent('One person stays on All staff for now: Nia. You can place them later on the Teams page.')
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    fireEvent.click(within(region).getByRole('checkbox', { name: 'Nia on Front desk' }))
    expect(region).not.toHaveTextContent('stay on All staff')
    next()

    // 4. Leads: only where the team role is Basic or above.
    expect(within(region).getByRole('heading', { name: 'Step 4 of 5: Pick leads' })).toBeInTheDocument()
    expect(within(region).queryByRole('checkbox', { name: /leads Front desk/ })).not.toBeInTheDocument()
    expect(region).toHaveTextContent('Front desk goes up to Lite, so it has no queue and no lead.')
    fireEvent.click(within(region).getByRole('checkbox', { name: 'Ana leads Referrals' }))
    next()

    // 5. Routes: only to a team that can answer, or the Masters.
    expect(within(region).getByRole('heading', { name: 'Step 5 of 5: Route tickets' })).toBeInTheDocument()
    fireEvent.click(within(region).getByRole('combobox', { name: 'Directory problems go to' }))
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Master triage', 'Referrals'])
    fireEvent.click(options[1])
    next()

    // The review, by name.
    expect(within(region).getByRole('heading', { name: 'Review' })).toBeInTheDocument()
    expect(region).toHaveTextContent('Luis: works as Basic now, Lite after this.')
    expect(region).toHaveTextContent('Ana: stays Advanced.')
    // Everyone was placed on a drafted team in this run, so nobody is left
    // on All staff -- unlike the partial-placement run below.
    expect(region).not.toHaveTextContent('stay on All staff')
    fireEvent.click(within(region).getByRole('button', { name: 'Save the setup' }))

    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(h.createTeam.mock.calls.map((c) => c[0])).toEqual([
      { name: 'Referrals', description: '', ceiling: 'steward' },
      { name: 'Front desk', description: '', ceiling: 'lite' },
    ])
    expect(h.putMember.mock.calls).toEqual([
      ['n-ref', 'u-ana', true], ['n-ref', 'u-ben', false], ['n-ref', 'u-dev', false],
      ['n-fd', 'u-luis', false], ['n-fd', 'u-rosa', false], ['n-fd', 'u-nia', false],
    ])
    expect(h.putRoutes).toHaveBeenCalledWith({ data_problem: 'n-ref', question: 't-triage' })
    // Routes go last, once the teams can answer.
    expect(h.putRoutes.mock.invocationCallOrder[0]).toBeGreaterThan(h.putMember.mock.invocationCallOrder[5])
  })

  it('holds Next on a blank or repeated name, and refuses patient information', () => {
    render(<TeamSetup teams={TEAMS} users={USERS} routes={ROUTES} onClose={() => {}} onDone={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add a team' }))
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    const [first] = screen.getAllByLabelText(/^Team \d name$/)
    fireEvent.change(first, { target: { value: 'Referrals' } })
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Add Referrals' }))
    expect(screen.getByText('Two teams have the same name.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    const inputs = screen.getAllByLabelText(/^Team \d name$/)
    fireEvent.change(inputs[1], { target: { value: 'SSN 123-45-6789' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText(/^Not saved\./)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Step 1 of 5: Name the teams' })).toBeInTheDocument()
  })

  it('stops at the first failed save and says what did not save', async () => {
    h.createTeam.mockRejectedValue(new Error('A team with that name already exists.'))
    render(<TeamSetup teams={TEAMS} users={USERS.filter((u) => u.role === 'owner' || u.id === 'u-ana')} routes={ROUTES} onClose={() => {}} onDone={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Referrals' }))
    next(); next()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ana on Referrals' }))
    next(); next(); next()
    fireEvent.click(screen.getByRole('button', { name: 'Save the setup' }))
    expect(await screen.findByText(/A team with that name already exists\./)).toBeInTheDocument()
    expect(h.putMember).not.toHaveBeenCalled()
    expect(h.putRoutes).not.toHaveBeenCalled()
  })

  it('saves a partial placement: two teams get a subset each, the rest stay on All staff', async () => {
    h.createTeam.mockImplementation(async (body: { name: string }) => ({
      id: body.name === 'Referrals' ? 'n-ref' : 'n-fd', name: body.name, kind: 'team', takes_tickets: false,
    }))
    h.putMember.mockResolvedValue({})
    h.putRoutes.mockResolvedValue([])
    const onDone = vi.fn()
    render(<TeamSetup teams={TEAMS} users={USERS} routes={ROUTES} onClose={() => {}} onDone={onDone} />)
    const region = screen.getByRole('region', { name: 'Set up your teams' })

    fireEvent.click(within(region).getByRole('button', { name: 'Add Referrals' }))
    fireEvent.click(within(region).getByRole('button', { name: 'Add Front desk' }))
    next()
    fireEvent.click(within(within(region).getByRole('radiogroup', { name: 'Referrals goes up to' })).getByRole('radio', { name: /^Advanced/ }))
    next()

    // Place only Ana and Ben on Referrals, and only Luis on Front desk.
    // Rosa, Dev and Nia are left untouched -- Next still works, and they
    // simply stay on All staff.
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
    for (const name of ['Ana', 'Ben']) fireEvent.click(within(region).getByRole('checkbox', { name: `${name} on Referrals` }))
    fireEvent.click(within(region).getByRole('checkbox', { name: 'Luis on Front desk' }))
    expect(region).toHaveTextContent(
      'Three people stay on All staff for now: Rosa, Dev, Nia. You can place them later on the Teams page.',
    )
    next() // 4. Leads: none picked.
    next() // 5. Routes: defaults (Master triage) are fine for this run.
    next()

    expect(within(region).getByRole('heading', { name: 'Review' })).toBeInTheDocument()
    expect(region).toHaveTextContent(
      'Three people stay on All staff for now: Rosa, Dev, Nia. You can place them later on the Teams page.',
    )
    expect(region).toHaveTextContent('Luis: stays Basic.')
    fireEvent.click(within(region).getByRole('button', { name: 'Save the setup' }))

    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(h.createTeam.mock.calls.map((c) => c[0])).toEqual([
      { name: 'Referrals', description: '', ceiling: 'steward' },
      { name: 'Front desk', description: '', ceiling: 'staff' },
    ])
    // Only the people actually placed are put on a team; Rosa, Dev and Nia,
    // left on All staff, are never called at all.
    expect(h.putMember.mock.calls).toEqual([
      ['n-ref', 'u-ana', false], ['n-ref', 'u-ben', false], ['n-fd', 'u-luis', false],
    ])
    expect(h.removeMember).not.toHaveBeenCalled()
  })

  it('offers a way to skip straight to creating one team, only when given the handler', () => {
    const onCreateOneAtATime = vi.fn()
    render(
      <TeamSetup teams={TEAMS} users={USERS} routes={ROUTES} onClose={() => {}} onDone={() => {}}
        onCreateOneAtATime={onCreateOneAtATime}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Only need a team or two? Create them one at a time' }))
    expect(onCreateOneAtATime).toHaveBeenCalledTimes(1)

    cleanup()
    render(<TeamSetup teams={TEAMS} users={USERS} routes={ROUTES} onClose={() => {}} onDone={() => {}} />)
    expect(screen.queryByRole('button', { name: /Create them one at a time/ })).not.toBeInTheDocument()
  })
})
