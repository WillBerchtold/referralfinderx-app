import type { ReactNode } from 'react'
import PersonName, { PersonLine } from '../../ui/PersonName'
import Icon from '../../ui/Icon'
import type { TicketEventRow, TicketFull, TicketMessageRow } from '../../lib/ticketsApi'
import { ticketMessageAnchor } from '../../lib/deepLinks'
import {
  REMOVED_BY_CHECK, STATE_WORD, plainTicketText, TRIAGE_REASON_LABEL, categoryLabel, initialsOf, teamLabel, ticketTime,
  ticketTimestamp,
} from '../../lib/tickets'
import type { TicketState, TriageReason } from '../../lib/ticketsApi'
import { serverMs } from '../../lib/serverTime'

/**
 * A ticket's timeline, on the ReferralFinderX design standard: each message a flat card with its author's initials, internal
 * notes on the notice's caution edge (3 px, with the lock line saying it in
 * words), and the muted event lines between them on a small open dot.
 * Every face is the normal roman one.
 *
 * Every name goes through `PersonName`. Team names are resolved by the server
 * when read and printed through `teamLabel`, so a cleared one reads
 * "Unnamed team (name removed)". Nothing here is free text but the
 * messages themselves; a message the daily check cleared keeps its row.
 */

type Entry =
  | { at: string; order: number; kind: 'message'; message: TicketMessageRow }
  | { at: string; order: number; kind: 'event'; event: TicketEventRow }

/* A name inside an event line: the muted ink at 600. */
function Who({ name, fallback = 'Someone' }: { name: string; fallback?: string }) {
  return <PersonName name={name} fallback={fallback} className="font-semibold text-[var(--ds-color-muted)]" />
}

/* A team inside an event line (the spec's `.ev b`): "the Referrals team". */
function Team({ name }: { name: string }) {
  const words = /\b(team|triage)$/i.test(name) || name.endsWith('(name removed)') ? name : `${name} team`
  return <b className="font-semibold text-[var(--ds-color-muted)]">{words}</b>
}

const REASON_WORDS: Record<string, string> = {
  no_worker: 'nobody there could answer tickets',
  archived: 'its team was closed',
  removed: 'they left the team',
  disabled: 'their account was switched off',
  deleted: 'their account was deleted',
  role_changed: 'their level changed',
  ceiling: "the team's access level changed",
  system: 'a change elsewhere in the clinic',
}

function eventLine(e: TicketEventRow): ReactNode {
  const actor = e.actor_kind === 'system' || (!e.actor_id && !e.actor_name)
    ? <span>The app</span>
    : <Who name={e.actor_name} />
  const to = e.to_team_id ? teamLabel(e.to_team_name) : ''
  const from = e.from_team_id ? teamLabel(e.from_team_name) : ''
  const why = e.to_value && REASON_WORDS[e.to_value] ? ` (${REASON_WORDS[e.to_value]})` : ''
  switch (e.type) {
    // The mock-up's first event, under the raiser's own message: where it
    // went, not who sent it (the message above already says who).
    case 'created': return !to || /triage$/i.test(to)
      ? <>Sent to <Team name="Master triage" /></>
      : <>Sent to the <Team name={to} /></>
    case 'routed': return <>It went to {to || 'Master triage'}{why}</>
    case 'taken': return <>{actor} took it</>
    case 'assigned': return <>{actor} gave it to <Who name={e.subject_user_name} /></>
    case 'released': return e.subject_user_id || e.subject_user_name
      ? <>{actor} handed it back from <Who name={e.subject_user_name} />{why}</>
      : <>{actor} handed it back{why}</>
    case 'moved': return <>{actor} moved it{from ? ` from ${from}` : ''}{to ? ` to ${to}` : ''}{why}</>
    case 'sent_to_triage': {
      const reason = e.to_value && e.to_value in TRIAGE_REASON_LABEL ? TRIAGE_REASON_LABEL[e.to_value as TriageReason] : ''
      return (
        <>
          {actor} sent it to Master triage{reason ? `: ${reason.toLowerCase()}` : ''}
          {to ? ` (suggested: ${to})` : ''}
        </>
      )
    }
    case 'asked_raiser': return <>{actor} asked the raiser a question</>
    case 'resolved': return <>{actor} resolved it</>
    case 'reopened': return <>{actor} reopened it</>
    case 'withdrawn': return <>{actor} closed their ticket</>
    case 'raiser_gone': return <>The raiser is no longer here, so it went back to the team</>
    case 'category_changed':
      return <>{actor} changed the kind from {categoryLabel(e.from_value)} to {categoryLabel(e.to_value)}</>
    // Written beside `created` when the ticket asks for a name to be added to the standard list.
    case 'sent_to_vendor': return <>{actor} asked for a name to be added to the list</>
    case 'text_removed': return <>The daily check removed {e.to_value === 'subject' ? 'the subject' : 'a reply'}</>
    default: {
      const state = e.to_value && e.to_value in STATE_WORD ? STATE_WORD[e.to_value as TicketState] : ''
      return <>{actor} updated it{state ? `: ${state}` : ''}</>
    }
  }
}

