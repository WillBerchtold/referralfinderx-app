import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api'
import { REFERRALS, SITE_B, TEAMS } from './teamsFixtures'

/**
 * The archive dialog requires
 * a destination when the team has open tickets or routes (the server answers
 * 422 otherwise), and needs none when it has neither. A refusal (the "only
 * team of" 409) is shown as the server wrote it.
 */

const { archiveTeam } = vi.hoisted(() => ({ archiveTeam: vi.fn() }))
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, archiveTeam } }
})

import ArchiveDialog from './ArchiveDialog'

afterEach(() => {
  cleanup()
  archiveTeam.mockReset()
})

describe('ArchiveDialog', () => {
  it('requires a destination when the team has open tickets or receives ticket kinds', async () => {
    archiveTeam.mockResolvedValue({ ...REFERRALS, archived: true })
    const onArchived = vi.fn()
    render(<ArchiveDialog team={REFERRALS} teams={TEAMS} onClose={() => {}} onArchived={onArchived} />)
    const dialog = screen.getByRole('dialog', { name: 'Archive Referrals?' })
    expect(dialog).toHaveTextContent('Its 3 open tickets and the ticket kinds it receives (Wrong or missing directory info) go to:')
    expect(dialog).toHaveTextContent('Internal notes move with the tickets.')
    const archive = within(dialog).getByRole('button', { name: 'Archive team' })
    expect(archive).toBeDisabled()

    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Where they go' }))
    const triage = await screen.findByRole('option', { name: 'Master triage (suggested)' })
    expect(screen.queryByRole('option', { name: 'Referrals' })).not.toBeInTheDocument()
    fireEvent.click(triage)
    await waitFor(() => expect(archive).toBeEnabled())
    fireEvent.click(archive)
    await waitFor(() => expect(onArchived).toHaveBeenCalled())
    expect(archiveTeam).toHaveBeenCalledWith('t-ref', 't-triage')
  })

  it('needs no destination for a team with no open tickets and no routes', async () => {
    archiveTeam.mockResolvedValue({ ...SITE_B, archived: true })
    const onArchived = vi.fn()
    render(<ArchiveDialog team={SITE_B} teams={TEAMS} onClose={() => {}} onArchived={onArchived} />)
    const dialog = screen.getByRole('dialog', { name: 'Archive Site B front desk?' })
    expect(within(dialog).queryByRole('combobox', { name: 'Where they go' })).not.toBeInTheDocument()
    const archive = within(dialog).getByRole('button', { name: 'Archive team' })
    expect(archive).toBeEnabled()
    fireEvent.click(archive)
    await waitFor(() => expect(onArchived).toHaveBeenCalled())
    expect(archiveTeam).toHaveBeenCalledWith('t-sb', undefined)
  })

  it("shows the server's refusal and archives nothing", async () => {
    archiveTeam.mockRejectedValue(new ApiError(409, 'This is the only team of: Rosa. Place them on another team first.'))
    const onArchived = vi.fn()
    render(<ArchiveDialog team={SITE_B} teams={TEAMS} onClose={() => {}} onArchived={onArchived} />)
    fireEvent.click(screen.getByRole('button', { name: 'Archive team' }))
    expect(await screen.findByText('This is the only team of: Rosa. Place them on another team first.')).toBeInTheDocument()
    expect(onArchived).not.toHaveBeenCalled()
  })

  it('closes with Cancel', () => {
    const onClose = vi.fn()
    render(<ArchiveDialog team={SITE_B} teams={TEAMS} onClose={onClose} onArchived={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })
})
