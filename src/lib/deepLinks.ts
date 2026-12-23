import type { AppNotification, NotificationType, WorklistSectionName } from './types'

/**
 * The one link module: the address builders -- `officeLink(id, section)` and
 * `worklistLink(list)` -- and the one notification map, `notificationLink(n)`,
 * typed `satisfies Record<NotificationType, ...>` so a notification type
 * without a link fails the build.
 *
 * Tickets add `ticketLink(id, messageId?)`, `teamsLink()`, `queueLink(teamId)`,
 * their notification types and the folding rule here, not in a second
 * module.
 *
 * Every builder returns an in-app path (a leading "/"), never an absolute
 * URL, and never carries a patient's details: ids and fixed codes only.
 */

// ─── Offices ────────────────────────────────────────────────────────────────

/** The sections of an office record a link may point at: the Ages line and
 *  the subspecialty line. */
export const OFFICE_SECTIONS = ['ages', 'subspecialty'] as const
export type OfficeSection = (typeof OFFICE_SECTIONS)[number]

/** The office page, or one of its sections: `/offices/12#ages`. */
export function officeLink(id: number, section?: OfficeSection): string {
  return section ? `/offices/${id}#${section}` : `/offices/${id}`
}

/** The office page's address that opens its Suggest a change form: `/offices/12#change`. */
export const CHANGE_HASH = '#change'
export function officeChangeLink(id: number): string {
  return `/offices/${id}${CHANGE_HASH}`
}

/** The element id a section's line carries on the record, which the page
 *  scrolls to when its address names the section. */
export function officeSectionAnchor(section: OfficeSection): string {
  return `office-section-${section}`
}

/** The section an address's hash names ("#ages"), or null for anything else
 *  -- including a hash-routed path ("#/offices/12"), which is not a section. */
export function officeSectionFromHash(hash: string): OfficeSection | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  return (OFFICE_SECTIONS as readonly string[]).includes(raw) ? (raw as OfficeSection) : null
}

// ─── The Data quality worklists ─────────────────────────────────────────────

const WORKLISTS: readonly WorklistSectionName[] = ['no_town', 'town_unmatched', 'no_insurance', 'ages_to_confirm']

/** The Data quality tab, opened on one list:
 *  `/catalog?tab=quality&list=ages_to_confirm`. */
export function worklistLink(list: WorklistSectionName): string {
  return `/catalog?tab=quality&list=${list}`
}

/** The list a worklist address names, or null when it names none this
 *  client knows (an unknown value falls back, it never blanks the tab). */
export function worklistFromParams(params: URLSearchParams): WorklistSectionName | null {
  const raw = params.get('list')
  return raw !== null && (WORKLISTS as readonly string[]).includes(raw) ? (raw as WorklistSectionName) : null
}

// ─── Tickets ────────────────────────────────────────────────────────────────

/** A ticket or team id as the server issues them: letters, digits and dashes,
 *  never a slash, a space or typed text. Anything else builds no link. */
const ID_RE = /^[A-Za-z0-9-]{1,64}$/

/** The Tickets page, with no view chosen (For me). */
export const TICKETS_LINK = '/tickets'

/** Master triage's queue on the Tickets page. */
export const TRIAGE_LINK = '/tickets?view=triage'

/** One ticket: `/tickets/<id>`, or a message on it (`#message-7`), which the
 *  ticket page scrolls to. Null for anything that is not an id. */
export function ticketLink(id: string, messageId?: number): string | null {
  if (!ID_RE.test(id)) return null
  const message = wholeId(messageId)
  return message !== null ? `/tickets/${id}#message-${message}` : `/tickets/${id}`
}

/** The element id a message carries on the ticket page. */
export function ticketMessageAnchor(messageId: number): string {
  return `message-${messageId}`
}

/** Settings > My teams, where `team_access_changed` leads. */
export function teamsLink(): string {
  return '/settings?tab=teams'
}

/** One team's tab on the Tickets page (a folded "3 new in Referrals" opens
 *  it). The Tickets page itself for anything that is not an id. */
export function queueLink(teamId: string): string {
  return ID_RE.test(teamId) ? `/tickets?view=team&team=${teamId}` : TICKETS_LINK
}

