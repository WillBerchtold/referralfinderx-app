/**
 * The Master dashboard's arithmetic, kept apart from the cards so each rule
 * can be tested on its own. Everything here is computed in the browser from
 * reads the dashboard already makes; nothing here asks the server for
 * anything.
 */
import type { ChangeRequest } from '../../../lib/types'
import type { TicketRow } from '../../../lib/ticketsApi'
import { serverMs } from '../../../lib/serverTime'
import { formatDay } from '../../../lib/dates'

export const DAY_MS = 86_400_000

/** The four periods the header offers (mock-up: 7 days, 30 days, 90 days, 12 months). */
export const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '12 months' },
] as const

/** "last 30 days", "last 12 months". */
export function periodSentence(days: number): string {
  return days === 365 ? 'last 12 months' : `last ${days} days`
}

export function greeting(now: Date, name: string | null | undefined): string {
  const h = now.getHours()
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  const first = (name ?? '').trim().split(/\s+/)[0]
  return first ? `${part}, ${first}` : part
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US')

/** "24 Sep", the dashboard's short date. */
export function shortDate(d: Date): string {
  return formatDay(d, { year: 'never' })
}

// ─── Needs you today ──────────────────────────────────────────────────────

/** Pending requests: how many, and how long the oldest has waited. */
export function pendingSummary(rows: readonly ChangeRequest[], now: number): { count: number; line: string } {
  const pending = rows.filter((r) => r.status === 'Pending')
  if (pending.length === 0) return { count: 0, line: '' }
  const oldest = Math.min(...pending.map((r) => serverMs(r.created_at)).filter((t) => !Number.isNaN(t)))
  if (!Number.isFinite(oldest)) return { count: pending.length, line: '' }
  const days = Math.max(0, Math.floor((now - oldest) / DAY_MS))
  const line = days === 0
    ? (pending.length === 1 ? 'It came in today.' : 'The oldest came in today.')
    : `${pending.length === 1 ? 'It has' : 'The oldest has'} waited ${days} ${plural(days, 'day')}.`
  return { count: pending.length, line }
}

// ─── Suggested changes: the backlog chart ─────────────────────────────────

export interface Backlog {
  /** Local midnight of each day, oldest first. */
  days: Date[]
  /** Waiting for review at the end of each day. */
  waiting: number[]
  /** Reviewed (approved or turned down) on each day. */
  reviewed: number[]
}

/**
 * Waiting and reviewed per day over the period, from every request
 * (`/change-requests?status=all`: `created_at`, `processed_at`). A request
 * waits at the end of a day when it came in before that day ended and was
 * not yet decided. One pass over the rows (a difference array), so a long
 * history costs no more than a short one.
 */
export function backlog(rows: readonly Pick<ChangeRequest, 'created_at' | 'processed_at'>[], periodDays: number, now: Date): Backlog {
  const n = Math.max(1, periodDays)
  const y = now.getFullYear()
  const m = now.getMonth()
  const d0 = now.getDate() - (n - 1)
  const bounds: number[] = []
  for (let k = 0; k <= n; k++) bounds.push(new Date(y, m, d0 + k).getTime())
  const days = bounds.slice(0, n).map((t) => new Date(t))
  // The day a time falls in: -1 before the window, n after it.
  const dayOf = (t: number): number => {
    if (t < bounds[0]) return -1
    if (t >= bounds[n]) return n
    let lo = 0
    let hi = n
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (t >= bounds[mid]) lo = mid
      else hi = mid
    }
    return lo
  }
  const diff = new Array<number>(n + 1).fill(0)
  const reviewed = new Array<number>(n).fill(0)
  for (const r of rows) {
    const c = serverMs(r.created_at)
    if (Number.isNaN(c)) continue
    const p = r.processed_at ? serverMs(r.processed_at) : NaN
    const ci = dayOf(c)
    const pi = Number.isNaN(p) ? n : dayOf(p)
    // Waiting at the end of day k when ci <= k < pi.
    const lo = Math.max(ci, 0)
    const hi = Math.min(pi, n)
    if (lo < hi) { diff[lo] += 1; diff[hi] -= 1 }
    if (!Number.isNaN(p) && pi >= 0 && pi < n) reviewed[pi] += 1
  }
  const waiting: number[] = []
  let run = 0
  for (let k = 0; k < n; k++) { run += diff[k]; waiting.push(run) }
  return { days, waiting, reviewed }
}

/** The smallest 1, 2 or 5 times a power of ten at or above `raw` (whole numbers). */
export function niceStep(raw: number): number {
  if (raw <= 1) return 1
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10
  return Math.max(1, Math.round(nice * mag))
}

// ─── Tickets ──────────────────────────────────────────────────────────────

export type BarTone = 'accent' | 'warn' | 'no' | 'ink' | 'neutral'

export interface TeamBar { key: string; name: string; count: number; share: number; tone: BarTone }

/** Open tickets per team, largest first. Master triage is drawn in red, the others in turn. */
export function ticketsByTeam(rows: readonly TicketRow[]): TeamBar[] {
  const groups = new Map<string, { name: string; kind: TicketRow['team_kind']; count: number }>()
  for (const t of rows) {
    if (t.status === 'resolved') continue
    const key = t.team_id ?? 'none'
    const g = groups.get(key) ?? { name: (t.team_name ?? '').trim() || 'No team', kind: t.team_kind, count: 0 }
    g.count += 1
    groups.set(key, g)
  }
  const total = [...groups.values()].reduce((a, g) => a + g.count, 0)
  const cycle: BarTone[] = ['accent', 'ink', 'neutral']
  let i = 0
  return [...groups.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name))
    .map(([key, g]) => ({
      key,
      name: g.name,
      count: g.count,
      share: total ? g.count / total : 0,
      tone: g.kind === 'master_triage' ? 'no' as const : cycle[i++ % cycle.length],
    }))
}