/* An event line: 13 in the muted ink, 6 in, a 7 open ring in the line colour
   before it (a mark, not a pill), 10 between. */
const EV =
  'flex items-center gap-2.5 px-1.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)] ' +
  "before:size-1.75 before:flex-none before:rounded-[50%] before:border-[length:var(--ds-line-strong)] before:border-[var(--ds-color-line-2)] before:content-['']"

function EventItem({ at, children }: { at: string | null; children: ReactNode }) {
  return (
    <li className={EV}>
      <PersonLine className="min-w-0">
        {children}
        {at && <span title={ticketTimestamp(at)}>· {ticketTime(at)}</span>}
      </PersonLine>
    </li>
  )
}

/* A message: a flat card, 16 in, radius 6, on the second surface inside a
   hairline, with a 32 avatar spanning the header and the text, 4 by 12
   between. An internal note keeps the card and takes the notice's 3 px
   caution edge on the left; the lock line says it in words, so the edge is
   never the only signal. */
const MSG =
  'grid scroll-mt-4 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[var(--ds-radius-m)] border p-4 ' +
  'max-[37.5rem]:p-3'
const MSG_REPLY = 'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)]'
const MSG_NOTE =
  'border-[var(--ds-color-line-2)] border-l-[length:var(--ds-line-cap)] border-l-[var(--ds-color-warn)] ' +
  'bg-[var(--ds-color-surface-2)]'

function MessageCard({ m }: { m: TicketMessageRow }) {
  const note = m.kind === 'note'
  const initials = initialsOf(m.author_name)
  return (
    <li id={ticketMessageAnchor(m.id)} data-kind={m.kind} className={`${MSG} ${note ? MSG_NOTE : MSG_REPLY}`}>
      <span className="avatar row-span-2" aria-hidden="true">
        {initials || <Icon name="user" size="sm" />}
      </span>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[length:var(--fs-14)]">
        <PersonName
          name={m.author_name} fallback="Someone"
          className="font-bold text-[var(--ds-color-ink)]"
        />
        {m.created_at && (
          <span className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]" title={ticketTimestamp(m.created_at)}>
            {ticketTime(m.created_at)}
          </span>
        )}
        {note && (
          <span className="inline-flex items-center gap-1.25 text-[length:var(--fs-12)] font-bold text-[var(--ds-color-warn)]">
            <Icon name="shield" size="sm" />
            Internal note, only your team and Masters see this
          </span>
        )}
      </div>
      {m.removed || !m.body ? (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{REMOVED_BY_CHECK}</p>
      ) : (
        <p className="whitespace-pre-wrap break-words text-[length:var(--fs-14)] leading-[var(--ds-type-lh-read)] text-[var(--ds-color-ink)]">{plainTicketText(m.body)}</p>
      )}
    </li>
  )
}

export default function TicketTimeline({ ticket, className = '' }: { ticket: TicketFull; className?: string }) {
  // The mock-up's order: the raiser's first message (name and time only),
  // then "Sent to the Referrals team". The created event is stamped with that
  // message's time and sorts just after it, whatever the server's clocks say.
  const first = ticket.messages.find((m) => m.from_submitter) ?? ticket.messages[0]
  const entries: Entry[] = [
    ...ticket.messages.map((m): Entry => ({ at: m.created_at ?? '', order: 1, kind: 'message', message: m })),
    ...ticket.events.map((e): Entry => (e.type === 'created' && first?.created_at
      ? { at: first.created_at, order: 1.5, kind: 'event', event: e }
      : { at: e.created_at ?? '', order: 0, kind: 'event', event: e })),
  ]
  // By the moment, not the text: one ticket mixes offset-less event times
  // with `Z` / `+00:00` message times, which sort wrongly as strings.
  const ms = (at: string) => { const t = serverMs(at); return Number.isNaN(t) ? 0 : t }
  entries.sort((a, b) => (ms(a.at) - ms(b.at)) || a.order - b.order)

  return (
    <ol aria-label="Timeline" className={`m-0 grid list-none gap-3 p-0 ${className}`}>
      {entries.map((entry) => {
        if (entry.kind === 'message') return <MessageCard key={`m-${entry.message.id}`} m={entry.message} />
        const e = entry.event
        return (
          <EventItem key={`e-${e.id}`} at={e.created_at}>
            <span>{eventLine(e)}</span>
          </EventItem>
        )
      })}
    </ol>
  )
}
