import { createContext, createElement, useContext, useMemo } from 'react'
import type { PillIntent, MessageIntent } from '../ui/statusIntent'
import PersonName, { PersonLine } from '../ui/PersonName'
import { historyTimestamp, whenText } from './history'
import { ROLE_LABEL } from './roles'
import { LOCKED_CATEGORIES, ROUTED_CATEGORIES, teamLabel } from './teamsApi'
import { useNotifications } from './useNotifications'
import type { AppNotification, Role, Ticket, TicketCategory } from './types'
import { BELL_DAYS, type TicketRow, type TicketState, type TriageReason } from './ticketsApi'
import { serverMs } from './serverTime'
import { APP_NAME } from './appName'

/**
 * The words a ticket is described by, in one place.
 *
 * One vocabulary for every screen that shows a ticket -- the Tickets page,
 * a ticket, the Ask or report drawer, the bell and the toasts -- so a state
 * that reads "In progress" in one place never reads "Being worked on" in
 * another. The labels are not the wire values: `data_problem` is what the
 * API stores; "Wrong or missing directory info" is what the person filing
 * has to recognize as their situation.
 */

// ─── Categories ──────────────────────────────────────────────────────────────

export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  data_problem: 'Wrong or missing directory info',
  // "Question", not "How do I…?": those words would read as a second guide link beside the page's own "How do I…?".
  // The stored key stays `question`.
  question: 'Question',
  access: "I can't get in, or need different access",
  bug: 'Something in the app is broken',
  feature_request: 'An idea for the app',
}

/** The one-line explanation under each choice in the drawer. */
export const TICKET_CATEGORY_HINT: Record<TicketCategory, string> = {
  data_problem: 'A phone or fax, address, specialty or insurance answer that does not match reality.',
  question: `How something in ${APP_NAME} works, or whether it can.`,
  access: 'You cannot sign in, or you cannot reach something you think you should.',
  bug: 'An error, a blank screen, a button that does nothing.',
  feature_request: 'Something that would make a daily task less work.',
}

/** The order the drawer offers them in. */
export const TICKET_CATEGORIES: TicketCategory[] = ['data_problem', 'question', 'access', 'bug', 'feature_request']

/** Routed categories go to a team (`ticket_routes`); locked ones to the
 *  clinic's Masters. Re-exported from `teamsApi`, one copy. */
export { LOCKED_CATEGORIES, ROUTED_CATEGORIES }

export const isLockedCategory = (c: TicketCategory) => (LOCKED_CATEGORIES as readonly string[]).includes(c)

/** A category label for a value this client may not know (a newer server). */
export function categoryLabel(value: string | null | undefined): string {
  if (!value) return ''
  return TICKET_CATEGORY_LABEL[value as TicketCategory] ?? value
}

// ─── Names and numbers ───────────────────────────────────────────────────────

/** A team's name, or "Unnamed team (name removed)" once it was cleared.
 *  Re-exported from `teamsApi` so there is one helper. */
export { teamLabel }

/** A person the server could not name (a deleted actor). */
export const SOMEONE = 'Someone'

/** Clinic screens print "#42"; the ReferralFinderX side reads "T-42". */
export function ticketNumberText(n: number | null | undefined): string {
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? `#${n}` : 'a ticket'
}

/** "Rosa" from "Rosa Sample": how a ticket addresses the person who raised
 *  it ("Reply to Rosa"). Empty when there is no name to use. */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? ''
}

/** "RS" from "Rosa Sample", for the round avatar beside a name. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
  return words.map((w) => w[0]).join('').toUpperCase()
}

// ─── No machine codes in front of people ─────────────────────────────────────

/** A hex digest: 32 or more hex characters in a row (an md5, a sha1, a
 *  sha256...), never a word, a phone number or a ticket number. */
const HAS_DIGEST = /[0-9a-f]{32,}/i
const DIGEST = /\b(?:[a-z_]+:)?[0-9a-f]{32,}\b/gi
/** A line that only labels a digest -- "Old sha256: 3f7a…", "hash: bytes:9c…". */
const DIGEST_LINE = /^[ \t]*[^\n:]{0,40}:[ \t]*(?:[a-z_]+:)?[0-9a-f]{32,}[ \t]*(?:\r?\n|$)/gim

/**
 * Ticket text as people should read it: no content hashes. A system ticket's body can quote
 * content hashes; the server writes that text, so the client hides it on
 * display. The rule is
 * narrow: a line that is only a label and a digest goes, and any other digest
 * token is taken out of its sentence. Words and numbers stay.
 */
