import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import type { AgeRangeIn, ChangeRequest, ChangeRequestSite, NewValue, PlaceOption, ProposedAgesOut, TakeChoice } from '../lib/types'
import { formatAgeRange, formatRanges } from '../lib/ages'
import { useAuth, hasRole } from '../auth/AuthProvider'
import ConfirmButton from '../components/ConfirmButton'
import Drawer from '../ui/Drawer'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Textarea from '../ui/Textarea'
import Alert from '../ui/Alert'
import SensitiveWarning from '../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../lib/phiGuard'
import Skeleton from '../ui/Skeleton'
import EmptyState from '../ui/EmptyState'
import Pagination from '../ui/Pagination'
import StatusPill from '../ui/StatusPill'
import { statusIntentFor } from '../ui/statusIntent'
import NewValueReview from '../ui/NewValueReview'
import TownField from '../components/TownField'
import { townPickOf, townRefusal, townRefusalSite } from '../lib/townPick'
import VerifiedPanel from '../components/VerifiedPanel'
import { isBeingChecked, takeFor, takenValues, typedWords } from '../lib/verifyTake'
import { Seal } from '../ui/VerificationStamp'
import Icon from '../ui/Icon'
import PersonName from '../ui/PersonName'
import SegmentedControl from '../ui/SegmentedControl'
import { useMediaQuery } from '../lib/useMediaQuery'
import { useTableFit } from '../lib/useTableFit'
import { useToast } from '../ui/Toast'
import { useFaxLine } from '../components/faxLine'
import { regionUnlessTown } from '../lib/directory'
import { Leader, LEDGER_BOX, LEDGER_LABEL, LEDGER_LINE, LEDGER_VALUE, NotRecorded } from './formParts'
import HowDoI from '../components/HowDoI'
import { clockText, easternTodayISO, formatDay } from '../lib/dates'
import { serverDate } from '../lib/serverTime'
import {
  changeSentence, fieldLabel, historyDate, historyTimestamp, practiceName, requestClosedDay, spellCount, spellOrdinal, whenText,
} from '../lib/history'

type Show = 'All' | 'Pending' | 'Mine'

/* The meta line: 13 in the muted ink, a small dot between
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

function MetaLine({ children, as: Tag = 'span', className = '', ...rest }: {
  children: ReactNode
  as?: 'span' | 'p'
  className?: string
} & Record<`data-${string}`, string>) {
  return (
    <span className={`block min-w-0 overflow-x-clip ${className}`}>
      <Tag
        {...rest}
        className="-ml-[1.4375rem] flex flex-wrap items-center gap-y-1 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]"
      >
        {children}
      </Tag>
    </span>
  )
}

/* ---- the request rows (the shared list rows, as the Tickets
   page draws them) --------------------------------------------------------- */

/* One request: a flat row on the surface inside a hairline at radius 6, 12 by
   16 in. Hover edges it in the green; the chosen one is filed forward on the
   second surface with the 3 px green cap (the selected tab's own mark) and
   says so with aria-current. Two lines (results must be dense): the status,
   the practice and the day it was sent on the first, what it asks for and who
   sent it on the second. Where the list is narrower than 24rem (a phone) the
   practice takes a line of its own under the status and the day, so a long
   name is never squeezed into a sliver. The status track is at least as
   wide as the widest status word ("Approved"), so every practice name starts
   at the same x down the list. `content-visibility` lets a page of
   rows paint only what is on screen -- it is not a scroll container, so
   `main` stays the one scroller. */
const CARD =
  'relative grid w-full grid-cols-[minmax(4.75rem,auto)_minmax(0,1fr)_auto] items-baseline gap-x-2.5 gap-y-1 scroll-my-6 ' +
  'rounded-[var(--ds-radius-m)] border px-4 py-3 text-left text-[var(--ds-color-ink)] ' +
  '@max-[24rem]:grid-cols-[minmax(4.75rem,auto)_minmax(0,1fr)] ' +
  '[content-visibility:auto] [contain-intrinsic-size:auto_4.5rem] ' +
  'transition-[border-color,background-color] duration-[var(--ds-motion-fast)] focus-inset'
/* The row's three placed parts: the day (right of the first line), the
   practice (between the status and the day; its own line on a phone) and the
   facts line (the whole second line). */
const CARD_DATE =
  'num col-start-3 row-start-1 justify-self-end whitespace-nowrap text-[length:var(--fs-13)] text-[var(--ds-color-muted)] ' +
  '@max-[24rem]:col-start-2'
const CARD_NAME =
  'col-start-2 row-start-1 min-w-0 text-[length:var(--fs-15)] leading-[1.35] font-bold [overflow-wrap:anywhere] ' +
  '@max-[24rem]:col-span-2 @max-[24rem]:col-start-1 @max-[24rem]:row-start-2'
const CARD_META = 'col-span-3 col-start-1 row-start-2 @max-[24rem]:col-span-2 @max-[24rem]:row-start-3'

/* A far date in the review says its year even in this one ("Sent on 27 Sep
   2026"), so it matches the list row beside it ("27 Sep 2026"); today,
   yesterday and the last week keep their spoken forms. */
const YEAR = { year: 'always' } as const

/* When a request was sent or decided, in the app's one clock: today and
   yesterday read "today at 07:12", the
   24-hour clock the top bar and Logs print, not whenText's 12-hour
   "7:12 AM"; further back, whenText's own words ("on Tuesday", "on 27 Sep
   2026"), which carry no clock. */
function when24h(iso: string | null): string {
  const words = whenText(iso, YEAR)
  const at = serverDate(iso)
  const near = at ? /^(today|yesterday) at /.exec(words) : null
  return near && at ? `${near[1]} at ${clockText(at, '24h')}` : words
}

/** Rows per page of the request list (Directory history pages by the same). */
const PAGE_SIZE = 25
const CARD_OFF =
  'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] hover:border-[var(--ds-color-accent)]'
const CARD_ON =
  'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] shadow-[inset_0_var(--ds-line-cap)_0_var(--ds-color-accent)]'

/* The review's ledger (formParts): the field named in the muted 14, a dotted
   leader, the proposed value in ink at 600 -- never truncated, it wraps
   inside its own track when it must. A box of plain lines (no leader) takes
   the same edge. */
const WELL =
  'rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)]'
const WELL_ROW = LEDGER_LINE
const WELL_LABEL = LEDGER_LABEL
const WELL_VALUE = 'm-0 flex min-w-0 flex-[1_1_8rem] items-baseline justify-end gap-2.5'

/** A list in the review longer than this shows its first rows and a
 *  "Show all" button, so a bulk request's card stays within one screen. */
const LIST_CAP = 6
/** The same for the office chips, which sit several to a line. */
const CHIP_CAP = 8

/* An office or site named as a chip (lists.css `.chip`: 28 tall at radius 6,
   13 size, the second surface inside a hairline): the place in ink at 600,
   what it belongs to muted. Wraps its own words when a name is wider than the
   box: `.chip` is flex-shrink 0 and max-content wide, so the chip may shrink
   (min-w-0, shrink) inside a list as wide as its column (w-full), or a long
   street never wraps. */
