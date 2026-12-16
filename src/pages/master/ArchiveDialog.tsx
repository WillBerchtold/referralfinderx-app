import { useState } from 'react'
import { receivesText, teamLabel, teamsApi, type Team } from '../../lib/teamsApi'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Drawer from '../../ui/Drawer'
import { DestinationPicker } from './CeilingDialog'

/**
 * The archive dialog. Teams are archived, never deleted. A team with open
 * tickets or ticket kinds routed to it needs somewhere to send them, and the
 * dialog will not archive until one is chosen (the server answers 422
 * otherwise); a team with neither needs none. A team that is somebody's last
 * answers 409 with their names, shown as the server wrote it.
 */
export default function ArchiveDialog({
  team, teams, onClose, onArchived,
}: {
  team: Team
  teams: readonly Team[]
  onClose: () => void
  onArchived: (team: Team) => void
}) {
  const [destination, setDestination] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const name = teamLabel(team.name)
  const open = team.open_tickets ?? 0
  const kinds = team.receives ?? []
  const needsDestination = open > 0 || kinds.length > 0
  const canArchive = !saving && (!needsDestination || destination !== '')

  const archive = async () => {
    setSaving(true)
    setError('')
    try {
      const archived = await teamsApi.archiveTeam(team.id, needsDestination ? destination : undefined)
      onArchived(archived)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not archive the team. Nothing changed.')
    } finally {
      setSaving(false)
    }
  }

  const ticketsPart = open > 0 ? `Its ${open} open ticket${open === 1 ? '' : 's'}` : 'Its ticket'
  const kindsPart = kinds.length > 0 ? ` the ticket kinds it receives (${receivesText(kinds)})` : ''

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Archive ${name}?`}
      subtitle="An archived team keeps its history and takes no new tickets. Teams are never deleted."
      width="min(32rem, 94vw)"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="danger" onClick={() => void archive()} disabled={!canArchive} loading={saving}>
            Archive team
          </Button>
        </>
      }
    >
      {error && <Alert intent="negative" className="mb-3">{error}</Alert>}
      <div className="space-y-3 text-[length:var(--fs-14)] text-[var(--ink)]">
        <p>People on {name} stay on their other teams. Anyone for whom this is their only team has to be placed on another first.</p>
        {needsDestination ? (
          <div className="space-y-3 rounded-[var(--r-s)] border border-[var(--warn-line)] bg-[var(--warn-soft)] p-3">
            <p>
              {open > 0 && kinds.length > 0
                ? `${ticketsPart} and${kindsPart} go to:`
                : open > 0
                  ? `${ticketsPart} go${open === 1 ? 'es' : ''} to:`
                  : `The ticket kinds it receives (${receivesText(kinds)}) go to:`}
            </p>
            <DestinationPicker teams={teams} except={team.id} value={destination} onChange={setDestination} />
            <p className="hint">Internal notes move with the tickets.</p>
          </div>
        ) : (
          <p className="text-[var(--muted)]">It has no open tickets and receives no ticket kinds, so nothing moves.</p>
        )}
      </div>
    </Drawer>
  )
}
