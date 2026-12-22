import { addDaysISO, easternTodayISO } from '../lib/dates'
import { isEngineName } from '../lib/systemActor'
import type { ChangeRequest, CurrentUser, HistoryEvent, Office } from '../lib/types'
import { FIXTURE_CUSTOM_COLUMNS, FIXTURE_NOTES, FIXTURE_SNAPSHOTS, areaRows, setFixtureRequestChecks } from './fixtureApi'
import {
  FIXTURE_TEAMS, FIXTURE_TEAM_MEMBERS, changeRequests, fixtureLogs, fixtureProfile, fixtureTicketNotifications,
  fixtureTickets, fixtureUsers, historyEvents, offices, savedFilters, setAges,
} from './fixtureData'

/**
 * The public demo's clinic: the sample data, settled into a clinic that keeps
 * up. The sample itself is a worst case on purpose (hundreds waiting, names as
 * long as they come, fixed days in 2026) because the tests and the layout
 * checks need one. A visitor should see an ordinary clinic on the day they
 * visit, so this runs once, before the demo's first read:
 *
 * - every day moves to end today, and a closing still ahead stays ahead;
 * - a few requests and tickets are waiting, and the rest are done;
 * - checks and changes are credited to people, since a clinic's own copy has
 *   no connected data source;
 * - the stretched names are ordinary ones.
 *
 * Everything is worked out from the row itself, never at random, so two visits
 * on one day see the same clinic.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR

// ─── The days ───────────────────────────────────────────────────────────────

/** The last day the generated rows run to, and the last day written by hand after it. */
const LAST_GENERATED = Date.parse('2026-09-27T12:00:00Z')
const LAST_WRITTEN = Date.parse('2026-10-28T14:00:00Z')
/** The days between the two are drawn into the last three before today. */
const TAIL = 3 * DAY

/** A sample time as the demo shows it. Order is kept: what came first still does. */
export function movedTime(t: number, now: number): number {
  if (t > LAST_WRITTEN) return now + (t - LAST_WRITTEN)
  if (t <= LAST_GENERATED) return now - TAIL - (LAST_GENERATED - t)
  return now - TAIL + ((t - LAST_GENERATED) / (LAST_WRITTEN - LAST_GENERATED)) * (TAIL - HOUR)
}

const STAMP = /^\d{4}-\d\d-\d\d(T[\d:.]+Z)?$/

/** Moves every date in `node`, in place, each object once. */
function moveDates(node: unknown, move: (t: number) => number, seen: WeakSet<object>): void {
  if (typeof node !== 'object' || node === null || seen.has(node)) return
  seen.add(node)
  const row = node as Record<string, unknown>
  for (const [key, value] of Object.entries(row)) {
    if (typeof value !== 'string') moveDates(value, move, seen)
    else if (STAMP.test(value)) {
      const moved = new Date(move(Date.parse(value))).toISOString()
      row[key] = value.includes('T') ? moved : moved.slice(0, 10)
    }
  }
}

const ago = (now: number, days: number) => new Date(now - days * DAY).toISOString()

// ─── The people ─────────────────────────────────────────────────────────────

/** The people the requests and tickets name, as accounts: Advanced first, then Basic. */
const ADVANCED = ['Dana Whitmore', 'Priya Ashdown', 'Jordan Castellano', 'Rowan Delgado']
const BASIC = [
  'Dev Marlowe', 'Rosa Kestrin', 'Maureen Holloway', 'Morgan Ibarra', 'Reese Okafor', 'Avery Sorensen',
  'Quinn Tavares', 'Skyler Marchetti',
]
/** What fills most of a clinic's log. The rest of what it can hold happens now and then. */
const EVERYDAY = new Set(['auth.sign_in', 'auth.sign_out', 'office.updated', 'office.verified', 'change_request.approved', 'ticket.created', 'ticket.resolved'])
const CHECKED_BY = ['Dana Whitmore', 'Priya Ashdown', 'Casey Faulkner', 'Jordan Castellano']