const PLACE_CHIP = 'chip min-w-0 max-w-full shrink flex-wrap items-baseline gap-x-1.5 py-1 leading-[1.3] [overflow-wrap:anywhere]'

/**
 * The card's "changes nothing" lines, from a field the server already sends
 * on every request: `changed_count` (0 means approving writes nothing, or
 * wrote nothing). A bulk request whose
 * preview moves only some of its offices says how many ("Changes 7 of 12
 * offices."), from the per-office preview in `affected`. Rejected requests
 * and rows with no count say nothing.
 */
function changesNothingLines(req: ChangeRequest): string[] {
  if (req.status === 'Rejected') return []
  if (req.changed_count === 0) {
    return req.status === 'Pending'
      ? ['This request changes nothing on file.']
      : ['Changed nothing on file.']
  }
  if (req.status === 'Pending' && (req.affected?.length ?? 0) > 1) {
    const moving = req.affected.filter((a) => a.changes.length > 0).length
    if (moving > 0 && moving < req.affected.length) return [`Changes ${moving} of ${req.affected.length} offices.`]
  }
  return []
}

/** Payload keys that are not a detail of their own: the sites list, the
 *  "Clear all ages" flag, which rides beside the `age_ranges` row, and the
 *  three clinic-lead keys (where to look, never an office change: approve
 *  strips them). */
/**
 * A pending close request whose day is after today (Eastern) sets a closing
 * day rather than closing the office now. Each piece of copy is one
 * constant.
 */
const CLOSING_DAY_TITLE = 'This sets a closing day'
const closingDayBody = (day: string) =>
  `The office stays in ordinary search results until ${formatDay(day)}, then leaves them on its own. Nothing is deleted: its notes, insurance and history stay, and it can still be found with “Include closed”.`

/** The closing day a close request set ahead: pending, a day after today
 *  (Eastern); decided, a day after its decision day (Eastern, from
 *  `processed_at`). A rejected one set nothing. Else null, and the notice
 *  reads as it always has. */
function closingDayAhead(r: ChangeRequest): string | null {
  if (r.change_type !== 'close_office' || r.status === 'Rejected') return null
  const day = r.payload.closed_on
  if (typeof day !== 'string' || !day) return null
  const decided = r.status === 'Pending' ? null : serverDate(r.processed_at)
  const from = decided ? easternTodayISO(decided) : easternTodayISO()
  return day > from ? day : null
}


const NOT_A_DETAIL = new Set(['locations', 'age_ranges_cleared', 'group_name', 'group_website', 'same_group_office_id', 'town', 'place'])

/**
 * The remap keys that file a town for a location field --
 * `location` -> `town`/`place`, `locations.<i>.location` -> `locations.<i>.town`/`.place`.
 * They carry ids the API checks, never a value the reviewer reads.
 */
function townKeysFor(field: string): { town: string; place: string } | null {
  if (field === 'location') return { town: 'town', place: 'place' }
  const m = /^locations\.(\d+)\.location$/.exec(field)
  return m ? { town: `locations.${m[1]}.town`, place: `locations.${m[1]}.place` } : null
}

/** A remap key that is a town id rather than a correction a person reads. */
const isTownKey = (key: string) => key === 'town' || key === 'place' || /^locations\.\d+\.(town|place)$/.test(key)

/**
 * The ages a request proposes, in words, one row per target office. `[]`
 * when the request carries no age fields.
 *
 * The server's own `proposed_ages` is the source whenever it is populated:
 * it already covers every target office, in the API's own age
 * words, including an add-office/add-offices request's site (which
 * `affected` leaves out). The fallback below -- built from `affected`'s
 * flattened, office-blind change list, or from the raw payload -- keeps only
 * the first office's `after` and no `before` at all for a bulk request
 * touching more than one office; it is used only for a decided request
 * (the server computes `proposed_ages` and `affected` alike only while
 * Pending) and for an older fixture that predates the field.
 */
function proposedAgesRows(req: ChangeRequest): ProposedAgesOut[] {
  const payload = req.payload
  if (!('age_ranges' in payload) && !('age_ranges_cleared' in payload)) return []
  if (req.proposed_ages && req.proposed_ages.length > 0) return req.proposed_ages
  const blank = { office_id: req.office_id, provider_name: '', location: '' }
  const rows = (req.affected ?? []).flatMap((a) => a.changes.filter((c) => c.field === 'age_ranges'))
  if (rows.length >= 1) return [{ ...blank, before: rows[0].before, after: rows[0].after }]
  if (payload.age_ranges_cleared === true) return [{ ...blank, before: '', after: 'Clears all ages' }]
  const items = (Array.isArray(payload.age_ranges) ? payload.age_ranges : []) as AgeRangeIn[]
  const valid = items.filter((r) => r && typeof r.min_age_months === 'number')
  if (valid.length === 0) return [{ ...blank, before: '', after: 'Not recorded' }]
  const office = valid.filter((r) => r.tag_id === null || r.tag_id === undefined)
  const programs = valid.filter((r) => r.tag_id !== null && r.tag_id !== undefined)
    .sort((a, b) => a.min_age_months - b.min_age_months)
  const parts = [
    ...(office.length ? [formatRanges(office.map((r) => [r.min_age_months, r.under_age_months ?? null] as const))] : []),
    ...programs.map((r) => `${formatAgeRange(r.min_age_months, r.under_age_months ?? null)} (one program)`),
  ]
  return [{ ...blank, before: '', after: parts.join(' · ') }]
}

/** The sites an add_offices request would create, or [] for anything else. */
const sitesOf = (r: ChangeRequest): ChangeRequestSite[] =>
  Array.isArray(r.payload.locations) ? (r.payload.locations as ChangeRequestSite[]) : []

/** Any of the request's checks still out: the request's own, or, for an
 *  `add_offices` request, any site's (not only site 0's). */
const anySiteBeingChecked = (r: ChangeRequest): boolean =>
  isBeingChecked(r.verification) || (r.verification?.sites ?? []).some((s) => isBeingChecked(s.verification))

/** The line over a new practice's sites: "Creates one office named “…”" for
 *  one site, "Creates three offices, all named “…”" (or "both") for more. */
function sitesLine(r: ChangeRequest): string {
  const n = sitesOf(r).length
  const name = typeof r.payload.provider_name === 'string' ? r.payload.provider_name : ''
  if (n === 1) return `Creates one office named “${name}”`
  return `Creates ${spellCount(n)} offices, ${n === 2 ? 'both' : 'all'} named “${name}”`
}

/**
 * The line a card is filed under: the practice this is about, and nothing
 * else. Adding the request's type and its site count would make a title that
 * has to be read rather than recognized -- and, for a bulk update with no
 * single office, there is no office to name. Everything but the name belongs
 * to the sentence beneath it.
 *
 * Names come from the `offices` the list already sends with every row: the
 * queue's load is that one call. Fetching each office by id here -- one
 * request per office in the whole history, all at once -- drains the API's
 * connection pool.
 */
