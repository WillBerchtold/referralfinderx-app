import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { HistoryChangeType, HistoryEvent, HistoryOutcome } from '../lib/types'
import {
  CHANGE_TYPE_SLUG, CHANGE_TYPES, changeTypeFromParam, changeTypeLabel, clinicListLine, decidedOn, historyDate, historyTimestamp,
  isClinicListEvent, isEngineEvent, OUTCOME_LABEL, outcomeIntent, practiceName, spellCount,
} from '../lib/history'
import { ENGINE_NAME, isSystemName } from '../lib/systemActor'
import HistoryEventDetail from '../components/HistoryEventDetail'
import { useFaxLine } from '../components/faxLine'
import Alert from '../ui/Alert'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import Pagination from '../ui/Pagination'
import PersonName from '../ui/PersonName'
import Select from '../ui/Select'
import Skeleton from '../ui/Skeleton'
import StatusPill from '../ui/StatusPill'
import HowDoI from '../components/HowDoI'

const PAGE_SIZE = 25

const OUTCOMES: HistoryOutcome[] = ['approved', 'rejected']

const isOutcome = (value: string): value is HistoryOutcome =>
  (OUTCOMES as string[]).includes(value)

/* An engine event's card names the engine once, as one meta item, and
   nothing about how or where it found the value (there is no "Filled from
   the office's website"). The detail under it then says only "Not a user-submitted request." A person's
   change decided by the engine reads "Decided by the ReferralFinderX data
   hygiene engine". */
const ENGINE_APPLIED = `Applied by the ${ENGINE_NAME}`

/* The facts line (as the Tickets rows draw it): 13 in the muted ink, a small dot between
   items (10 either side), none at the start of a line. Every item carries
   the same 23 lead -- 10, the 3 dot, 10 -- and the row is pulled 23 left
   inside a box that clips sideways only (not a scroll container), so the
   lead of whichever item starts a line is hidden and a dot never hangs. */
const DOTSEP = 'size-0.75 flex-none rounded-[50%] bg-[var(--ds-color-muted)]'

function MetaItem({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2.5 pl-2.5">
      <span className={DOTSEP} aria-hidden="true" />
      <span className="inline-flex min-w-0 max-w-full items-baseline gap-x-1">{children}</span>
    </span>
  )
}

function MetaLine({ children, as: Tag = 'span', ...rest }: {
  children: ReactNode
  as?: 'span' | 'p'
} & Record<`data-${string}`, string>) {
  return (
    <span className="block min-w-0 overflow-x-clip">
      <Tag
        {...rest}
        className="-ml-[1.4375rem] flex flex-wrap items-center gap-y-1 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]"
      >
        {children}
      </Tag>
    </span>
  )
}

/* The place line under a card's office name: 13 in the muted ink. */
const PLACE_LINE = 'mt-0.5 block text-[length:var(--fs-13)] font-normal text-[var(--ds-color-muted)]'

/* ---- the history rows (the shared list rows, as the Tickets
   page draws them): a flat row on the surface inside a hairline at radius 6,
   12 by 16 in; hover edges it in the green. Not a button: the office link and
   the details toggle are its two targets.
   Two tracks: the story on the left, the day it was decided on the right;
   from 760 wide the details toggle moves up into the right track beside the
   office and the names, so a wide row is three lines, not four. */
const CARD =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1.5 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] ' +
  'bg-[var(--ds-color-surface)] px-4 py-3 text-[var(--ds-color-ink)] ' +
  'transition-[border-color] duration-[var(--ds-motion-fast)] hover:border-[var(--ds-color-accent)]'

/* A filter: its word in the muted ink, then the shared small Select (40 tall,
   the 1.5 px form edge, radius 6), the pair kept together so a word never
   sits alone at the end of a line (as the Tickets page's State and Kind).
   On a phone the pair dissolves into the filter row's two columns (words
   left, lists right), so every list starts at the same x. */
function FilterChip({ label, value, onChange, children }: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <span className="contents sm:inline-flex sm:items-center sm:gap-2">
      <label htmlFor={id} className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{label}</label>
      <Select id={id} size="sm" value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </Select>
    </span>
  )
}

