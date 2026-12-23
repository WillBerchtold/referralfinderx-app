import { Link } from 'react-router-dom'
import type { HistoryChange, HistoryEvent } from '../lib/types'
import {
  clinicListMarkLabel, clinicListMarkWord, closedDayRow, engineSummary, fieldLabel, isClinicListEvent, isEngineEvent,
  keepsOwnSummary, shownSummary, spellCount,
} from '../lib/history'
import { regionUnlessTown } from '../lib/directory'
import Icon from '../ui/Icon'
import PersonName from '../ui/PersonName'
import DirGlyph from '../pages/directory/DirGlyph'

/** The summary the API writes for a direct edit. */
const DIRECT_EDIT_SUMMARY = 'Edited directly'

/**
 * What one decided request actually did, shown the same way wherever it is read
 * — inside a provider record's timeline and inside an expanded changelog row.
 *
 * Three shapes, because a change request has three shapes:
 *
 * - a field or insurance edit, which lists what it set;
 * - a new practice, which lists the sites it opened;
 * - a closure or reopening, whose payload is why and when rather than a map of
 *   office fields.
 *
 * There is no "before" column, and that is deliberate rather than an omission.
 * Nothing records the value a field held at the moment a request was approved
 * (a direct edit leaves an Applied row, but only with the
 * after values), so a reconstructed previous value would be plausible rather
 * than true. What is
 * shown instead is honest at both ends: the value the request carried, and,
 * where the reader is looking at a single office, what that field says today.
 *
 * An engine fill names the engine once, in its summary sentence, and nothing
 * else about where it came from. There is no "Where this came from" box: whatever
 * `provenance` an API sends -- the engine and the day, or an older API's
 * partners, trial and pages -- is never printed. The record's foot already
 * says when the engine verified it.
 */

/**
 * A change as the reader sees it. An office added from the clinic's own list
 * (`clinic_list`) carries its status marks as stored codes; they read in the
 * office card's words, Yes / No / Not recorded, under plain names. Every other change prints as the server sent it.
 */
function shownChange(change: HistoryChange, clinicList: boolean): { label: string; after: string; current: string | null } {
  const mark = clinicList ? clinicListMarkLabel(change.field) : null
  if (mark === null) return { label: fieldLabel(change.field), after: change.after, current: change.current }
  return {
    label: mark,
    after: clinicListMarkWord(change.after),
    current: change.current === null ? null : clinicListMarkWord(change.current),
  }
}

function ChangeRow({ change, rejected, clinicList = false }: { change: HistoryChange; rejected: boolean; clinicList?: boolean }) {
  // `still_applies` is null on the org-wide changelog, where one row can span
  // fifty offices and a single "current value" would be arbitrary.
  const superseded = change.still_applies === false && change.current !== null && !rejected
  const shown = shownChange(change, clinicList)

  return (
    /* `min-w-0` down the chain and wrap-anywhere on the values: a long
       unbroken value (a website URL) breaks inside the box instead of
       setting a grid or flex item's minimum width and pushing the whole
       History section past a 375 screen. */
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 text-[length:var(--fs-14)]">
      <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">{shown.label}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        {/* Struck, never erased -- a rejected value stays legible
            under its red strike. */}
        <span
          data-change-value
          className={`min-w-0 [overflow-wrap:anywhere] ${rejected ? 'struck' : 'font-semibold text-[var(--ds-color-ink)]'}`}
        >
          {/* A blank value is said in muted words, never a bare dash. */}
          {shown.after || <span className="font-normal text-[var(--ds-color-muted)]">Left blank</span>}
        </span>
        {superseded && (
          <>
            <Icon name="arrow-down" size="sm" className="-rotate-90 text-[var(--ds-color-muted)]" />
            {/* A field's value today is prose -- a phone number, a town, a
                note -- so it is set like the value above it rather than in the
                mono meta of the word "now". */}
            <span className="byline min-w-0 [overflow-wrap:anywhere]">now {shown.current || 'blank'}</span>
          </>
        )}
      </span>
    </li>
  )
}