function titleOf(r: ChangeRequest): string {
  const name = typeof r.payload.provider_name === 'string' ? r.payload.provider_name : ''
  if (r.change_type === 'add_offices' || r.change_type === 'add_office') return name || 'New practice'
  // A bulk edit is one practice's sites: named by the shared practice, or by
  // the first office and how many more when they don't share one name.
  if (r.offices?.length === 1) return r.offices[0].provider_name
  if (r.offices?.length > 1) {
    return practiceName(r.offices) ?? `${r.offices[0].provider_name} and ${spellCount(r.offices.length - 1)} more`
  }
  if (r.office_id != null) return `Office ${r.office_id}`
  const n = r.office_ids?.length ?? 0
  return n > 0 ? `${n} offices` : 'Several offices'
}

/** How many records a request reaches -- sites, for a new practice. While a
 *  request is pending the server computes `affected` per office; once decided
 *  the ids are on `office_ids`. */
const officesOf = (r: ChangeRequest) =>
  r.change_type === 'add_offices'
    ? sitesOf(r).length
    : r.offices?.length || r.affected?.length || r.office_ids?.length || (r.office_id != null ? 1 : 0)

/** How many fields it carries. `locations` is the payload's one non-field key,
 *  and `specialty` beside a `specialties` list is the same change twice. */
const detailsOf = (r: ChangeRequest) =>
  Object.keys(r.payload).filter((k) =>
    !NOT_A_DETAIL.has(k) && !(k === 'specialty' && Array.isArray(r.payload.specialties)),
  ).length

/**
 * What it asks for, in words: "A field update, three details", "A closure".
 * Shared with the Directory-history trail (lib/history.ts), which describes
 * the same events after the fact. Outcome-neutral on purpose -- most cards
 * here are pending, and the status on the card says how it was decided.
 */
const summaryOf = (r: ChangeRequest) => changeSentence(r.change_type, officesOf(r), detailsOf(r))

/** Closing an office is a change of state, not a field edit, so it reads as
 *  a decision rather than as a row of key/value pairs. */
const isLifecycle = (r: ChangeRequest) =>
  r.change_type === 'close_office' || r.change_type === 'reopen_office'

/**
 * All / Pending / Mine, in reading order. A non-reviewer's own fetch
 * (api.myChangeRequests) is already just their requests, so Mine would only
 * ever repeat All for them -- it is filtered back out of their control below.
 */
const SEGMENTS: { value: Show; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Mine', label: 'Mine' },
]

/**
 * One request row. Memoised: picking a request changes two rows (the one
 * leaving and the one arriving), so the click's frame re-draws those two and
 * not a 700-row history.
 *
 * The first line: the status (word and dot), the practice, 15 at 700 --
 * wrapping, never cut off -- and the day it was sent, muted on the right
 * (the day comes before the practice in reading order, as it always has).
 * The second: what it asks for and, for a reviewer, who sent it, stamped
 * with their contributor mark and no tooltip,
 * in segments that wrap instead of clipping the mark at 390 or 4:3 widths.
 */
const RequestCard = memo(function RequestCard({ r, on, canReview, onPick }: {
  r: ChangeRequest
  on: boolean
  canReview: boolean
  onPick: (id: string) => void
}) {
  return (
    <button
      type="button"
      aria-current={on ? 'true' : undefined}
      data-request={r.id}
      data-tour="request-row"
      onClick={() => onPick(r.id)}
      className={`${CARD} ${on ? CARD_ON : CARD_OFF}`}
    >
      <span className="col-start-1 row-start-1 flex">
        <StatusPill intent={statusIntentFor(r.status)} size="compact">{r.status}</StatusPill>
      </span>
      <span className={CARD_DATE} title={historyTimestamp(r.created_at)}>
        {historyDate(r.created_at)}
      </span>
      <span className={CARD_NAME}>
        {titleOf(r)}
      </span>
      <MetaLine data-meta="" className={CARD_META}>
        <MetaItem>{summaryOf(r)}</MetaItem>
        {canReview && (
          <MetaItem>
            Submitted by <PersonName name={r.submitted_by} />
          </MetaItem>
        )}
      </MetaLine>
      <StateLine r={r} place="card" />
    </button>
  )
})

/**
 * The sender's line, on each
 * of their request cards (its own row across the card) and atop the open
 * request (a quiet well, role status). The words are the API's `state_line`,
 * printed as written; the icon wears the state (checked, late, unchecked, done) read
 * from `verification` and `status`. Signed "Data hygiene engine" in every
 * state but approved -- after the sentence on a card, on its own line in the
 * well. Nothing when the request has no line (no check, or a reviewer's list).
 */
function StateLine({ r, place }: { r: ChangeRequest; place: 'card' | 'head' }) {
  const say = r.state_line?.trim()
  if (!say) return null
  const done = r.status === 'Approved'
  // "Nothing to compare" is its own state (the muted info
  // circle, `cl-unchecked` as the hook), and wins over a stray `late`.
  const mod = done
    ? 'is-done'
    : r.verification?.unchecked ? 'cl-unchecked'
    : r.verification?.late ? 'is-late'
    : r.verification?.state === 'returned' ? 'is-checked' : ''
  const icon = mod === 'is-done'
    ? <Icon name="check" size="sm" />
    : mod === 'is-checked' ? <Seal kind="engine" />
    : mod === 'cl-unchecked' ? <Icon name="info-circle" size="sm" /> : <Icon name="clock" size="sm" />
  const body = (
    <>
      <span className="av-ico">{icon}</span>
      <span>
        <span className="av-say">{say}</span>
        {!done && <span className="av-sign">{place === 'card' ? ` · ${ENGINE_SIGNATURE}` : ENGINE_SIGNATURE}</span>}
      </span>
    </>
  )
  const cls = `av-line ${place === 'card' ? 'av-card-line' : 'av-head-line'}${mod ? ` ${mod}` : ''}`
  return place === 'card'
    ? <span className={cls} data-state-line="">{body}</span>
    : <div className={cls} role="status" data-state-line="">{body}</div>
}

/** The signature on everything the engine says. */
const ENGINE_SIGNATURE = 'Data hygiene engine'

/** "Show all {n}" / "Show fewer" under a capped list. */
function MoreToggle({ all, total, onToggle }: { all: boolean; total: number; onToggle: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={all ? 'chevron-up' : 'chevron-down'} onClick={onToggle} className="-ml-3">
      {all ? 'Show fewer' : `Show all ${total}`}
    </Button>
  )
}

/** Per-office ledger lines inside the review's ledger (ages per office): its
 *  first LIST_CAP lines, then "Show all {n}" -- the card grows, nothing
 *  scrolls. */
function CappedRows<T>({ rows, keyOf, render }: {
  rows: T[]
  keyOf: (row: T, i: number) => string | number
  render: (row: T) => ReactNode
}) {
  const [all, setAll] = useState(false)
  const shown = all || rows.length <= LIST_CAP ? rows : rows.slice(0, LIST_CAP)
  return (
    <>
      <ul className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] list-none p-0">
        {shown.map((row, i) => (
          <li
            key={keyOf(row, i)}
            className={LEDGER_LINE}
          >
            {render(row)}
          </li>
        ))}
      </ul>
      {rows.length > LIST_CAP && <MoreToggle all={all} total={rows.length} onToggle={() => setAll((v) => !v)} />}
    </>
  )
}