function settlePeople(): void {
  const seats = Object.values(FIXTURE_TEAM_MEMBERS)
  const rename = (u: CurrentUser | undefined, name: string) => {
    if (!u) return
    u.display_name = name
    u.username = name.toLowerCase().replace(' ', '.')
    if (u.email) u.email = `${u.username}@example.com`
    for (const seat of seats.flat()) if (seat.user_id === u.id) seat.name = name
  }
  const active = fixtureUsers.filter((u) => u.id !== fixtureProfile.id && !u.disabled_at)
  const byRole = (role: CurrentUser['role']) => active.filter((u) => u.role === role)
  const advanced = byRole('steward'), basic = byRole('staff')
  ADVANCED.forEach((name, i) => rename(advanced[i], name))
  BASIC.forEach((name, i) => rename(basic[i], name))
  for (const log of fixtureLogs) {
    if (!EVERYDAY.has(log.event_type) && log.id % 30 !== 0) Object.assign(log, { event_type: 'auth.sign_in', details: {} })
    const user = fixtureUsers.find((u) => u.id === log.user_id)
    if (user) log.user_email = user.email
  }

  // Everyone is on a team, and every team has a lead.
  const everyone = FIXTURE_TEAM_MEMBERS['fx-all-staff']
  const seated = new Set(seats.flat().map((m) => m.user_id))
  for (const u of active) {
    if (u.role === 'owner' || seated.has(u.id)) continue
    everyone.push({
      user_id: u.id, name: u.display_name || u.username, granted_role: 'Lite', team_role: 'Lite',
      is_lead: false, can_work: false, disabled: false,
    })
  }
  const named: Record<string, string> = { 'fx-site-a': 'Front desk', 'fx-long-name': 'Developmental pediatrics' }
  for (const team of FIXTURE_TEAMS) {
    team.name = named[team.id] ?? team.name
    const members = FIXTURE_TEAM_MEMBERS[team.id]
    if (!members) continue
    const spare = members.length ? undefined : FIXTURE_TEAM_MEMBERS['fx-referrals'].pop()
    if (spare) members.push(spare)
    if (!members.some((m) => m.is_lead)) members[0].is_lead = true
    team.has_lead = true
    if (team.ceiling !== 'lite') team.takes_tickets = true
  }
  for (const n of fixtureTicketNotifications) {
    const id = n.payload.team_id
    if (typeof id === 'string' && named[id]) n.payload.team_name = named[id]
  }
}

// ─── The offices ────────────────────────────────────────────────────────────

const CHILDREN = /pediatric/i

/** One office's checks and ages. One in six is still to be checked, and about one in ninety keeps its ages unconfirmed. */
function settleOffice(o: Office, now: number): void {
  if (o.verified_at || (!o.is_closed && o.updated_at !== o.created_at && o.id % 6 !== 0)) {
    if (isEngineName(o.verified_by ?? '') || !o.verified_by) o.verified_by = CHECKED_BY[o.id % CHECKED_BY.length]
    o.verified_at = ago(now, 2 + ((o.id * 53) % 750) / 10)
    o.updated_at = o.verified_at
  } else if (o.updated_at !== o.created_at) {
    // (An office added from a list this week keeps the day it was added.)
    o.updated_at = ago(now, 4 + ((o.id * 37) % 1700) / 10)
  }
  o.insurance_verified = null
  const rows = o.age_ranges ?? []
  if (o.is_closed || o.id % 90 === 0 || rows.some((r) => !r.program)) return
  const seen: [number, number | null] = CHILDREN.test(`${o.specialty} ${o.subspecialty}`)
    ? [0, 216]
    : o.pedi === 'accepted' ? [0, null] : [216, null]
  setAges(o, [seen, ...rows.map((r): [number, number | null, string?] => [r.min_age_months, r.under_age_months, r.program ?? undefined])])
}

// ─── Requests, history and tickets ──────────────────────────────────────────

/** The six written by hand, one of each kind, and how many days ago each came in. */
const WAITING: Record<string, number> = { 'cr-2': 0.1, 'cr-7': 0.8, 'cr-3': 1.2, 'cr-9': 1.9, 'cr-8': 2.7, 'cr-5': 3.4 }

function settleRequests(now: number): void {
  changeRequests.forEach((r, i) => {
    if (r.id in WAITING) {
      r.created_at = ago(now, WAITING[r.id])
      // Counted from today where it is written, so it is not a sample day to move.
      if (r.payload.closed_on) r.payload.closed_on = addDaysISO(easternTodayISO(), 21)
      return
    }
    if (!r.id.startsWith('cr-bulk-')) return
    if (r.status === 'Pending') {
      r.status = 'Approved'
      r.processed_by = 'Dana Whitmore'
      r.processed_at = new Date(Date.parse(r.created_at) + (2 + (i % 30)) * HOUR).toISOString()
      r.affected = []
    }
    // A generated closing or check carries a field's change, so it reads as the update it is.
    if (r.change_type !== 'add_offices') {
      r.change_type = 'update'
      r.office_id = r.offices[0].id
      r.office_ids = []
    }
    if (r.status === 'Approved' && !r.changed_count) r.changed_count = 1
    // Some are the visitor's own, decided by someone else.
    if (i % 45 === 0) {
      r.submitted_by = fixtureProfile.display_name
      r.processed_by = 'Dana Whitmore'
    }
    // Decided by someone else, as most are.
    if (r.processed_by === r.submitted_by) r.processed_by = r.submitted_by === 'Priya Ashdown' ? 'Dana Whitmore' : 'Priya Ashdown'
  })
}

