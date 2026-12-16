import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { MASTER_TRIAGE_LINK, TEAMS_SETUP_LINK, type Team, type TicketSummary } from '../../../lib/teamsApi'
import type { TicketRow } from '../../../lib/ticketsApi'
import type { ChangeRequest, CurrentUser, QualityWorklists, WorklistSectionName } from '../../../lib/types'
import { worklistLink } from '../../../lib/deepLinks'
import Icon from '../../../ui/Icon'
import { setupPrompts } from '../SetupPrompts'
import { Card, Shimmer } from './Card'
import { pendingSummary, plural } from './compute'
import type { Read } from './useRead'
import {
  KPI_S, TODO_BTN, TODO_CLEAR, TODO_GRID, TODO_GRID_4, TODO_ITEM, TODO_LIST, TODO_N, TODO_ROW, TODO_ROW_BTN, TODO_ROW_ICON, TODO_ROW_T, TODO_S, TODO_T,
  TODO_TONE,
} from './styles'

interface Todo {
  key: string
  tone: keyof typeof TODO_TONE
  n: ReactNode
  title: string
  sub: string
  action: string
  to: string
  primary?: boolean
}

/** The data-quality lists, most useful first, with how each reads as a to-do. */
const QUALITY: { list: WorklistSectionName; one: string; many: string; plus: (n: number) => string }[] = [
  { list: 'ages_to_confirm', one: 'Office needs its ages confirmed', many: 'Offices need their ages confirmed',
    plus: (n) => `${n} ${plural(n, 'office')} with ages to confirm` },
  { list: 'town_unmatched', one: 'Office has a town not on the town list', many: 'Offices have a town not on the town list',
    plus: (n) => `${n} ${plural(n, 'office')} with a town not on the town list` },
  { list: 'no_town', one: 'Office has no town', many: 'Offices have no town',
    plus: (n) => `${n} ${plural(n, 'office')} with no town` },
  { list: 'no_insurance', one: 'Open office has no insurance answers', many: 'Open offices have no insurance answers',
    plus: (n) => `${n} open ${plural(n, 'office')} with no insurance answers` },
  { list: 'labels_to_decide', one: 'Specialty label to decide', many: 'Specialty labels to decide',
    plus: (n) => `${n} specialty ${plural(n, 'label')} to decide` },
]

function qualityCount(w: QualityWorklists, list: WorklistSectionName): number {
  if (list === 'labels_to_decide') return w.labels_to_decide?.total ?? 0
  return w[list]?.total ?? 0
}

const settled = (r: Read<unknown>) => r.status !== 'loading' || r.data !== null

/**
 * Needs you today (mock-up 4): the changes waiting for review
 * (`/change-requests?status=Pending`, count and oldest), Master triage
 * (`/tickets/summary`: the new tickets no one has picked up, and the overdue
 * one named from the open-ticket read),
 * and the data-quality lists (`/quality/worklists`). Until the clinic has a
 * team of its own, setting teams up leads the list; the teams page's setup
 * prompts (`/users` and the teams) follow the cards as full-width rows on the
 * same surface.
 */
