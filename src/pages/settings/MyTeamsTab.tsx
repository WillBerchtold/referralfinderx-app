import { useAuth } from '../../auth/AuthProvider'
import { actingCause, actingRole, actsBelowGranted, ROLE_RANK } from '../../auth/authAccess'
import { ROLE_LABEL } from '../../lib/roles'
import { CEILING_LABEL, teamLabel } from '../../lib/teamsApi'
import type { MyTeam, Role } from '../../lib/types'
import Alert from '../../ui/Alert'
import Chip from '../../ui/Chip'
import EmptyState from '../../ui/EmptyState'
import Panel from '../../ui/Panel'
import Skeleton from '../../ui/Skeleton'
import StatusPill from '../../ui/StatusPill'

/**
 * Settings > My teams: each of the signed-in person's teams, its ceiling, the level
 * they work at there, whether they lead it, and one sentence when they act
 * below their granted level. Where a `team_access_changed` note opens.
 *
 * Read from `/me` (`teams`, `acting_role`), which the app
 * already holds -- this tab sends nothing. The client refetches `/me` when a
 * `team_access_changed` row arrives, so
 * the list redraws with the menu.
 */
export default function MyTeamsTab() {
  const { profile } = useAuth()

  if (!profile) {
    return (
      <Panel title="My teams" icon="users">
        <Skeleton rows={3} />
      </Panel>
    )
  }

  const teams = profile.teams ?? []
  const granted = profile.role
  const acting = actingRole(profile) ?? granted
  const isMaster = granted === 'owner'

  return (
    <Panel title="My teams" icon="users" meta={teams.length > 0 ? `${teams.length} team${teams.length === 1 ? '' : 's'}` : undefined}>
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)] mb-4">
        Each team has a top access level. You work at whichever is lower: yours or the team's. Only a Master
        changes teams.
      </p>

      {actsBelowGranted(profile) && (
        /* The standard's notice: one line, a state mark and a thin edge. */
        <Alert intent="caution" className="mb-4">
          Your own level is {ROLE_LABEL[granted]}. You work as {ROLE_LABEL[acting]} {actingCause(profile)}. Raising a
          team, or joining one that goes higher, restores it. Ask a Master.
        </Alert>
      )}

      {teams.length === 0 ? (
        <EmptyState compact icon="users" title={isMaster ? 'No teams, and none needed' : "You're not on a team yet"}>
          {isMaster
            ? "Masters aren't limited by teams. Join one only to lead it."
            : 'Until a Master adds you to one, you have Lite access.'}
        </EmptyState>
      ) : (
        <ul aria-label="My teams" className="divide-y divide-[var(--ds-color-line)]">
          {teams.map((team) => (
            <TeamRow key={team.id} team={team} granted={granted} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function TeamRow({ team, granted }: { team: MyTeam; granted: Role }) {
  const name = teamLabel(team.name)
  const role = team.team_role
  const below = role !== null && granted !== 'owner' && ROLE_RANK[role] < ROLE_RANK[granted]
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">{name}</span>
        {team.ceiling && <Chip size="sm">{CEILING_LABEL[team.ceiling]}</Chip>}
        {team.is_lead && <StatusPill intent="accepted" size="compact">Lead</StatusPill>}
      </div>
      <p className="byline mt-1">
        {role ? `You work as ${ROLE_LABEL[role]} here` : 'You do not work this team'}
        {' · '}
        {team.has_queue ? 'Has a ticket queue' : 'No ticket queue'}
      </p>
      {below && team.ceiling && (
        <p className="hint mt-1">
          {name} goes up to {ROLE_LABEL[team.ceiling]}, so you work at {ROLE_LABEL[role!]} on it.
        </p>
      )}
    </li>
  )
}
