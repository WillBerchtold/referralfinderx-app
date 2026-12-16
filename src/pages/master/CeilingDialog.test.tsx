import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CeilingPreview, Team } from '../../lib/teamsApi'
import { ApiError } from '../../lib/api'
import { REFERRALS, SITE_A, TEAMS } from './teamsFixtures'

/**
 * The ceiling dialog renders the
 * preview by name, requires a destination when dropping to Lite, and a stale
 * preview's 409 ("The effect changed. Review it again.") re-reads the preview
 * rather than saving blind.
 */

const { ceilingPreview, updateTeam } = vi.hoisted(() => ({ ceilingPreview: vi.fn(), updateTeam: vi.fn() }))
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, ceilingPreview, updateTeam } }
})

import CeilingDialog from './CeilingDialog'

const STEWARD_LOSES = 'approve updates, edit offices directly, change the catalog or specialties, or open Directory history or restore points'

const siteAAdvanced = { ...SITE_A, ceiling: 'steward' as const }

const LOWER: CeilingPreview = {
  team_id: 't-sa', team_name: 'Site A front desk', from_ceiling: 'steward', to_ceiling: 'staff',
  people: [
    { user_id: 'u-ben', name: 'Ben', team_role_before: 'Advanced', team_role_after: 'Basic', acting_before: 'Advanced', acting_after: 'Basic', loses: [STEWARD_LOSES], gains: [] },
    { user_id: 'u-ana', name: 'Ana', team_role_before: 'Advanced', team_role_after: 'Basic', acting_before: 'Advanced', acting_after: 'Advanced', loses: [], gains: [] },
  ],
  leads_lost: [], held_tickets: [], open_tickets: 0, routes: [], needs_destination: false, preview_token: 'tok-1',
}

const TO_LITE: CeilingPreview = {
  team_id: 't-ref', team_name: 'Referrals', from_ceiling: 'steward', to_ceiling: 'lite',
  people: [
    { user_id: 'u-dev', name: 'Dev', team_role_before: 'Basic', team_role_after: 'Lite', acting_before: 'Basic', acting_after: 'Lite', loses: ['suggest updates, mark offices verified, keep personal notes, or work ticket queues'], gains: [] },
  ],
  leads_lost: [
    { user_id: 'u-ana', name: 'Ana', team_role_before: 'Advanced', team_role_after: 'Lite', acting_before: 'Advanced', acting_after: 'Basic', loses: [], gains: [] },
  ],
  held_tickets: [{ ticket_id: 'k-42', number: 42, holder_name: 'Dev' }],
  open_tickets: 3, routes: ['data_problem'], needs_destination: true, preview_token: 'tok-lite',
}

afterEach(() => {
  cleanup()
  ceilingPreview.mockReset()
  updateTeam.mockReset()
})

function renderDialog(team: Team = siteAAdvanced, to: 'lite' | 'staff' | 'steward' = 'staff') {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(<CeilingDialog team={team} to={to} teams={TEAMS} onClose={onClose} onSaved={onSaved} />)
  return { onSaved, onClose }
}