/** A decided request as the directory's history lists it. */
function eventOf(r: ChangeRequest): HistoryEvent {
  const approved = r.status === 'Approved'
  return {
    id: `hist-${r.id}`, change_type: r.change_type, outcome: approved ? 'approved' : 'rejected',
    submitted_at: r.created_at, decided_at: r.processed_at, submitted_by: r.submitted_by, decided_by: r.processed_by,
    summary: r.changes_summary, offices: r.offices, office_count: r.offices.length,
    changes: Object.entries(r.payload).map(([field, after]) => ({
      field, kind: 'field', after: String(after), current: approved ? String(after) : null, still_applies: approved ? true : null,
    })),
    sites: [], closure: null, rejection_reason: r.rejection_reason,
  }
}

const HISTORY_ROWS = 60

function settleHistory(): void {
  const byPeople = historyEvents.filter((e) => !isEngineName(e.submitted_by) && !e.closure?.applied_by)
  const decided = changeRequests
    .filter((r) => r.id.startsWith('cr-bulk-') && r.change_type === 'update')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, HISTORY_ROWS)
  historyEvents.splice(0, historyEvents.length, ...byPeople, ...decided.map(eventOf))
}

/** Days ago each ticket still open came in, the newest first. The answered ones count down from below them. */
const OPEN_TICKETS: Record<string, number> = {
  'fx-ticket-46': 0.1, 'fx-ticket-45': 0.6, 'fx-ticket-44': 1.1, 'fx-ticket-43': 1.5, 'fx-ticket-42': 1.9,
}
const FIRST_OPEN = 42
const OFFICE_TICKETS = 8

function settleTickets(now: number): void {
  const subjects = new Set<string>()
  let aboutOffices = 0
  const kept = fixtureTickets.filter((t) => {
    t.overdue_reason = null
    if (t.id in OPEN_TICKETS) return true
    // One of each subject, and a few about offices, all answered.
    if (t.status !== 'resolved' || subjects.has(t.subject)) return false
    if (t.category === 'data_problem' && ++aboutOffices > OFFICE_TICKETS) return false
    subjects.add(t.subject)
    return true
  })
  let n = 0
  for (const t of kept) {
    const open = OPEN_TICKETS[t.id]
    if (open === undefined) {
      t.number = FIRST_OPEN - 1 - n
      t.id = `fx-ticket-${t.number}`
    }
    const asked = ago(now, open ?? 4 + n++ * 2.3)
    t.created_at = asked
    t.resolved_at = open === undefined ? new Date(Date.parse(asked) + (3 + (n % 5) * 4) * HOUR).toISOString() : null
    t.updated_at = t.resolved_at ?? asked
    t.messages.forEach((m, i) => { m.created_at = i === 0 ? asked : t.resolved_at ?? new Date(Date.parse(asked) + 2 * HOUR).toISOString() })
    for (const e of t.events) e.created_at = asked
    if (t.escalated_at) t.escalated_at = asked
  }
  fixtureTickets.splice(0, fixtureTickets.length, ...kept)
  for (const bell of fixtureTicketNotifications) {
    const t = kept.find((k) => k.id === bell.payload.ticket_id)
    if (t) bell.created_at = (bell.type === 'ticket_reply' ? t.messages[1]?.created_at : null) ?? t.created_at ?? bell.created_at
  }
  for (const team of FIXTURE_TEAMS) {
    team.open_tickets = kept.filter((t) => t.team_id === team.id && t.status !== 'resolved').length
  }
}

// ─── All of it ──────────────────────────────────────────────────────────────

/** Undo points are kept for seven days. */
const POINT_DAYS = [0.3, 1.2, 2.6, 4.1, 5.8]

/** Settles the sample. Call it once, before the first read. */
export function settleDemoClinic(now = Date.now()): void {
  moveDates([
    offices, changeRequests, historyEvents, savedFilters, fixtureTicketNotifications, FIXTURE_NOTES, fixtureUsers,
  ], (t) => movedTime(t, now), new WeakSet())
  // The log runs up to this morning.
  moveDates(fixtureLogs, (t) => t + (now - LAST_GENERATED), new WeakSet())
  FIXTURE_SNAPSHOTS.forEach((point, i) => { point.created_at = ago(now, POINT_DAYS[i] ?? 6) })

  settlePeople()
  settleOffices(offices, now)
  settleRequests(now)
  settleHistory()
  settleTickets(now)
  setFixtureRequestChecks(false)

  savedFilters[2].name = 'Pediatric evaluations in Waukesha'
  FIXTURE_CUSTOM_COLUMNS[2].name = 'Interpreter by phone or video'
  areaRows[1].name = 'Eastwyn Shore'
}

/** The same for offices that load later, whose days are already their own. */
export function settleOffices(rows: Office[], now = Date.now()): void {
  for (const o of rows) settleOffice(o, now)
}
