import { Link } from 'react-router-dom'
import {
  peopleOnTeams, peopleCount, RECEIVES_LABEL, ROUTED_CATEGORIES, teamLabel, teamsPageLink, type Team,
} from '../../lib/teamsApi'
import { spellCount } from '../../lib/history'
import type { CurrentUser, Role } from '../../lib/types'
import Icon from '../../ui/Icon'
import { TODO_LIST, TODO_ROW, TODO_ROW_BTN, TODO_ROW_ICON, TODO_ROW_T, TODO_TONE } from './dashboard/styles'

/**
 * The teams setup prompts: cards shown on the Teams page and the
 * Master Dashboard, **computed when read and never stored**. They are not
 * rows in the API's `nudges` table -- that table's subject is an office,
 * and it has no team subject. Each opens the place it is fixed.
 *
 * Read from a Master's `GET /teams` and `GET /users` only; nothing here
 * sends anything.
 */

export interface SetupPrompt {
  key: string
  text: string
  /** The link's words: what opening it lets you fix. Short: a team's whole name
   *  (as long as a clinic writes one) is in the prompt's text beside it. */
  action: string
  /** The link's whole accessible name and tooltip when `action` leaves a team's
   *  name out; it begins with `action`, so the visible words are in the name. */
  actionFull?: string
  to: string
}

function membersText(n: number): string {
  if (n === 1) return 'its one member'
  if (n === 2) return 'both members'
  return `all ${spellCount(n)} members`
}

// oxlint-disable-next-line react/only-export-components -- the prompts are computed here and read by the Teams page, the dashboard and the tests; one definition beside the cards that draw them
export function setupPrompts({ teams, users }: { teams: readonly Team[]; users: readonly CurrentUser[] }): SetupPrompt[] {
  const out: SetupPrompt[] = []
  const active = (t: Team) => !t.archived

  // Teams of kind team: no lead, or no one left who can answer.
  for (const team of teams.filter((t) => t.kind === 'team' && active(t))) {
    const name = teamLabel(team.name)
    const members = (team.members ?? []).filter((m) => !m.disabled)
    if (team.takes_tickets && !team.has_lead) {
      const workers = members.filter((m) => m.can_work).length
      out.push({
        key: `no-lead-${team.id}`,
        text: workers === 0
          ? `${name} has no lead and no one who can answer`
          : `${name} has no lead: new tickets go to ${membersText(workers)}`,
        action: 'Pick a lead',
        actionFull: `Pick a lead for ${name}`,
        to: teamsPageLink('team', team.id),
      })
    }
    // A team meant to answer (Basic or above) whose people can no longer
    // work it: the API's reconcile has sent its tickets and kinds on to
    // Master triage. A Lite team has no queue by design; an empty new team
    // is shown by its card's red chip instead.
    if (!team.takes_tickets && team.ceiling && team.ceiling !== 'lite' && members.length > 0) {
      out.push({
        key: `stranded-${team.id}`,
        text: `${name} can no longer answer tickets. Its tickets and ticket kinds go to Master triage`,
        action: 'Open the team',
        actionFull: `Open the team: ${name}`,
        to: teamsPageLink('team', team.id),
      })
    }
  }

  // People: on no team, or acting at a level only All staff gives them.
  const people = peopleOnTeams(users, teams)
  const belowMaster = users.filter((u) => u.role !== 'owner' && !u.disabled_at)
  const noTeam = belowMaster.filter((u) => people.get(u.id)?.noTeam).length
  if (noTeam > 0) {
    out.push({
      key: 'no-team',
      text: `${peopleCount(noTeam, true)} ${noTeam === 1 ? 'is' : 'are'} on no team and ${noTeam === 1 ? 'works' : 'work'} as Lite`,
      action: 'Place people on a team',
      to: teamsPageLink('people'),
    })
  }
  const viaAllStaff = new Map<Role, number>()
  for (const u of belowMaster) {
    const p = people.get(u.id)
    if (p?.onlyViaAllStaff) viaAllStaff.set(p.acting, (viaAllStaff.get(p.acting) ?? 0) + 1)
  }
  for (const level of ['steward', 'staff'] as const) {
    const n = viaAllStaff.get(level) ?? 0
    if (n === 0) continue
    out.push({
      key: `via-all-staff-${level}`,
      text: `${peopleCount(n, true)} ${n === 1 ? 'gets' : 'get'} their access only from All staff`,
      action: 'Place them on a team',
      to: teamsPageLink('people'),
    })
  }

  // All staff: no lead (so its new tickets are quiet), and the
  // ticket kinds it still receives.
  const allStaff = teams.find((t) => t.kind === 'all_staff' && active(t))
  if (allStaff) {
    if (allStaff.takes_tickets && !allStaff.has_lead) {
      out.push({
        key: 'all-staff-no-lead',
        text: 'All staff has no lead, so new tickets only reach the bell',
        action: 'Pick a lead for All staff',
        to: teamsPageLink('team', allStaff.id),
      })
    }
    const kinds = (allStaff.receives ?? []).filter((c) => (ROUTED_CATEGORIES as readonly string[]).includes(c))
    if (kinds.length > 0) {
      out.push({
        key: 'all-staff-receives',
        text: `All staff still receives ${kinds.map((c) => RECEIVES_LABEL[c] ?? c).join(', ')}`,
        action: 'Change where tickets go',
        to: teamsPageLink('routes'),
      })
    }
  }
  return out
}

/** The list. Nothing at all when there is nothing to say. One column of rows,
 *  the same rows the Master dashboard's Needs attention list draws, so the
 *  two places read alike. */
export default function SetupPrompts({ prompts, className = '' }: {
  prompts: SetupPrompt[]
  className?: string
}) {
  if (prompts.length === 0) return null
  return (
    <ul aria-label="Setup prompts" className={`${TODO_LIST} ${className}`}>
      {prompts.map((p) => (
        <li key={p.key} className={`${TODO_ROW} ${TODO_TONE.warn}`} data-prompt={p.key}>
          <Icon name="alert-triangle" size="sm" className={TODO_ROW_ICON} />
          <span className={TODO_ROW_T}>{p.text}.</span>
          <Link to={p.to} className={TODO_ROW_BTN} aria-label={p.actionFull} title={p.actionFull}>{p.action}</Link>
        </li>
      ))}
    </ul>
  )
}
