import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { HistoryEvent, OfficeHistory } from '../lib/types'
import {
  changeSentence, clinicListLine, dayMonthYear, decidedOn, historyTimestamp, isClinicListEvent, isEngineEvent, keepsOwnSummary,
  OUTCOME_LABEL, outcomeIntent, VerifierPhrase, whenText,
} from '../lib/history'
import Alert from '../ui/Alert'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import Skeleton from '../ui/Skeleton'
import StatusPill from '../ui/StatusPill'
import PersonName from '../ui/PersonName'
import { ENGINE_NAME, isSystemName } from '../lib/systemActor'
import HistoryEventDetail from './HistoryEventDetail'

const PAGE_SIZE = 10

/**
 * What this record has been through, on the record itself.
 *
 * Advanced (steward) and above. It names who proposed each change and who
 * decided it — the review queue's own information rather than the directory's —
 * so it is gated at the level that already sees that, and the server refuses it
 * for anyone else regardless of what the browser chooses to render.
 *
 * **Collapsed, and it fetches nothing until it is opened.** The section lives at
 * the foot of a panel that is often 24rem wide beside a results table, where an
 * expanded timeline would push the phone number and the insurance grid — the
 * things someone opened the record to read — off the bottom. Not loading until
 * asked also keeps a steward's ordinary provider lookup at the same number of
 * requests it has always been; arrowing down a results list would otherwise fire
 * a history query per row.
 */
/**
 * One name in the byline: a person, or, for the engine (under either of its
 * names), "the ReferralFinderX data hygiene engine" -- a thing rather than a
 * person. Only the engine's own names count as the engine; any other name is a person.
 */
function Actor({ name }: { name: string }) {
  return isSystemName(name) ? <>the {ENGINE_NAME}</> : <PersonName name={name} />
}

function EventItem({ event }: { event: HistoryEvent }) {
  // An engine event names the engine once, in its summary sentence
  // ("Applied by the ReferralFinderX data hygiene engine. Not a
  // user-submitted request."), so it has no byline at all.
  const engine = isEngineEvent(event)
  // An office the clinic's own list added is neither a person's nor
  // the engine's: it reads "Added from your list on {day}", once.
  const fromList = isClinicListEvent(event)
  // Anyone else's change names both people; a decider recorded as the engine
  // reads "decided by the ReferralFinderX data hygiene engine".
  const decider = event.decided_by
  return (
    <li className="relative min-w-0">
      {/* The node on the rail (the practice node: a ring in the accent on
          the page color). The list carries the sequence
          structurally, so a screen reader loses nothing by not seeing it. */}
      <span
        aria-hidden="true"
        className="absolute top-2 -left-6.5 size-2.25 rounded-full border-[length:var(--ds-line-strong)] border-[var(--ds-color-accent)] bg-[var(--ds-color-surface)]"
      />

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className="whitespace-nowrap text-[length:var(--fs-13)] font-bold tabular-nums text-[var(--ds-color-ink)]"
          title={historyTimestamp(event.decided_at)}
        >
          {/* Day first, as the record's insurance line and foot print it. */}
          {dayMonthYear(decidedOn(event))}
        </span>
        <StatusPill intent={outcomeIntent(event.outcome)} size="compact">
          {OUTCOME_LABEL[event.outcome]}
        </StatusPill>
        {/* What the request asked for, in words, not the change type in
            tracked mono capitals: the mono voice is for the Nº and the clock,
            and setting an ordinary phrase in it makes a decision read like a
            log line. */}
        <span className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
          {changeSentence(event.change_type, event.office_count)}
        </span>
      </div>

      {/* Both names, kept forever, as a byline rather than as meta. The
          day heads the row, so it is not said twice. */}
      {fromList && (
        <p className="byline mt-1" data-history-byline>{`${clinicListLine(event)}.`}</p>
      )}

      {!engine && !fromList && (
        <p className="byline mt-1" data-history-byline>
          Submitted by <Actor name={event.submitted_by} />
          {decider && (
            <>, decided by <Actor name={decider} /></>
          )}
          .
        </p>
      )}

      {/* A clinic seed the engine wrote keeps its own summary, which does
          not name the engine -- so the
          engine is named here, once, in place of a person's byline. */}
      {engine && keepsOwnSummary(event) && (
        <p className="byline mt-1" data-history-byline>Applied by the {ENGINE_NAME}.</p>
      )}

      <HistoryEventDetail event={event} className="mt-2" />
    </li>
  )
}

/**
 * `reloadKey`: the record bumps it after a write that changes what the trail
 * says (a scheduled closing day canceled), so a trail already read
 * is read again at once; one not yet read is read fresh when it opens.
 */