/** The offices a request reaches, as chips several to a line: its first
 *  CHIP_CAP, then "Show all {n}". */
function PlaceChips<T>({ rows, keyOf, render }: {
  rows: T[]
  keyOf: (row: T, i: number) => string | number
  render: (row: T) => ReactNode
}) {
  const [all, setAll] = useState(false)
  const shown = all || rows.length <= CHIP_CAP ? rows : rows.slice(0, CHIP_CAP)
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] justify-items-start gap-1">
      <ul className="m-0 flex w-full min-w-0 list-none flex-wrap gap-1.5 p-0">
        {shown.map((row, i) => (
          <li key={keyOf(row, i)} className={PLACE_CHIP}>{render(row)}</li>
        ))}
      </ul>
      {rows.length > CHIP_CAP && <MoreToggle all={all} total={rows.length} onToggle={() => setAll((v) => !v)} />}
    </div>
  )
}

/**
 * Where the docked review pins beside a long queue (`.tdetail { position:
 * sticky }`). A review that fits in `main` pins 16 below its top (null: the
 * `top-4` class). One taller than the screen pins by its foot instead -- a
 * negative top that leaves Approve and Reject 16 above the bottom edge --
 * rather than hiding them below the screen until the whole queue had been
 * scrolled past. Measured by a ResizeObserver, never in a click's frame.
 */
function useDockTop(el: HTMLElement | null): number | null {
  const [top, setTop] = useState<number | null>(null)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const main = el.closest('main')
    const check = () => {
      const room = main?.clientHeight ?? window.innerHeight
      const over = room - 32 - el.offsetHeight
      setTop(over >= 0 ? null : room - 16 - el.offsetHeight)
    }
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (main) ro.observe(main)
    return () => ro.disconnect()
  }, [el])
  return top
}