export default function HistoryEventDetail({
  event,
  /** Offices are already named in the row above on the changelog. */
  showOffices = false,
  /** The host line above already says "Applied by the ReferralFinderX data
   *  hygiene engine" (Directory history's card): an engine event's summary
   *  then says only what is left, so the engine is named once. */
  engineNamedAbove = false,
  className = '',
}: {
  event: HistoryEvent
  showOffices?: boolean
  engineNamedAbove?: boolean
  className?: string
}) {
  const rejected = event.outcome === 'rejected'
  const closedDay = closedDayRow(event)
  const hidden = event.office_count - event.offices.length
  /* A direct edit's byline: the server's summary is the plain "Edited
     directly", and the person comes from the event's own `submitted_by`,
     so no name is baked into a sentence. A
     summary an older server wrote with the name in it prints as sent. */
  const directEdit = event.change_type === 'direct_edit' && event.summary === DIRECT_EDIT_SUMMARY
  /* An office added from the clinic's own list: both hosts already
     read "Added from your list on {day}" above this, so the server's
     "Added from your list" is not said a second time. */
  const summary = isClinicListEvent(event)
    ? ''
    : isEngineEvent(event) && !keepsOwnSummary(event)
      ? engineSummary(event.summary, engineNamedAbove)
      : shownSummary(event.change_type, event.summary)

  return (
    <div className={`space-y-2.5 ${className}`}>
      {directEdit ? (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          {DIRECT_EDIT_SUMMARY} by <PersonName name={event.submitted_by} />
        </p>
      ) : summary && (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]" data-history-summary>{summary}</p>
      )}

      {rejected && (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          Submitted but not applied — the directory was left as it was.
        </p>
      )}

      {/* The reason a steward gave, in their own words -- under the decided
          badge rather than folded into the summary above, and only when they
          actually wrote one. Rejecting has never required a reason. */}
      {rejected && event.rejection_reason && (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
          Rejected because {event.rejection_reason}
        </p>
      )}

      {event.changes.length > 0 && (
        <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] px-3 py-2.5">
          {event.changes.map((c) => (
            <ChangeRow key={`${c.kind}-${c.field}`} change={c} rejected={rejected} clinicList={isClinicListEvent(event)} />
          ))}
        </ul>
      )}

      {event.sites.length > 0 && (
        <div>
          <p className="mb-1.5 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">
            {event.sites.length === 1 ? 'Office' : `${event.sites.length} offices`}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {event.sites.map((s) => {
              const region = regionUnlessTown(s.location, s.region)
              return (
                <li key={`${s.location}-${s.region}`} className="chip max-w-full whitespace-normal">
                  <DirGlyph name="pin" />
                  {region ? `${s.location} · ${region}` : s.location}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {event.closure && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[length:var(--fs-14)]">
          <div>
            <dt className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Reason</dt>
            <dd className="text-[var(--ds-color-ink)]">{event.closure.reason || <span className="text-[var(--ds-color-muted)]">Not given</span>}</dd>
          </div>
          {/* The closed day: "Closed on", or for a closing approved ahead of
              its day "Closes" and, once the day came, "Closed ... by Data
              hygiene engine" (a scheduled closure). */}
          {closedDay && (
            <div data-closed-day="">
              <dt className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">{closedDay.term}</dt>
              <dd className="text-[var(--ds-color-ink)]">{closedDay.value}</dd>
            </div>
          )}
          {event.closure.notes && (
            <div className="sm:col-span-2">
              <dt className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Notes</dt>
              <dd className="whitespace-break-spaces text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">{event.closure.notes}</dd>
            </div>
          )}
          {event.closure.successor_office_id !== null && (
            <div className="sm:col-span-2">
              <dt className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Patients went to</dt>
              <dd>
                <Link
                  to={`/offices/${event.closure.successor_office_id}`}
                  className="focus-inset rounded-[var(--ds-radius-s)] text-[var(--ds-color-accent)] hover:underline"
                >
                  Open that office
                </Link>
              </dd>
            </div>
          )}
        </dl>
      )}

      {showOffices && event.offices.length > 0 && (
        <div>
          <p className="mb-1 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">
            {event.office_count === 1 ? 'Office' : `${event.office_count} offices`}
          </p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[length:var(--fs-14)]">
            {event.offices.map((o) => (
              <li key={o.id}>
                <Link
                  to={`/offices/${o.id}`}
                  className="focus-inset rounded-[var(--ds-radius-s)] font-semibold text-[var(--ds-color-accent)] hover:underline"
                >
                  {o.provider_name}
                </Link>
                {o.location && <span className="byline"> · {o.location}</span>}
              </li>
            ))}
          </ul>
          {/* An office removed since the decision still counted toward it. Saying
              so beats a list that quietly does not add up to the number above. */}
          {hidden > 0 && (
            <p className="byline mt-1">
              {hidden === 1
                ? 'Another office is no longer in the directory.'
                : `Another ${spellCount(hidden)} offices are no longer in the directory.`}
            </p>
          )}
        </div>
      )}

      {event.changes.length === 0 && event.sites.length === 0 && !event.closure && (
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          This request recorded no field values.
        </p>
      )}
    </div>
  )
}