/**
 * The organization's changelog: every reviewed decision the directory has taken,
 * newest first.
 *
 * Drawn as the shared list rows: the outcome,
 * the office, both names, and the detail on demand. One column of rows at
 * every width -- nothing clipped, nothing sideways.
 *
 * Advanced and above, gated on the route as well as in the nav — a
 * Lite account that bookmarked this, or followed a colleague's link, would
 * otherwise land on a page whose every call 403s and render it as a stack of
 * errors. The server refuses it either way; this decides what the person sees.
 *
 * Filter and page state live in the URL rather than in component state, for the
 * same reason the catalog tabs do: "the closures approved last quarter" is a
 * view worth being able to send to someone, and a refresh or a Back should not
 * silently return to everything.
 *
 * Deliberately not the activity log. That one records what people *read* —
 * which staff member opened which provider — carries email addresses, and stays
 * Master-only.
 */
export default function DirectoryHistory() {
  const [params, setParams] = useSearchParams()

  const rawType = params.get('type') ?? ''
  const rawOutcome = params.get('outcome') ?? ''
  const rawOffice = params.get('office') ?? ''
  const rawOffset = Number(params.get('offset') ?? '0')

  // Unknown values fall back rather than being sent on: the server refuses a
  // filter value it does not recognise, and a hand-edited URL should land on the
  // unfiltered changelog rather than on an error.
  // `?type=` holds a plain word (`automatic`); an old link's internal name
  // (`harvest_apply`) still reads.
  const changeType = changeTypeFromParam(rawType)
  const outcome = isOutcome(rawOutcome) ? rawOutcome : ''
  const officeId = /^\d+$/.test(rawOffice) ? Number(rawOffice) : undefined
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0

  const [events, setEvents] = useState<HistoryEvent[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    // Any filter change invalidates the page you were on.
    if (key !== 'offset') next.delete('offset')
    setParams(next)
  }

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- reset loading/error state before kicking off the async fetch for the new filters
    setLoading(true)
    setError('')
    api
      .directoryHistory({
        change_type: changeType || undefined,
        status: outcome || undefined,
        office_id: officeId,
        limit: PAGE_SIZE,
        offset,
      })
      .then((page) => { setEvents(page.events); setTotal(page.total) })
      .catch(() => setError('Couldn’t load the directory history. Try again.'))
      .finally(() => setLoading(false))
  }
  useEffect(load, [changeType, outcome, officeId, offset]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = Boolean(changeType || outcome || officeId !== undefined)
  const clearFilters = () => setParams(new URLSearchParams())

  /* The office filter carries an id, not a name. Rather than spend a request
     resolving it, take the name off the first row that mentions it -- which is
     every row, since that is what the filter selected. */
  const filteredOfficeName =
    officeId === undefined
      ? ''
      : events.flatMap((e) => e.offices).find((o) => o.id === officeId)?.provider_name ?? ''

  /* The fax header line (the view in words, then the
     count; empty, loading and error said there too). While a page loads the
     shell's own words stand; a load that failed says so. */
  const sayWords = [
    officeId !== undefined ? `${filteredOfficeName || 'One office'} only` : '',
    changeType ? changeTypeLabel(changeType) : '',
    outcome ? OUTCOME_LABEL[outcome].toLowerCase() : '',
  ].filter(Boolean).join(', ')
  useFaxLine(
    error ? { words: 'The history didn’t load', problem: true }
      : loading ? null
        : {
            words: sayWords ? `${sayWords.charAt(0).toUpperCase()}${sayWords.slice(1)}` : 'Every decision',
            count: { n: total, noun: total === 1 ? 'decision' : 'decisions' },
          },
  )

  const officeCell = (event: HistoryEvent) => {
    // A place name and a sentence about one are prose, not specs.
    //
    // A bulk edit's offices are one practice's sites: once there is
    // more than one and they share a name, the card names the practice rather
    // than one site plus a count -- the count goes on the place line below
    // it, and naming a single site out of several would misname the rest.
    if (event.offices.length === 0) {
      return (
        <span className="text-[var(--ds-color-muted)]">
          {event.office_count === 0 ? 'No office created' : 'No longer in the directory'}
        </span>
      )
    }
    if (event.offices.length > 1) {
      const practice = practiceName(event.offices)
      if (practice) {
        // The reach sits on the place line, where every other card puts
        // its place, not at the head of the names line.
        return (
          <>
            <span>{practice}</span>
            <span className={PLACE_LINE}>Across {spellCount(event.office_count)} offices</span>
          </>
        )
      }
    }
    const [first, ...rest] = event.offices
    const more = Math.max(rest.length, event.office_count - 1)
    return (
      <>
        {/* A 44 target on a phone: the
            link's box grows round its words, centred, from 30rem down. */}
        <Link
          to={`/offices/${first.id}`}
          className="focus-inset inline-flex items-center rounded-[var(--ds-radius-s)] text-[var(--ds-color-ink)] hover:text-[var(--ds-color-accent)] max-[30rem]:min-h-11"
        >
          {first.provider_name}
        </Link>
        {(first.location || more > 0) && (
          <span className={PLACE_LINE}>
            {[first.location, more > 0 ? `and ${spellCount(more)} more` : ''].filter(Boolean).join(' · ')}
          </span>
        )}
      </>
    )
  }

  /** The card's Show / Hide details control. A button rather than a
   *  clickable card: the card already holds a link to the office, and one
   *  target that means two things is a target nobody can use confidently. */
  const detailToggle = (event: HistoryEvent) => {
    const isOpen = expanded === event.id
    return (
      <Button
        size="sm"
        variant="ghost"
        icon="chevron-down"
        onClick={() => setExpanded(isOpen ? null : event.id)}
        aria-expanded={isOpen}
        aria-controls={isOpen ? `history-detail-${event.id}` : undefined}
        className={`-ml-3 min-[47.5rem]:ml-0 [&_svg]:transition-transform [&_svg]:duration-[var(--ds-motion-fast)] motion-reduce:[&_svg]:transition-none ${isOpen ? '[&_svg]:rotate-180' : ''}`}
      >
        {isOpen ? 'Hide details' : 'Show details'}
        {/* Every card's button says the same words, so the accessible name
            has to say which card it belongs to. */}
        <span className="sr-only">
          {' '}of the {changeTypeLabel(event.change_type).toLowerCase()} on{' '}
          {historyDate(decidedOn(event))}
        </span>
      </Button>
    )
  }

  return (
    <div className="page">
      {/* The intro line (the page title above says "Directory history"), then
          the filters as a row that wraps -- never a sideways scroller. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <p className="max-w-[44em] text-[var(--ds-color-muted)]">Every approved or rejected change, newest first.</p>
        {/* The one "How do I…?" on this screen. */}
        <HowDoI ids={['directory-history']} className="max-[30rem]:min-h-[var(--ds-size-touch)]" />
      </div>

      {/* Wide, one row that wraps; on a phone a two-column grid -- the words
          in the first, the lists in the second, Refresh under the lists. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-4">
        <FilterChip
          label="Change type"
          value={changeType}
          onChange={(v) => setParam('type', v ? CHANGE_TYPE_SLUG[v as HistoryChangeType] ?? '' : '')}
        >
          <option value="">All</option>
          {CHANGE_TYPES.map((t) => (
            <option key={t} value={t}>{changeTypeLabel(t)}</option>
          ))}
        </FilterChip>
        <FilterChip label="Outcome" value={outcome} onChange={(v) => setParam('outcome', v)}>
          <option value="">All</option>
          {OUTCOMES.map((o) => (
            <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>
          ))}
        </FilterChip>
        <Button size="md" icon="refresh" onClick={load} disabled={loading} className="col-start-2 justify-self-start sm:ml-auto">
          Refresh
        </Button>
      </div>

      {/* An office filter arrives from an office's History section rather
          than from a control here, so it says so on its own line, with the
          way back beside it -- otherwise the page silently shows one
          office's trail and reads as an empty directory. */}
      {officeId !== undefined && (
        <MetaLine as="p" data-callout="history-office-filter">
          <MetaItem>
            <span className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
              Showing {filteredOfficeName || 'one office'} only
            </span>
          </MetaItem>
          <MetaItem>
            <button
              type="button"
              onClick={() => setParam('office', '')}
              className="focus-inset rounded-[var(--ds-radius-s)] text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)] hover:underline"
            >
              Show all
            </button>
          </MetaItem>
        </MetaLine>
      )}

      {error && (
        <Alert
          intent="negative"
          actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <Skeleton rows={6} rowHeight="6.5rem" />
      ) : events.length === 0 ? (
        error ? null : (
          <EmptyState
            icon="clock"
            title={filtered ? 'Nothing matches these filters' : 'No decisions recorded yet'}
            action={filtered ? <Button icon="x" onClick={clearFilters}>Clear filters</Button> : undefined}
          >
            {filtered
              ? 'Try a different change type or outcome, or clear the filters to see everything.'
              : 'Once a suggested change is approved or rejected, it is recorded here for good.'}
          </EmptyState>
        )
      ) : (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <ul aria-label="Reviewed changes to the directory, newest decision first" data-tour="history-list" className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] list-none gap-2 p-0">
            {events.map((event) => {
              const isOpen = expanded === event.id
              return (
                <li key={event.id} data-event={event.id} className={CARD}>
                  {/* The top line: the outcome, what kind of change, the day
                      it was decided (muted, on the right). */}
                  <div className="col-start-1 row-start-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <StatusPill intent={outcomeIntent(event.outcome)} size="compact">
                      {OUTCOME_LABEL[event.outcome]}
                    </StatusPill>
                    <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">
                      {changeTypeLabel(event.change_type)}
                    </span>
                  </div>
                  <span
                    className="col-start-2 row-start-1 self-center justify-self-end whitespace-nowrap text-[length:var(--fs-13)] tabular-nums text-[var(--ds-color-muted)]"
                    title={historyTimestamp(event.decided_at)}
                  >
                    {historyDate(decidedOn(event))}
                  </span>
                  {/* The office, 15 at 700 -- wrapping, never cut off. */}
                  <div className="col-span-2 row-start-2 min-[47.5rem]:col-span-1 text-[length:var(--fs-15)] leading-[1.35] font-bold [overflow-wrap:anywhere]">
                    {officeCell(event)}
                  </div>
                  {/* The facts: both names, stamped, as segments
                      that wrap rather than clip, with no tooltip. */}
                  <div className="col-span-2 row-start-3 min-w-0 min-[47.5rem]:col-span-1">
                    <MetaLine as="p">
                      {isClinicListEvent(event) ? (
                        /* An office the clinic's own list added:
                           neither a person's nor the engine's. */
                        <MetaItem>{clinicListLine(event)}</MetaItem>
                      ) : isEngineEvent(event) ? (
                        <MetaItem>{ENGINE_APPLIED}</MetaItem>
                      ) : (
                        <>
                          <MetaItem>
                            <>Submitted by <PersonName name={event.submitted_by} /></>
                          </MetaItem>
                          {event.decided_by && (
                            <MetaItem>
                              {isSystemName(event.decided_by) ? `Decided by the ${ENGINE_NAME}` : (
                                <>Decided by <PersonName name={event.decided_by} /></>
                              )}
                            </MetaItem>
                          )}
                        </>
                      )}
                    </MetaLine>
                  </div>
                  {/* Wide: bottom of the right track, pulled 7 down (into the
                      card's 14 foot padding) so the label's line sits on the
                      facts line's -- the 34 button is taller than that 20 line. */}
                  <div className="col-span-2 row-start-4 min-[47.5rem]:col-span-1 min-[47.5rem]:col-start-2 min-[47.5rem]:row-start-2 min-[47.5rem]:row-span-2 min-[47.5rem]:-mb-1.75 min-[47.5rem]:self-end min-[47.5rem]:justify-self-end">
                    {detailToggle(event)}
                  </div>
                  {isOpen && (
                    <div
                      id={`history-detail-${event.id}`}
                      className="col-span-2 mt-1.5 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-3"
                    >
                      <HistoryEventDetail event={event} showOffices engineNamedAbove />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {/* Only when there is somewhere to page to: one page of cards
              needs no "1–5 of 5" and two dead arrows. */}
          {(total > PAGE_SIZE || offset > 0) && (
            <Pagination
              offset={offset}
              pageSize={PAGE_SIZE}
              total={total}
              onOffsetChange={(next) => setParam('offset', next > 0 ? String(next) : '')}
            />
          )}
        </div>
      )}
    </div>
  )
}