export default function NeedsYouCard({
  pending, summary, worklists, users, teams, openTickets, now,
}: {
  pending: Read<ChangeRequest[]>
  summary: Read<TicketSummary>
  worklists: Read<QualityWorklists>
  users: Read<CurrentUser[]>
  teams: Read<Team[]>
  openTickets: TicketRow[] | null
  now: number
}) {
  const ready = [pending, summary, worklists, users, teams].every(settled)
  const todos: Todo[] = []

  const teamList = teams.data
  if (teamList && !teamList.some((t) => t.kind === 'team' && !t.archived)) {
    todos.push({
      key: 'teams', tone: 'accent', n: <Icon name="users" size="xl" />,
      title: 'Set up your teams',
      sub: 'Your people aren’t sorted into teams yet. Set up teams in five short steps.',
      action: 'Set up teams', to: TEAMS_SETUP_LINK,
    })
  }

  if (pending.data) {
    const p = pendingSummary(pending.data, now)
    if (p.count > 0) {
      todos.push({
        key: 'pending', tone: 'warn', n: p.count, primary: true,
        title: p.count === 1 ? 'Change waiting for review' : 'Changes waiting for review',
        sub: p.line, action: 'Review now', to: '/requests',
      })
    }
  }

  if (summary.data) {
    const triage = summary.data.triage_new ?? 0
    const overdue = summary.data.overdue ?? 0
    const late = (openTickets ?? []).filter((t) => t.overdue_reason)
    const named = overdue === 1 && late.length === 1 && late[0].subject.trim() ? `: “${late[0].subject.trim()}”` : ''
    // "New" is the ticket state no one has picked up yet: the Tickets card
    // counts every open ticket in Master triage, so the two never read alike.
    const overdueLine = overdue > 0
      ? `${overdue} ${plural(overdue, 'ticket')} overdue${named}.`
      : 'None overdue.'
    if (triage > 0) {
      todos.push({
        key: 'triage', tone: 'no', n: triage,
        title: triage === 1 ? 'New ticket in Master triage' : 'New tickets in Master triage',
        sub: `Not picked up yet. ${overdueLine}`, action: 'Open triage', to: MASTER_TRIAGE_LINK,
      })
    } else if (overdue > 0) {
      todos.push({
        key: 'overdue', tone: 'no', n: overdue,
        title: overdue === 1 ? 'Ticket overdue' : 'Tickets overdue',
        sub: named ? `The oldest${named}.` : 'Nothing new in Master triage.', action: 'Open overdue', to: '/tickets?view=overdue',
      })
    }
  }

  if (worklists.data) {
    const w = worklists.data
    const counts = QUALITY.map((q) => ({ q, n: qualityCount(w, q.list) })).filter((x) => x.n > 0)
    if (counts.length > 0) {
      const [main, ...rest] = counts
      const plus = rest.map((x) => x.q.plus(x.n)).slice(0, 2)
      todos.push({
        key: 'quality', tone: 'accent', n: main.n,
        title: main.n === 1 ? main.q.one : main.q.many,
        sub: plus.length ? `Plus ${plus.join(' and ')}.` : 'Open the list to work through them.',
        action: 'Open data quality', to: worklistLink(main.q.list),
      })
    }
  }

  const prompts = teamList && users.data ? setupPrompts({ teams: teamList, users: users.data }) : []
  const count = todos.length + prompts.length

  return (
    <Card
      title="Needs you today" icon="alert-circle" span={12} delay={40}
      aside={ready && count > 0 ? <span className={KPI_S}>{count} {plural(count, 'thing')}</span> : undefined}
    >
      {!ready ? (
        <div className={TODO_GRID_4} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${TODO_ITEM} ${TODO_TONE.calm}`}><Shimmer rows={3} /></div>
          ))}
        </div>
      ) : count === 0 ? (
        <p className={TODO_CLEAR}>
          <Icon name="check-circle" size="md" className="text-[var(--ok)]" />
          Nothing needs you today.
        </p>
      ) : (
        <>
          {todos.length > 0 && (
            <ul className={todos.length === 4 ? TODO_GRID_4 : TODO_GRID} aria-label="Things that need you" data-tour="dashboard-todo">
              {todos.map((t) => (
                <li key={t.key} className={`${TODO_ITEM} ${TODO_TONE[t.tone]}`} data-todo={t.key}>
                  <span className={`${TODO_N} ${typeof t.n === 'number' ? '' : 'text-[var(--accent)]'}`}>{t.n}</span>
                  {/* The title balanced, the note `text-pretty`, as the pair
                      labels and the team note: neither ends on one word alone
                      ("… their ages / confirmed", "… waited 469 / days."). */}
                  <span className={`${TODO_T} text-balance`}>{t.title}</span>
                  <span className={`${TODO_S} text-pretty`}>{t.sub}</span>
                  <Link to={t.to} className={`${TODO_BTN} ${t.primary ? 'btn-primary' : 'btn-secondary'}`}>{t.action}</Link>
                </li>
              ))}
            </ul>
          )}
          {prompts.length > 0 && (
            <ul aria-label="Setup prompts" className={`${TODO_LIST} ${todos.length > 0 ? 'mt-2.5' : ''}`}>
              {prompts.map((p) => (
                <li key={p.key} className={`${TODO_ROW} ${TODO_TONE.warn}`} data-prompt={p.key}>
                  <Icon name="alert-triangle" size="sm" className={TODO_ROW_ICON} />
                  <span className={TODO_ROW_T}>{p.text}.</span>
                  <Link to={p.to} className={TODO_ROW_BTN} aria-label={p.actionFull} title={p.actionFull}>{p.action}</Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  )
}