describe('CeilingDialog: lowering', () => {
  it('renders the preview by name, in the plain words', async () => {
    ceilingPreview.mockResolvedValue(LOWER)
    renderDialog()
    const dialog = await screen.findByRole('dialog', { name: 'Lower Site A front desk from Advanced to Basic?' })
    expect(ceilingPreview).toHaveBeenCalledWith('t-sa', 'staff')
    await within(dialog).findByText(/will work as Basic everywhere/)
    expect(dialog).toHaveTextContent(`Ben will work as Basic everywhere. They can no longer ${STEWARD_LOSES}.`)
    expect(dialog).toHaveTextContent('Ana stays Advanced through another team, and works as Basic on Site A front desk.')
    expect(dialog).toHaveTextContent('Nothing already done is undone.')
    expect(dialog).toHaveTextContent('Each person gets a note in the app.')
    expect(within(dialog).queryByText(/Choose where its/)).not.toBeInTheDocument()
  })

  it('saves with the preview token and hands back the team', async () => {
    ceilingPreview.mockResolvedValue(LOWER)
    updateTeam.mockResolvedValue({ ...SITE_A })
    const { onSaved } = renderDialog()
    const save = await screen.findByRole('button', { name: 'Lower to Basic' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updateTeam).toHaveBeenCalledWith('t-sa', { ceiling: 'staff', preview_token: 'tok-1' })
  })

  it('a stale preview (409) says so, reads the preview again, and saves with the new token', async () => {
    ceilingPreview.mockResolvedValueOnce(LOWER).mockResolvedValueOnce({ ...LOWER, preview_token: 'tok-2' })
    updateTeam.mockRejectedValueOnce(new ApiError(409, 'The effect changed. Review it again.')).mockResolvedValueOnce({ ...SITE_A })
    const { onSaved } = renderDialog()
    const save = await screen.findByRole('button', { name: 'Lower to Basic' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    expect(await screen.findByText('The effect changed. Review it again.')).toBeInTheDocument()
    await waitFor(() => expect(ceilingPreview).toHaveBeenCalledTimes(2))
    expect(onSaved).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lower to Basic' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Lower to Basic' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updateTeam).toHaveBeenLastCalledWith('t-sa', { ceiling: 'staff', preview_token: 'tok-2' })
  })
})

describe('CeilingDialog: dropping to Lite requires a destination', () => {
  it('asks where the open tickets and ticket kinds go, and keeps Save off until chosen', async () => {
    ceilingPreview.mockResolvedValue(TO_LITE)
    updateTeam.mockResolvedValue({ ...REFERRALS, ceiling: 'lite' })
    const { onSaved } = renderDialog(REFERRALS, 'lite')
    const dialog = await screen.findByRole('dialog', { name: 'Lower Referrals from Advanced to Lite?' })
    await within(dialog).findByText(/No one on this team will answer tickets/)
    expect(dialog).toHaveTextContent('No one on this team will answer tickets. Choose where its 3 open tickets and its ticket kinds go:')
    expect(dialog).toHaveTextContent('Internal notes move with the tickets.')
    expect(dialog).toHaveTextContent('#42 held by Dev')
    expect(dialog).toHaveTextContent('Ana stops being a lead')
    const save = within(dialog).getByRole('button', { name: 'Lower to Lite' })
    expect(save).toBeDisabled()

    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Where they go' }))
    const options = await screen.findAllByRole('option')
    // Master triage first (the suggestion); the team itself and a team that
    // cannot work tickets are never offered.
    expect(options[0]).toHaveTextContent('Master triage (suggested)')
    expect(options.map((o) => o.textContent)).not.toContain('Referrals')
    expect(options.map((o) => o.textContent)).not.toContain('Site B front desk')
    fireEvent.click(options[0])
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updateTeam).toHaveBeenCalledWith('t-ref', { ceiling: 'lite', preview_token: 'tok-lite', destination_team_id: 't-triage' })
  })
})

describe('CeilingDialog: raising', () => {
  it('words a raise as a raise', async () => {
    ceilingPreview.mockResolvedValue({
      ...LOWER, from_ceiling: 'staff', to_ceiling: 'steward',
      people: [{ user_id: 'u-ana', name: 'Ana', team_role_before: 'Basic', team_role_after: 'Advanced', acting_before: 'Basic', acting_after: 'Advanced', loses: [], gains: [STEWARD_LOSES] }],
    })
    renderDialog(SITE_A, 'steward')
    const dialog = await screen.findByRole('dialog', { name: 'Raise Site A front desk from Basic to Advanced?' })
    await within(dialog).findByText(/will work as Advanced/)
    expect(dialog).toHaveTextContent(`Ana will work as Advanced. They can also ${STEWARD_LOSES}.`)
    expect(within(dialog).getByRole('button', { name: 'Raise to Advanced' })).toBeInTheDocument()
  })
})