export default function ReviewQueue() {
  const { profile } = useAuth()
  const canReview = hasRole(profile, 'steward')

  // All first: the queue opens on everything it holds, and the status on
  // each card says which still need a decision. Pending and Mine narrow.
  const [show, setShow] = useState<Show>('All')
  // The page of the list on screen (its first row's index). A new view starts
  // at its first page.
  const [offset, setOffset] = useState(0)
  const showView = (v: Show) => { setShow(v); setOffset(0) }

  const [requests, setRequests] = useState<ChangeRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Selection and disclosure are two different facts (Search.tsx carries the
  // same split for the office record): closing the drawer only clears this
  // one, so the card stays highlighted and a second click reopens it.
  const [paneOpen, setPaneOpen] = useState(false)
  const [acting, setActing] = useState(false)
  const [remap, setRemap] = useState<Record<string, string>>({})
  /** The town list a new town is filed from (a reviewer's only). */
  const [placeRows, setPlaceRows] = useState<PlaceOption[]>([])
  /** The API's town refusal for a picked town, said as written at the Town picker: the one location it names
   *  (`field` = `locations.<i>.location`), or every picked one when it names none. */
  const [townError, setTownError] = useState<{ words: string; field: string | null } | null>(null)
  // The reviewer's choice per checked field, sent as
  // `take` (never a value). Per request, like the corrections above.
  const [take, setTake] = useState<Record<string, TakeChoice>>({})
  const [rejectReason, setRejectReason] = useState('')
  const [rejectRefusal, setRejectRefusal] = useState<Refusal | null>(null)

  const { toast } = useToast()

  // The body grid, measured: the cards and the review sit side by side only
  // where a 25rem review and a 300px card column both fit (the shared
  // `useTableFit`); below that the review
  // opens as a drawer. `viewportRoomy` is the first-frame answer.
  const gridRef = useRef<HTMLDivElement>(null)
  const { roomForColumn } = useTableFit(gridRef, {
    columnRem: 25,
    tableRem: 18.75,
    viewportRoomy: useMediaQuery('(min-width: 1280px)'),
  })
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null)
  const dockTop = useDockTop(dockEl)

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- reset loading/error before the async fetch for the changed scope
    setLoading(true)
    setError('')
    const fetcher = canReview ? api.listChangeRequests('all') : api.myChangeRequests()
    // The list is the whole load: every row already carries its offices'
    // names (`offices`), so titleOf needs no second fetch.
    fetcher
      .then((data) => setRequests(data))
      .catch(() => setError('Couldn’t load the updates. Try again.'))
      .finally(() => setLoading(false))
  }

  useEffect(load, [canReview]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!canReview) return
    // Read like the other lists: a failed read leaves the picker empty and the select-free row says so.
    Promise.resolve().then(() => api.listPlaces({ scope: 'reference' })).then((r) => setPlaceRows(r.options)).catch(() => {})
  }, [canReview])

  /** All three segments read the same `requests` array: Pending is a status
   *  filter, Mine is submitted_by against the signed-in name, All is
   *  everything the endpoint returned. */
  const visible = useMemo(() => {
    if (show === 'Pending') return requests.filter((r) => r.status === 'Pending')
    if (show === 'Mine') return requests.filter((r) => r.submitted_by === profile?.display_name)
    return requests
  }, [requests, show, profile?.display_name])

  const pendingCount = useMemo(() => requests.filter((r) => r.status === 'Pending').length, [requests])

  /* One page of the view (results must be dense: 25 two-line rows and the
     shared pager, never 700 rows in one list). A view that shrank under the
     page it was on (a decision, a refresh) shows its last page instead. */
  const pageOffset = offset < visible.length ? offset : Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1) * PAGE_SIZE
  const pageRows = visible.slice(pageOffset, pageOffset + PAGE_SIZE)
  const listRef = useRef<HTMLElement>(null)
  const turnPage = (next: number) => {
    setOffset(next)
    // The new page opens at its first row, not under the pager: when the
    // list's top has scrolled up out of main, bring it back to the top
    // (scroll-mt-4 keeps 16 above it). `nearest` did nothing for a list taller
    // than the screen that was already partly in view.
    const list = listRef.current
    const scroller = list?.closest('main')
    if (list && (!scroller || list.getBoundingClientRect().top < scroller.getBoundingClientRect().top)) {
      list.scrollIntoView?.({ block: 'start' })
    }
  }

  const selected = visible.find((r) => r.id === selectedId) ?? null
  /* The review's body follows the pick one render behind (a panel open
     paints its shell first, the heavy content next). The click's own frame only re-draws the two cards that
     change; the review -- the new-value check, the reason box, the two
     confirm buttons -- mounts in a deferred, interruptible render after it. */
  const reviewedId = useDeferredValue(selectedId)
  const reviewed = visible.find((r) => r.id === reviewedId) ?? null

  /** Opens the drawer and selects in one motion -- mirrors Search's
   *  selectOffice, so closing later (paneOpen alone) leaves the card
   *  highlighted rather than forgetting which one it was. Stable, so the
   *  memoised cards keep their props. */
  const selectRequest = useMemo(() => (id: string) => {
    setSelectedId(id)
    setPaneOpen(true)
  }, [])

  /**
   * The review card's foot: where this request sits in the pending queue, or
   * -- once decided -- whether it wrote a line in Directory history. An
   * approved change writes one; a rejection changes nothing and writes none.
   */
  const paneFoot = (() => {
    if (!reviewed) return ''
    if (reviewed.status === 'Pending') {
      // A viewer who cannot decide has no place in
      // the queue to be told about ("First of one waiting." over nothing).
      if (!canReview) return ''
      const pending = requests.filter((r) => r.status === 'Pending')
      const at = pending.findIndex((r) => r.id === reviewed.id)
      if (at === -1) {
        const n = spellCount(pending.length)
        return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${pending.length === 1 ? 'request is' : 'requests are'} waiting.`
      }
      return `${spellOrdinal(at + 1)} of ${spellCount(pending.length)} waiting.`
    }
    return reviewed.status === 'Approved'
      ? 'Applied, and written into the directory’s history.'
      : 'Rejected. Nothing in the directory changed.'
  })()

  // Corrections belong to the request being reviewed; carrying them to the next
  // one would silently rewrite a different payload. The rejection reason is
  // per-request for the same reason.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- corrections and reject reason are per-request; clear them when the selected request changes
    setRemap({})
    setTake({})
    setRejectReason('')
    setRejectRefusal(null)
    setActionError('')
    setTownError(null)
  }, [selectedId])

  /** One checked field's choice, or null to take it back. */
  const setChoice = (field: string, choice: TakeChoice | null) =>
    setTake((t) => {
      if (!choice) { const { [field]: _drop, ...rest } = t; return rest }
      return { ...t, [field]: choice }
    })

  /** One correction for one field, or '' to take it back -- shared by the
   *  new-name review and the check's "Use the checked value". */
  const setCorrection = (field: string, corrected: string) =>
    setRemap((r) => {
      if (!corrected) { const { [field]: _drop, ...rest } = r; return rest }
      return { ...r, [field]: corrected }
    })

  /** A new town's correction is a town from the list: its text
   *  for the line the reviewer reads, its ids under the request's town keys. */
  const setTownCorrection = (field: string, pick: ReturnType<typeof townPickOf>) => {
    const keys = townKeysFor(field)
    if (!keys) return
    setTownError(null)
    setRemap((r) => {
      const { [field]: _f, [keys.town]: _t, [keys.place]: _p, ...rest } = r
      if (!pick) return rest
      return { ...rest, [field]: pick.location, [keys.town]: pick.town, ...(pick.place ? { [keys.place]: pick.place } : {}) }
    })
  }

  /** A Town picker that files `field` (`location` or `locations.<i>.location`) by a town from the list. */
  const townPicker = (field: string, label: string, emptyText: string) => {
    const keys = townKeysFor(field)
    if (!keys) return null
    const id = remap[keys.place] ?? remap[keys.town]
    const error = id && townError && (townError.field === null || townError.field === field) ? townError.words : undefined
    return (
      <TownField
        label={label}
        options={placeRows}
        value={id ? townPickOf(id, placeRows) : null}
        onChange={(pick) => setTownCorrection(field, pick)}
        emptyText={emptyText}
        error={error}
        askLine={false}
      />
    )
  }

  /** The Town picker for a new town's row; undefined for every other kind (the select stays). */
  const townPickFor = (v: NewValue) =>
    (v.kind === 'location' && townKeysFor(v.field) ? townPicker(v.field, 'File it under', `Add “${v.value}” as it is`) : undefined)

  /**
   * A waiting request whose town is text with no town id (and not already a new name above) gets
   * a Town picker under its Town line, so approving it files the office. Null when there is nothing to file.
   */
  const fileTextTown = (req: ChangeRequest, field: string, text: string, typed: unknown, label: string) => {
    if (req.status !== 'Pending' || !canReview || typeof typed === 'string' || !text.trim()) return null
    if (req.new_values?.some((n) => n.field === field)) return null
    return townPicker(field, label, `Keep “${text.trim()}” as typed`)
  }

  const act = async (id: string, action: 'approve' | 'reject') => {
    if (acting) return
    if (action === 'reject') {
      const refusal = refuse({ reason: rejectReason })
      if (refusal) { setRejectRefusal(refusal); return }
    }
    setActionError('')
    setActing(true)
    try {
      const req = requests.find((r) => r.id === id)
      const taken = req ? takenValues(req.change_type, req.verification, take, req.payload) : {}
      await (action === 'approve'
        ? api.approveChangeRequest(id, remap, req ? takeFor(req.change_type, req.verification, take, req.payload) : {})
        : api.rejectChangeRequest(id, rejectReason))
      // A town's ids ride beside its text: one correction, counted once.
      const corrections = Object.keys(remap).filter((k) => remap[k] && !isTownKey(k)).length
        + Object.keys(taken).filter((k) => !remap[k]).length
      toast({
        intent: 'positive',
        title: action === 'approve' ? 'Change applied' : 'Request rejected',
        body: action === 'approve' && corrections
          ? `${corrections} value${corrections === 1 ? '' : 's'} corrected before approval.`
          : undefined,
      })
      setRemap({})
      setTake({})
      setRejectReason('')
      load()
    } catch (e) {
      if (action === 'reject') {
        const serverRefusal = refusalFromError(e)
        if (serverRefusal) { setRejectRefusal(serverRefusal); return }
      }
      // A refused town is said as written at the picker it came from.
      const message = e instanceof Error ? e.message : ''
      const townWords = action === 'approve' && Object.keys(remap).some(isTownKey) ? townRefusal(message) : null
      if (townWords) {
        const site = townRefusalSite(message)
        setTownError({ words: townWords, field: site === null ? null : `locations.${site}.location` })
        return
      }
      setActionError(
        e instanceof ApiError
          ? e.message
          : action === 'approve'
            ? 'Couldn’t apply that change. Nothing was written. Try again.'
            : 'Couldn’t record that rejection. The request is still waiting. Try again.',
      )
    } finally {
      setActing(false)
    }
  }

  /**
   * Shared by the drawer and the docked card so the two can't drift.
   * `withHeading` prints the panel's head -- the status and when it was
   * sent, the practice, the facts line, then the green rule (overlays.css
   * `.panel-head`); the drawer leaves it out because its own header already
   * names the request and carries its status and summary.
   */
  const renderReviewBody = (req: ChangeRequest, withHeading: boolean) => (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" data-tour="request-detail">
      {withHeading && (
        <div className="panel-head pb-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">
            <StatusPill intent={statusIntentFor(req.status)} size="record">{req.status}</StatusPill>
            <span title={historyTimestamp(req.created_at)}>Sent {when24h(req.created_at)}</span>
          </p>
          <h2 className="mt-2 mb-2 text-[length:var(--fs-22)] leading-[var(--ds-type-lh-snug)] font-bold [overflow-wrap:anywhere]">
            {titleOf(req)}
          </h2>
          {/* The only place "submitted by" appears unconditionally -- a
              decided request also names both people near the foot, so that
              second copy is left unhooked and this one is the target. */}
          <MetaLine as="p" data-callout="request-submitter">
            <MetaItem>{summaryOf(req)}</MetaItem>
            <MetaItem>
              Submitted by <PersonName name={req.submitted_by} />
            </MetaItem>
          </MetaLine>
        </div>
      )}

      <StateLine r={req} place="head" />

      {changesNothingLines(req).length > 0 && (
        /* What approving this does, or did, to the record -- read from the
           server's own preview, so a no-op is never mistaken for a change. */
        <div className={`${WELL} grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 px-3 py-2.5`} data-callout="request-changes-nothing">
          {changesNothingLines(req).map((line) => (
            <p key={line} className="hint">{line}</p>
          ))}
        </div>
      )}

      {req.status === 'Pending' && canReview && req.new_values?.length > 0 && (
        <NewValueReview
          values={req.new_values}
          remap={remap}
          onRemap={setCorrection}
          renderPick={townPickFor}
        />
      )}

      {/* The check, for a reviewer, only
          when the request has a job (the sender sees the line above). A
          choice on a checked value is this request's `take`; nothing is
          written until Approve. */}
      {canReview && req.verification && (
        <VerifiedPanel
          verification={req.verification}
          typed={req.payload}
          changeType={req.change_type}
          take={take}
          onTake={req.status === 'Pending' ? setChoice : undefined}
        />
      )}

      {isLifecycle(req) && (() => {
        const ahead = closingDayAhead(req)
        if (ahead) {
          return <Alert intent="caution" title={CLOSING_DAY_TITLE}>{closingDayBody(ahead)}</Alert>
        }
        return (
          <Alert
            intent={req.change_type === 'close_office' ? 'caution' : 'info'}
            title={
              req.change_type === 'close_office'
                ? 'This marks the office closed'
                : 'This reopens a closed office'
            }
          >
            {req.change_type === 'close_office'
              ? 'Approving removes it from ordinary search results. Nothing is deleted: its notes, insurance and history stay, and it can still be found with “Include closed”.'
              : 'Approving returns it to ordinary search results and clears the recorded closure.'}
          </Alert>
        )
      })()}

      {/* The sites come first and as a list: they are what distinguishes the
          records this creates. */}
      {sitesOf(req).length > 0 && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]" data-sites-line="">
            {sitesLine(req)}
          </p>
          <PlaceChips
            rows={sitesOf(req)}
            keyOf={(s, i) => `${s.location}-${i}`}
            render={(s) => {
              // The street a reviewer approves onto the record: read beside
              // the type until the site type carries it.
              const street = (s as ChangeRequestSite & { address_line?: string }).address_line?.trim()
              // The muted region beside the town, or nothing when it would
              // only repeat the town ("Sheboygan Sheboygan County"): the one place
              // helper.
              const region = regionUnlessTown(s.location, s.region)
              return (
                <>
                  {street && <span className="text-[var(--ds-color-muted)]">{street}</span>}
                  <span className="font-semibold text-[var(--ds-color-ink)]">{s.location}</span>
                  {region && <span className="text-[var(--ds-color-muted)]">{region}</span>}
                </>
              )
            }}
          />
          {/* Each site whose town is text only, filed from the list before approving. */}
          {sitesOf(req).map((s, i) => {
            const picker = fileTextTown(req, `locations.${i}.location`, s.location ?? '', s.town, `Town from the list for ${s.location}`)
            return picker && <div key={`file-${i}`} className="min-w-0" data-file-town="">{picker}</div>
          })}
          {/* All-or-none only means something when there is more than one. */}
          {sitesOf(req).length > 1 && <p className="hint">Approving creates all of them, or none.</p>}
        </div>
      )}

      {/* A bulk edit's offices, listed the way a new practice's sites are:
          every office it reaches is named. */}
      {req.offices.length > 1 && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            {practiceName(req.offices)
              ? `Across ${spellCount(req.offices.length)} locations of ${practiceName(req.offices)}`
              : `Across ${spellCount(req.offices.length)} locations`}
          </p>
          <PlaceChips
            rows={req.offices}
            keyOf={(o) => o.id}
            render={(o) => (
              <>
                <span className="font-semibold text-[var(--ds-color-ink)]">{o.location || o.provider_name}</span>
                {!practiceName(req.offices) && o.location && <span className="text-[var(--ds-color-muted)]">{o.provider_name}</span>}
              </>
            )}
          />
        </div>
      )}

      {/* The payload as a ledger, one line per field: the field named in the
          muted voice, a dotted leader, the proposed value in full ink. */}
      {(() => {
        // A `specialties` list reads as one row; the single `specialty` key
        // beside it would read the same change twice.
        const hasList = Array.isArray(req.payload.specialties)
        const fields = Object.entries(req.payload).filter(([, value]) => typeof value === 'string')
          .filter(([field]) => !(hasList && field === 'specialty'))
          .filter(([field]) => !NOT_A_DETAIL.has(field))
        const ages = proposedAgesRows(req)
        // A checked value the reviewer took reads here too (struck typed -> checked).
        const taken = canReview ? takenValues(req.change_type, req.verification, take, req.payload) : {}
        if (fields.length === 0 && ages.length === 0 && !hasList) return null
        return (
          <dl className={LEDGER_BOX} data-callout="request-fields">
            {hasList && (
              <div key="specialties" className={WELL_ROW}>
                <dt className={WELL_LABEL}>{fieldLabel('specialties')}</dt>
                <dd className={WELL_VALUE}>
                  <Leader />
                  <span className={LEDGER_VALUE}>
                    {/* Nothing taken: the list reads as one plain string, as it always did. */}
                    {!(req.status === 'Pending' && (req.payload.specialties as unknown[]).some((_, i) => taken[`specialties.${i}`]))
                      ? (req.payload.specialties as unknown[]).map(String).join('; ')
                      : (req.payload.specialties as unknown[]).map(String).map((name, i) => {
                      // A checked specialty the reviewer took reads struck -> checked, as any taken value does.
                      const corrected = req.status === 'Pending' ? taken[`specialties.${i}`] : undefined
                      return (
                        <span key={i}>
                          {i > 0 && '; '}
                          {corrected ? <><span className="struck font-normal">{name}</span>{' → '}{corrected}</> : name}
                        </span>
                      )
                    })}
                  </span>
                </dd>
              </div>
            )}
            {fields.map(([field, value]) => {
              // A correction the reviewer has picked shows here too, so the
              // row reads what Approve will write.
              const filed = req.status === 'Pending' ? remap[field] ?? taken[field] : undefined
              // Filing a town under its own words is no correction of the words.
              const corrected = filed !== undefined && filed !== value ? filed : undefined
              const picker = field === 'location' ? fileTextTown(req, 'location', String(value), req.payload.town, 'Town from the list') : null
              // A close request's day, day first: "Closes 15 Nov 2026" while
              // it waits and is still ahead; once decided,
              // a day that was ahead reads "Closing day" (what became of it
              // is the history's to say); else "Closed on".
              if (field === 'closed_on' && req.change_type === 'close_office' && value) {
                const day = requestClosedDay(value as string, req)
                return (
                  <div key={field} className={WELL_ROW} data-closed-day="">
                    <dt className={WELL_LABEL}>{day.term}</dt>
                    <dd className={WELL_VALUE}>
                      <Leader />
                      <span className={LEDGER_VALUE}>{day.value}</span>
                    </dd>
                  </div>
                )
              }
              return (
                <div key={field} className={WELL_ROW}>
                  <dt className={WELL_LABEL}>{fieldLabel(field)}</dt>
                  <dd className={WELL_VALUE}>
                    <Leader />
                    <span className={LEDGER_VALUE}>
                      {corrected ? (
                        <><span className="struck font-normal">{typedWords(field, value as string)}</span>{' → '}{corrected}</>
                      ) : typedWords(field, value as string) || <NotRecorded words="Left blank" />}
                    </span>
                  </dd>
                  {picker && <dd className="m-0 basis-full pt-1 pb-1.5" data-file-town="">{picker}</dd>}
                </div>
              )
            })}
            {/* Ages seen: a list in the payload, so the loop above (strings
                only) passes it by; it reads here in words. A
                request touching more than one office
                lists every target office's own before and after. */}
            {ages.length === 1 && (
              <div className={WELL_ROW}>
                <dt className={WELL_LABEL}>{fieldLabel('age_ranges')}</dt>
                <dd className={WELL_VALUE}>
                  <Leader />
                  <span className={LEDGER_VALUE}>
                    {ages[0].before && (
                      <><span className="struck font-normal">{ages[0].before}</span>{' → '}</>
                    )}
                    {ages[0].after}
                  </span>
                </dd>
              </div>
            )}
            {ages.length > 1 && (
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 border-t border-[var(--ds-color-line)] py-1.5 first:border-t-0">
                <dt className={WELL_LABEL}>{fieldLabel('age_ranges')}</dt>
                <dd className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] justify-items-stretch">
                  <CappedRows
                    rows={ages}
                    keyOf={(r, i) => r.office_id ?? `${r.location}-${i}`}
                    render={(r) => (
                      <>
                        <span className="min-w-0 max-w-full flex-[0_1_auto] font-semibold text-[var(--ds-color-ink)] break-words">{r.location || r.provider_name}</span>
                        <Leader />
                        <span className={`${LEDGER_VALUE} font-normal`}>
                          {r.before && (
                            <><span className="struck font-normal">{r.before}</span>{' → '}</>
                          )}
                          {r.after}
                        </span>
                      </>
                    )}
                  />
                </dd>
              </div>
            )}
          </dl>
        )
      })()}

      {req.status === 'Pending' && canReview ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-t border-[var(--ds-color-line)] pt-4">
          {/* Optional (Q1.3): rejecting never requires a reason. When one is
              written, it goes somewhere -- the submitter's rejection
              notification and the audit record. */}
          <Field label="Reason for rejecting" hint="Optional. Say why, for the record; the person who sent it reads it.">
            {(f) => (
              <Textarea
                value={rejectReason}
                onChange={(e) => { setRejectReason(e.target.value); setRejectRefusal(null) }}
                maxLength={500}
                rows={2}
                disabled={acting}
                {...f}
              />
            )}
          </Field>
          <SensitiveWarning text={rejectReason} refusal={rejectRefusal} />
          {/* The action row sits 32 below the hint line (12 of grid gap and
              20 more): the standard's 24 between a form and its actions, and
              8 more so the standing line above never meets the Approve
              marker's disc. */}
          <div className="mt-5 flex flex-wrap items-center gap-2" data-tour="request-decision">
            {/* Approve is the one green button; Reject reads in red words on
                the outline, never a red block. Neither is gated on the reason
                above -- it is optional, never blocking. */}
            {/* Not drawn while the check is out (the server refuses it until
                then): never a dead button. Reject stays. */}
            {!anySiteBeingChecked(req) && (
              <ConfirmButton
                label="Approve"
                confirmLabel="Apply this change"
                variant="primary"
                size="md"
                icon="check"
                disabled={acting}
                onConfirm={() => act(req.id, 'approve')}
              />
            )}
            <ConfirmButton
              label="Reject"
              confirmLabel="Reject"
              variant="danger"
              size="md"
              disabled={acting}
              onConfirm={() => act(req.id, 'reject')}
            />
          </div>
          {/* The answer to Approve or Reject sits beside the buttons: at
              drawer widths a page-level notice hides behind the drawer, so a
              refused Approve would look like a dead click. */}
          {actionError && (
            <Alert intent="negative" onDismiss={() => setActionError('')}>{actionError}</Alert>
          )}
          <p className="hint">Your decision applies for everyone.</p>
        </div>
      ) : (req.processed_by || (req.status === 'Rejected' && req.rejection_reason)) ? (
        /* Only when it has something to say: a
           pending request seen by someone who cannot decide has no decision
           area at all, not an empty one under its own rule. */
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-t border-[var(--ds-color-line)] pt-4">
          {req.processed_by && (
            /* A decided card keeps both names -- proposed and decided. */
            <p className="hint">
              Decided by <PersonName name={req.processed_by} />
              {req.processed_at ? ` ${when24h(req.processed_at)}` : ''}.
              {' '}Submitted by <PersonName name={req.submitted_by} />{' '}
              {when24h(req.created_at)}.
            </p>
          )}
          {/* The reason a reviewer gave, in their own words. Rejecting has
              never required one, so this is absent as often as it appears. */}
          {req.status === 'Rejected' && req.rejection_reason && (
            <p className={`${WELL} px-3 py-2.5 text-[length:var(--fs-14)] text-[var(--ds-color-ink)]`}>
              Rejected because {req.rejection_reason}
            </p>
          )}
        </div>
      ) : null}

      {paneFoot && <p className="hint border-t border-[var(--ds-color-line)] pt-3">{paneFoot}</p>}
    </div>
  )

  const emptyTitle = show === 'Pending' ? 'Nothing waiting' : show === 'Mine' ? 'None of yours yet'
    : canReview ? 'No requests yet' : 'Nothing suggested yet'

  const liveText = loading
    ? 'Loading requests.'
    : !canReview
      ? show === 'Pending'
        ? `${visible.length} change${visible.length === 1 ? '' : 's'} waiting for a decision.`
        : `${visible.length} change${visible.length === 1 ? '' : 's'} you suggested.`
    : show === 'Pending'
      ? `${visible.length} pending request${visible.length === 1 ? '' : 's'}.`
      : show === 'Mine'
        ? `${visible.length} request${visible.length === 1 ? '' : 's'} submitted by you.`
        : `${visible.length} request${visible.length === 1 ? '' : 's'}.`

  /* The intro line (the top bar already names the page): how many rows the
     current view holds, and, for a reviewer, how many wait on a decision.
     Someone who only suggests reads one noun throughout -- changes -- and an
     empty view says no zero here: the fax line already carries the count. */
  const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`
  const intro = loading ? 'Loading…' : !canReview
    ? visible.length === 0
      ? 'A reviewer checks each change you suggest before the directory changes.'
      : `${plural(visible.length, 'change', 'changes')} you suggested. A reviewer checks each one before the directory changes.`
    : show === 'Pending'
      ? `${plural(visible.length, 'request', 'requests')} waiting for a decision.`
      : show === 'Mine'
        ? `${plural(visible.length, 'request', 'requests')} you sent.`
        : `${plural(visible.length, 'request', 'requests')} · ${pendingCount.toLocaleString()} waiting for a decision.`

  const segmentOptions = canReview ? SEGMENTS : SEGMENTS.filter((s) => s.value !== 'Mine')
  /* The review docks beside the list only where both fit and there is a
     request to pick: an empty view is one column, its empty state alone,
     with no blank "Pick a request" panel beside it. */
  const docked = roomForColumn && (loading || visible.length > 0)

  /* The fax header line (empty, loading and error are said
     there in words): which requests this view holds, and how many. While the
     list loads the shell's own words stand; a load that failed says so. */
  useFaxLine(
    error ? { words: 'The updates didn’t load', problem: true }
      : loading ? null
        : {
            // Someone who only suggests reads "You suggested · 3 changes":
            // the one noun of their page, said once with its count.
            words: !canReview ? (show === 'Pending' ? 'Waiting for a decision' : 'You suggested')
              : show === 'Pending' ? 'Waiting for a decision'
                : show === 'Mine' ? 'Sent by you' : 'Every request',
            count: canReview
              ? { n: visible.length, noun: visible.length === 1 ? 'request' : 'requests' }
              : { n: visible.length, noun: visible.length === 1 ? 'change' : 'changes' },
          },
  )

  return (
    <div className="page">
      {/* The page's own header row: the count as the intro line, the view
          control, and Refresh (the small one, so it stands no taller than the
          view control beside it). No heading: the page title says it. The
          standard's view control is 34 (32 segments in its hairline box) and
          the small button 32, so the pair stretches to one height: Refresh's
          32 is a minimum. Directory history keeps its
          40 Refresh beside its 40 selects on purpose: each Refresh matches
          its neighbours. */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
          <p className="max-w-[44em] tabular-nums text-[var(--ds-color-muted)]" data-callout="queue-count">{intro}</p>
          {/* The one "How do I…?" on this screen. */}
          <HowDoI ids={['reviewing-requests']} className="max-[30rem]:min-h-[var(--ds-size-touch)]" />
        </div>
        <div className="flex flex-wrap items-stretch gap-2" data-queue-tools="">
          <SegmentedControl
            options={segmentOptions}
            value={show}
            onChange={(v) => showView(v as Show)}
            ariaLabel="Show"
            size="md"
          />
          <Button size="sm" icon="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {/* The load failure, with its retry. A decision's failure reads beside
          the decision buttons instead. */}
      {error && (
        <div aria-live="polite" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          <Alert
            intent="negative"
            actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
          >
            {error}
          </Alert>
        </div>
      )}

      <span className="sr-only" role="status" aria-live="polite">{liveText}</span>

      {/* `.t-body`: the cards (at least 300, 5 parts) beside the review (7
          parts), 16 between; one column, and the review in a drawer, where
          the two don't fit. */}
      <div
        ref={gridRef}
        className={`grid items-start gap-4 ${docked ? 'grid-cols-[minmax(18.75rem,5fr)_minmax(0,7fr)]' : 'grid-cols-[minmax(0,1fr)]'}`}
      >
        <section ref={listRef} className="grid min-w-0 scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-3" aria-label="Requests" data-callout="queue-list" data-tour="request-list">
          {loading && requests.length === 0 ? (
            <Skeleton rows={6} rowHeight="4.5rem" />
          ) : visible.length === 0 ? (
            <EmptyState
              icon="clipboard-list"
              title={emptyTitle}
              /* A narrowed view that holds nothing offers the way back to
                 everything, with its count (the standard's empty state:
                 offer to drop the filter). */
              action={show !== 'All' && requests.length > 0
                ? <Button icon="x" onClick={() => showView('All')}>Show all {requests.length.toLocaleString()}</Button>
                /* Nothing suggested yet: the way to suggest one, and the
                   page it starts from. */
                : !canReview && requests.length === 0
                  ? <Link to="/" className="btn btn-primary focus-inset">Go to Search</Link>
                  : undefined}
            >
              {canReview
                ? 'Changes people suggest land here for review.'
                : 'Open an office in Search, then press Suggest a change. Each change you send waits here until a reviewer decides.'}
            </EmptyState>
          ) : (
            <>
              <ul aria-label="Submitted change requests" className="@container m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] list-none gap-2 p-0">
                {pageRows.map((r) => (
                  <li key={r.id}>
                    <RequestCard r={r} on={selectedId === r.id} canReview={canReview} onPick={selectRequest} />
                  </li>
                ))}
              </ul>
              {/* Only when there is somewhere to page to, as Directory
                  history does: one page needs no "1-5 of 5". */}
              {visible.length > PAGE_SIZE && (
                <Pagination
                  offset={pageOffset}
                  pageSize={PAGE_SIZE}
                  total={visible.length}
                  noun={canReview ? 'requests' : 'changes'}
                  onOffsetChange={turnPage}
                />
              )}
            </>
          )}
        </section>

        {docked && (
          /* The review docks beside the queue (tickets `.tdetail`): a panel,
             pinned 16 below the top of the page while it fits the screen. */
          <div
            ref={setDockEl}
            className={`panel sticky p-6 max-[47.5rem]:p-4 ${dockTop === null ? 'top-4' : ''}`}
            style={dockTop === null ? undefined : { top: `${dockTop}px` }}
          >
            {reviewed ? renderReviewBody(reviewed, true) : (
              <div className="grid min-h-60 min-w-0 grid-cols-[minmax(0,1fr)] place-items-center text-center">
                <p className="text-balance text-[var(--ds-color-muted)]">
                  <b className="mb-1 block text-[length:var(--fs-15)] text-[var(--ds-color-ink)]">Pick a request</b>
                  It opens here, with what it changes and what you can do.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {!roomForColumn && (
        /* Where the two don't fit, the review overlays as a drawer -- the
           same shape Search's record takes at this width. Closing it clears
           paneOpen only: the card stays chosen and a second click reopens it. */
        <Drawer
          open={paneOpen && selected !== null}
          onClose={() => setPaneOpen(false)}
          title={selected ? titleOf(selected) : 'Request'}
          badge={selected && <StatusPill size="record" intent={statusIntentFor(selected.status)}>{selected.status}</StatusPill>}
          subtitle={selected && (
            /* The docked card's facts, same words: what it asks for, who
               sent it (stamped) and when -- a reviewer on a 4:3 screen sees
               who sent it before deciding, as a wide screen does. */
            <MetaLine data-callout="request-submitter">
              <MetaItem>{summaryOf(selected)}</MetaItem>
              <MetaItem>
                Submitted by <PersonName name={selected.submitted_by} />
              </MetaItem>
              <MetaItem>
                <span title={historyTimestamp(selected.created_at)}>Sent {when24h(selected.created_at)}</span>
              </MetaItem>
            </MetaLine>
          )}
        >
          {reviewed && renderReviewBody(reviewed, false)}
        </Drawer>
      )}
    </div>
  )
}