// ─── Notifications ──────────────────────────────────────────────────────────

function wholeId(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null
}

type NotificationLinkFn = (n: AppNotification) => string | null

/** A ticket notification opens its ticket. */
const toTicket: NotificationLinkFn = (n) =>
  typeof n.payload.ticket_id === 'string' ? ticketLink(n.payload.ticket_id) : null

/**
 * Where each notification type leads: straight to what it is about. Null when the payload does not say where (a type's summary notice).
 * One entry per `NotificationType`; the `satisfies` below is the build check.
 */
export const NOTIFICATION_LINKS = {
  change_request_approved: () => '/requests',
  change_request_rejected: () => '/requests',
  ticket_reply: toTicket,
  ticket_status_changed: toTicket,
  ticket_new: toTicket,
  ticket_moved_in: toTicket,
  ticket_escalated: toTicket,
  ticket_assigned: toTicket,
  team_access_changed: () => teamsLink(),
  phi_removed: (n) => {
    const office = wholeId(n.payload.office_id)
    if (office !== null) return officeLink(office)
    // A ticket notice carries `ticket_id` and `number`; an older one carries
    // only the filing date.
    const ticket = toTicket(n)
    if (ticket !== null) return ticket
    return n.payload.ticket_filed ? `${TICKETS_LINK}?view=raised` : null
  },
  security_alert: () => '/master?tab=logs',
  // An earlier version's notice about a request opens Updates and data.
  request_checked: () => '/requests',
} satisfies Record<NotificationType, NotificationLinkFn>

/** Every `NotificationType`, read off the map (so a test can walk them). */
export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_LINKS) as NotificationType[]

/** The in-app path a notification leads to, or null. A type this client
 *  has no entry for (a newer server, mid-deploy) has no link, never a guess. */
export function notificationLink(n: AppNotification): string | null {
  if (!Object.prototype.hasOwnProperty.call(NOTIFICATION_LINKS, n.type)) return null
  const fn: NotificationLinkFn = NOTIFICATION_LINKS[n.type]
  return fn(n)
}

// ─── Folding ────────────────────────────────────────────────────────────────

/** One pop-up: a notification of its own, or several new tickets for one
 *  queue folded into "3 new in Referrals". */
export type ToastItem =
  | { kind: 'single'; notification: AppNotification }
  | { kind: 'fold'; key: string; teamId: string; teamName: string; ids: number[]; count: number; link: string }

const FOLDED_TYPES: ReadonlySet<NotificationType> = new Set(['ticket_new', 'ticket_moved_in'])

/**
 * Which undismissed notifications pop up, and how.
 * Two or more undismissed `ticket_new` or `ticket_moved_in` rows for one
 * queue show as one item that opens the queue; the rows stay separate in the
 * bell, and dismissing the fold dismisses every row it holds. A `quiet` row
 * (a lead-less All staff) never pops at all: it reaches the bell and For me
 * only. Folding is client-side; order follows the first row of each group.
 */
export function foldNotifications(rows: readonly AppNotification[]): ToastItem[] {
  const live = rows.filter((n) => n.dismissed_at === null && n.payload.quiet !== true)
  const groups = new Map<string, AppNotification[]>()
  for (const n of live) {
    const team = n.payload.team_id
    if (!FOLDED_TYPES.has(n.type) || typeof team !== 'string' || !team) continue
    groups.set(team, [...(groups.get(team) ?? []), n])
  }
  const out: ToastItem[] = []
  const placed = new Set<string>()
  for (const n of live) {
    const team = n.payload.team_id
    const group = FOLDED_TYPES.has(n.type) && typeof team === 'string' ? groups.get(team) : undefined
    if (group && group.length >= 2) {
      if (placed.has(team as string)) continue
      placed.add(team as string)
      const named = group.find((g) => typeof g.payload.team_name === 'string')
      out.push({
        kind: 'fold', key: `fold:${team}`, teamId: team as string, teamName: named?.payload.team_name ?? '',
        ids: group.map((g) => g.id), count: group.length, link: queueLink(team as string),
      })
      continue
    }
    out.push({ kind: 'single', notification: n })
  }
  return out
}