export default function OfficeHistorySection({ officeId, reloadKey = 0 }: { officeId: number; reloadKey?: number }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<OfficeHistory | null>(null)
  const [events, setEvents] = useState<HistoryEvent[]>([])
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const panelId = useId()

  // Closing and reopening on the same record keeps what was already fetched;
  // moving to a different record throws it away, or the panel would show the
  // previous provider's trail under the new provider's name.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reset panel state when switching to a different office record so stale data isn't shown
    setOpen(false)
    setData(null)
    setEvents([])
    setOffset(0)
    setError('')
  }, [officeId])

  const load = (nextOffset: number) => {
    setLoading(true)
    setError('')
    api
      .officeHistory(officeId, { limit: PAGE_SIZE, offset: nextOffset })
      .then((page) => {
        setData(page)
        setOffset(nextOffset)
        setEvents((current) => (nextOffset === 0 ? page.events : [...current, ...page.events]))
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'We couldn’t load this office’s history.'))
      .finally(() => setLoading(false))
  }

  const seenReload = useRef(reloadKey)
  useEffect(() => {
    if (seenReload.current === reloadKey) return
    seenReload.current = reloadKey
    // oxlint-disable-next-line react/set-state-in-effect -- a new reload key reads the history again from the server
    if (data !== null) load(0)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new key reads again; data and load as they stand then
  }, [reloadKey])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && data === null && !loading) load(0)
  }
  const loadedAll = data !== null && events.length >= data.total
  // A person's verification is said here; the engine's is left to the foot.
  const showVerifiedLine = Boolean(data?.verification.verified_at) && !isSystemName(data?.verification.verified_by ?? null)

  return (
    /* One surface for the toggle and what it opens: the record's own box
       (OfficeDetailPanel `CARD`, the opaque card -- the surface, the line-2
       hairline, the 6 px corners, no glass edge, no highlight, no shadow).
       The history never
       hangs loose below a bar. */
    <section
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)]"
    >
      <h3 className="tracking-normal">
        {/* The record's section toggle, in the "people" toggle shape: a glyph tile, the title and its count, who can see
            it, and the chevron in the accent at the far end. */}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={panelId}
          className={`focus-inset flex min-h-12 w-full items-center gap-3 rounded-[var(--ds-radius-m)] border-0 bg-transparent py-2 pr-4 pl-2.5
            text-left hover:bg-[var(--ds-color-surface-2)] ${open ? 'rounded-b-none' : ''}`}
        >
          <span className="grid size-7.5 flex-none grid-cols-[minmax(0,1fr)] place-items-center rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-accent-soft)] text-[var(--ds-color-accent)]" aria-hidden="true">
            <Icon name="clock" size="sm" />
          </span>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[length:var(--fs-14)] font-bold text-[var(--ds-color-ink)]">History</span>
            {data !== null && (
              <span className="text-[length:var(--fs-13)] font-medium tabular-nums text-[var(--ds-color-muted)]">
                {data.total} {data.total === 1 ? 'decision' : 'decisions'}
              </span>
            )}
            <span className="text-[length:var(--fs-12)] font-medium text-[var(--ds-color-muted)]">Visible to reviewers</span>
          </span>
          <span className="inline-flex flex-none items-center gap-1 text-[length:var(--fs-13)] font-bold text-[var(--ds-color-accent)]">
            {open ? 'Hide' : 'Show'}
            <Icon
              name="chevron-down"
              size="sm"
              className={`transition-transform duration-[var(--ds-motion-mid)] ease-[var(--ds-ease-out)] ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </h3>

      <div id={panelId} hidden={!open} className="min-w-0 border-t border-[var(--ds-color-line)] px-4 pt-3 pb-4">
        <p className="hint">
          Every reviewed change this office has been through.
        </p>

        {error && (
          <Alert
            intent="negative"
            className="mt-2.5"
            actions={<Button size="sm" icon="refresh" onClick={() => load(offset)}>Try again</Button>}
          >
            {error}
          </Alert>
        )}

        {loading && events.length === 0 && (
          <div className="mt-2.5">
            <Skeleton rows={4} rowHeight="1.75rem" />
          </div>
        )}

        {data && (
          <>
            {/* The state the trail produced, above the trail that produced
                it. No freshness pill: the record's foot already says whether
                and when it was verified, so the trail says only who last
                verified it, and whether it is closed. When the verifier is
                the data hygiene engine the line is left out: the foot names
                the engine and the day already, and with it here a record
                would name the engine four times. */}
            {(showVerifiedLine || data.is_closed) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {showVerifiedLine && (
                  /* "Last verified by Dana Whitmore yesterday". */
                  <span className="byline" data-history-verified>
                    Last verified{' '}
                    {data.verification.verified_by && (
                      <><VerifierPhrase name={data.verification.verified_by} />{' '}</>
                    )}
                    {whenText(data.verification.verified_at)}
                  </span>
                )}
                {data.is_closed && <StatusPill intent="declined" size="compact">Closed</StatusPill>}
              </div>
            )}

            {data.is_closed && data.closure && (
              <p className="byline mt-1">
                {data.closure.closed_on ? `Closed ${dayMonthYear(data.closure.closed_on)}` : 'Closed'}
                {data.closure.reason ? ` — ${data.closure.reason}` : ''}
                {data.closure.recorded_by && (
                  <>. Recorded by <PersonName name={data.closure.recorded_by} />.</>
                )}
              </p>
            )}

            {/* An approved closing still ahead, said as
                the record says it, with who approved it. */}
            {!data.is_closed && data.scheduled_closure && (
              <p className="byline mt-1" data-history-closing>
                {`Closing ${dayMonthYear(data.scheduled_closure.closing_on)}`}
                {data.scheduled_closure.approved_by
                  ? <>. Approved by <PersonName name={data.scheduled_closure.approved_by} />.</>
                  : '.'}
              </p>
            )}

            {events.length === 0 && !loading ? (
              <p className="mt-3 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
                Nothing has been changed on this office yet, by review or directly.
              </p>
            ) : (
              /* The rail: one plain hairline in the line-2 ink, with a ring
                 on it for each decision (no gradient). */
              <ol
                className="relative mt-3.5 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 pl-7.5 before:absolute before:top-2 before:bottom-7.5 before:left-2 before:w-px
                  before:bg-[var(--ds-color-line-2)]
                  before:content-['']"
              >
                {events.map((e) => <EventItem key={e.id} event={e} />)}
              </ol>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {!loadedAll && (
                <Button size="sm" loading={loading} onClick={() => load(offset + PAGE_SIZE)}>
                  Show older
                </Button>
              )}
              <Link
                to={`/history?office=${officeId}`}
                className="focus-inset rounded-[var(--ds-radius-xs)] text-[length:var(--fs-13)] font-semibold
                  text-[var(--ds-color-accent)]"
              >
                Open in Directory history
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