export function plainTicketText(text: string): string {
  // Text with no digest is returned untouched, spacing and all.
  if (!text || !HAS_DIGEST.test(text)) return text
  return text
    .replace(DIGEST_LINE, '')
    .replace(DIGEST, '')
    .replace(/[ \t]*(?:\(\s*\)|\[\s*\])/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** A subject is empty only after the daily check cleared it. */
export const subjectText = (subject: string) => (subject ? plainTicketText(subject) || subject : 'Subject removed')

/** A message the daily check cleared keeps its row and reads this. */
export const REMOVED_BY_CHECK = 'Removed by the daily check'

// ─── Structured subjects ─────────────────────────────────────────────────────

export const WHATS_WRONG = [
  { key: 'wrong_contact', label: 'Wrong phone or fax' },
  { key: 'moved_or_closed', label: 'Moved or closed' },
  { key: 'not_taking', label: 'Not taking referrals' },
  { key: 'insurance', label: 'Insurance is wrong' },
  { key: 'other', label: 'Something else' },
] as const
export type WhatsWrong = (typeof WHATS_WRONG)[number]['key']

/** "Wrong phone or fax: Sample Cardiology (Main St)": less free text, fewer
 *  places for a patient's details to slip in. */
export function officeSubject(what: WhatsWrong, officeLabel: string): string {
  const label = WHATS_WRONG.find((w) => w.key === what)?.label ?? 'Something else'
  return `${label}: ${officeLabel}`
}

// ─── States ───────────────────────────────────────────────────────────────────

/** Whose eyes: the person who raised it, or the team that works it. */
export type Perspective = 'raiser' | 'team'

type StateFacts = Pick<TicketRow, 'status' | 'submitted_by' | 'raised_by_app' | 'overdue_reason'>

export const isOverdue = (t: Pick<TicketRow, 'status' | 'overdue_reason'>) =>
  Boolean(t.overdue_reason) && t.status !== 'resolved'

/** The design's state words: New (or
 *  Sent, to the person who raised it), In progress, Needs your reply or
 *  Waiting on Rosa, Overdue, Resolved. An overdue ticket reads Overdue; the
 *  reason is printed beside it. */
export function stateLabel(t: StateFacts, who: Perspective): string {
  if (isOverdue(t)) return 'Overdue'
  switch (t.status) {
    case 'open': return who === 'raiser' ? 'Sent' : 'New'
    case 'in_progress': return 'In progress'
    case 'waiting': {
      if (who === 'raiser') return 'Needs your reply'
      const first = t.raised_by_app ? '' : firstName(t.submitted_by)
      return first ? `Waiting on ${first}` : 'Waiting on reply'
    }
    case 'resolved': return 'Resolved'
    default: return 'Sent'
  }
}

/** The five state tones (`.status.new/.prog/.wait/.done/.late`): new rides on the accent, in progress on the blue tag hue,
 *  waiting on the caution ink, resolved on the neutral, overdue on the
 *  declined ink. Always a dot and a word, never color alone. */
export type StateTone = 'new' | 'prog' | 'wait' | 'done' | 'late'

export function stateTone(t: Pick<TicketRow, 'status' | 'overdue_reason'>): StateTone {
  if (isOverdue(t)) return 'late'
  switch (t.status) {
    case 'open': return 'new'
    case 'in_progress': return 'prog'
    case 'waiting': return 'wait'
    default: return 'done'
  }
}

/** The pill intent under each tone. `unknown` is the bare `.status`; the two
 *  tones the shared intents have no word for (new, in progress) set
 *  `--s` / `--s-soft` on it as utilities (see STATE_TONE_CLASS). */
export const STATE_TONE_INTENT: Record<StateTone, PillIntent> = {
  new: 'unknown', prog: 'unknown', wait: 'pending', done: 'unknown', late: 'declined',
}

export const STATE_TONE_CLASS: Record<StateTone, string> = {
  new: '[--s:var(--accent)] [--s-soft:var(--accent-soft)]',
  prog: '[--s:var(--k-test)] [--s-soft:color-mix(in_srgb,var(--k-test)_13%,transparent)]',
  wait: '',
  done: '',
  late: '',
}

/** A state label for a stored value, for the gray event lines. */
export const STATE_WORD: Record<TicketState, string> = {
  open: 'New', in_progress: 'In progress', waiting: 'Waiting on reply', resolved: 'Resolved',
}

// ─── Sending up, Overdue and ReferralFinderX ───────────────────────────────

export const TRIAGE_REASON_LABEL: Record<TriageReason, string> = {
  belongs_to_other_team: 'Belongs to another team',
  needs_master_decision: 'Needs a Master decision',
  might_be_app_problem: 'Might be an app problem',
}
export const TRIAGE_REASONS = Object.keys(TRIAGE_REASON_LABEL) as TriageReason[]

export const OVERDUE_LABEL: Record<string, string> = {
  new_in_team: 'New for over 2 working days',
  new_in_triage: 'New in Master triage for over 2 working days',
  no_progress: 'No progress in 4 working days',
  no_reply: 'No reply in 5 days: resolve or chase',
  moved_often: 'Moved 3 or more times',
  escalated_before_upgrade: 'Sent up before the upgrade',
}

/** The same fact as the person who raised it reads it: OVERDUE_LABEL is
 *  written for the team ("resolve or chase" is theirs to do). `no_reply`
 *  means the ticket has waited on the raiser's answer for over 5 days
 *  (the API's overdue reason), so it is theirs to
 *  answer. */
export const OVERDUE_LABEL_RAISER: Record<string, string> = {
  new_in_team: 'Not picked up yet after 2 working days',
  new_in_triage: 'Not picked up yet after 2 working days',
  no_progress: 'No progress in 4 working days',
  no_reply: 'Waiting on your answer for over 5 days',
  moved_often: 'Moved 3 or more times',
  escalated_before_upgrade: 'Sent up before the upgrade',
}

/** The overdue line for whoever is looking, or '' when it is not overdue. */
export function overdueLabel(t: Pick<TicketRow, 'status' | 'overdue_reason'>, who: Perspective): string {
  if (!isOverdue(t)) return ''
  const words = who === 'raiser' ? OVERDUE_LABEL_RAISER : OVERDUE_LABEL
  return words[t.overdue_reason!] ?? 'Overdue'
}

// ─── For me ───────────────────────────────────────────────────────────────────

/** For me has a fixed meaning, stated under the views. */
export const FOR_ME_MEANING = 'Tickets you hold, and new ones in your team.'
export const FOR_ME_MEANING_MASTER = 'Tickets you hold, and new tickets for the Masters.'
/** Someone who works no team: For me is their own tickets coming back
 *  (the Lite line). */
export const FOR_ME_MEANING_RAISER = 'Your tickets with a new answer, or waiting on you.'

export function forMeMeaning(master: boolean, worksATeam: boolean): string {
  if (master) return FOR_ME_MEANING_MASTER
  return worksATeam ? FOR_ME_MEANING : FOR_ME_MEANING_RAISER
}

/** An empty state that teaches. */
export const TICKETS_EMPTY_TEACHES =
  `When something in ${APP_NAME} is wrong, press Ask or report on any page. Your tickets and their answers ` +
  'show up here.'

// ─── The Filter this page box ───────────────────────────────────────────────

/** Narrows the rows already loaded by words in the subject, in the browser.
 *  Never sends anything, and never enters the page address. */
export function filterRowsByWords<T extends { subject: string }>(rows: readonly T[], words: string): T[] {
  const parts = words.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return [...rows]
  return rows.filter((r) => {
    const subject = (r.subject || '').toLowerCase()
    return parts.every((p) => subject.includes(p))
  })
}

// ─── Toast and bell sentences ───────────────────────────────────────────────

export interface TicketNotificationText {
  intent: MessageIntent
  /** The toast's bold line. */
  title: string
  /** The toast's second line, when the sentence has one. */
  body?: string
  /** The whole sentence, as the bell prints it. */
  sentence: string
}

const TICKET_NOTIFICATION_TYPES = new Set([
  'ticket_new', 'ticket_moved_in', 'ticket_escalated', 'ticket_assigned', 'ticket_reply', 'ticket_status_changed',
  'team_access_changed',
])

/** Whether this client builds its words for the type here. */
export const isTicketNotification = (n: AppNotification) => TICKET_NOTIFICATION_TYPES.has(n.type)

const actorOf = (p: AppNotification['payload']) => {
  if (typeof p.actor_name === 'string') return p.actor_name.trim() || SOMEONE
  return SOMEONE
}
const teamOf = (p: AppNotification['payload']) => teamLabel(typeof p.team_name === 'string' ? p.team_name : '')
const hasTeam = (p: AppNotification['payload']) => typeof p.team_id === 'string' && p.team_id !== ''
const roleWord = (v: unknown) => (typeof v === 'string' && v in ROLE_LABEL ? ROLE_LABEL[v as Role] : '')

/**
 * The sentence for a ticket or team notification, built from the payload's
 * ids and codes and the names `GET /notifications` resolved when read.
 * Never a subject, a body or a note: an older payload that
 * still carries a `subject` is ignored. Null for other types.
 */
export function ticketNotificationText(n: AppNotification): TicketNotificationText | null {
  const p = n.payload
  const num = ticketNumberText(p.number)
  const out = (intent: MessageIntent, title: string, body?: string): TicketNotificationText => ({
    intent, title, body, sentence: body ? `${title}, ${body}` : title,
  })
  switch (n.type) {
    case 'ticket_new': {
      const bits = [categoryLabel(p.category), p.actor_id ? `from ${actorOf(p)}` : ''].filter(Boolean)
      return out('info', `New in ${teamOf(p)}: ${num}`, bits.length ? bits.join(', ') : undefined)
    }
    case 'ticket_moved_in':
      return out('info', `Moved to ${teamOf(p)}: ${num}`, p.actor_id ? `by ${actorOf(p)}` : undefined)
    case 'ticket_escalated': {
      const why = p.reason === 'belongs_to_other_team'
        ? (hasTeam(p) ? `belongs to ${teamOf(p)}` : 'belongs to another team')
        : p.reason === 'needs_master_decision' ? 'needs a Master decision'
          : p.reason === 'might_be_app_problem' ? 'might be an app problem' : ''
      const title = `${actorOf(p)} sent ${num} to Master triage`
      return { intent: 'info', title, body: why || undefined, sentence: why ? `${title}: ${why}` : title }
    }
    case 'ticket_assigned':
      return out('info', `${actorOf(p)} gave you ${num}`)
    case 'ticket_reply': {
      // An older row (before the upgrade) named its author and no actor id.
      const who = p.actor_id ? actorOf(p) : (p.author_name ?? '').trim() || SOMEONE
      const team = p.actor_id && hasTeam(p) ? ` (${teamOf(p)})` : ''
      return out('info', `${who}${team} replied on ${num}`)
    }
    case 'ticket_status_changed': {
      if (p.current === 'waiting') {
        return out('caution', `${hasTeam(p) ? teamOf(p) : actorOf(p)} needs your reply on ${num}`)
      }
      if (p.previous === 'resolved') return out('info', `${actorOf(p)} reopened ${num}`)
      if (p.current === 'resolved') return out('positive', `${actorOf(p)} resolved ${num}`)
      return out('info', `${num} was updated`)
    }
    case 'team_access_changed': {
      const team = teamOf(p)
      const acting = roleWord(p.current)
      const what = p.reason === 'ceiling' ? `${team}'s access level changed.`
        : p.reason === 'membership' ? `You were added to ${team}.`
          : p.reason === 'removed' ? `You were taken off ${team}.`
            : p.reason === 'archived' ? `${team} was closed.`
              : `Your access on ${team} changed.`
      return out('info', acting ? `${what} You work as ${acting}.` : what)
    }
    default:
      return null
  }
}

// ─── The unread dot ─────────────────────────────────────────────────────────

/**
 * The tickets with a bell notice still showing. Not a row field, so it is
 * joined here from the notifications the app already polls: the rows not
 * dismissed, inside the bell's 30-day window, that name a `ticket_id`. No
 * call per row, and no call of its own.
 */
export function unreadTicketIds(rows: readonly AppNotification[], now = Date.now()): Set<string> {
  const since = now - BELL_DAYS * 24 * 60 * 60 * 1000
  const out = new Set<string>()
  for (const n of rows) {
    const id = n.payload?.ticket_id
    if (!id || n.dismissed_at !== null) continue
    const at = serverMs(n.created_at)
    if (Number.isFinite(at) && at < since) continue
    out.add(id)
  }
  return out
}

/** The poller's rows (NotificationsProvider shares every poll's
 *  `GET /notifications` answer), joined here: no read of its own. */
export function useUnreadTicketIds(): ReadonlySet<string> {
  const rows = useNotifications().notifications
  return useMemo(() => unreadTicketIds(rows ?? []), [rows])
}

// ─── The drawer, from anywhere ──────────────────────────────────────────────

/** What the Ask or report drawer opens with: a category, and the item it is
 *  about (an office, from its panel). */
export interface AskOrReportSeed {
  category?: TicketCategory
  about?: { kind: 'office'; id: string; label: string }
}

/** Opens the one Ask or report drawer (AppShell mounts it). Null outside the
 *  shell, where a caller offers no button. */
export const AskOrReportContext = createContext<{ open: (seed?: AskOrReportSeed) => void } | null>(null)

export function useAskOrReport() {
  return useContext(AskOrReportContext)
}

// ─── Times ────────────────────────────────────────────────────────────────────

/** "filed today at 2:14 PM" -- the words someone would say; the exact moment stays in the title attribute. */
export const ticketTime = whenText
export const ticketTimestamp = historyTimestamp

// ─── Escalation ──────────────────────────────────────────────────────────────

/**
 * Who sent the ticket to Master triage and when, with the name through
 * `PersonName`. Written with `createElement` rather than JSX so this stays a
 * `.ts` file. Null for a ticket nobody escalated, so a caller need not repeat
 * the check.
 */
export function EscalationNote(
  { ticket }: { ticket: Pick<Ticket, 'escalated_at' | 'escalated_by'> },
) {
  if (ticket.escalated_at === null) return null
  return createElement(
    PersonLine,
    null,
    createElement('span', null, 'Sent to Master triage by'),
    createElement(PersonName, {
      name: ticket.escalated_by, fallback: 'a reviewer',
    }),
    createElement('span', null, ticketTime(ticket.escalated_at)),
  )
}
