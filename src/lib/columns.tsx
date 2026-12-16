import type { ReactNode } from 'react'
import StatusPill from '../ui/StatusPill'
import Chip from '../ui/Chip'
import Tooltip from '../ui/Tooltip'
import Icon from '../ui/Icon'
import { statusIntentFor } from '../ui/statusIntent'
import { NAME_MIN_REM, PANEL_EDGE_REM } from './fit'
import { useUiPref } from './uiPrefs'
import { GroupedRegions, GroupStatusPill, Varies } from './columnCells'
import { InsuranceAnswerCell, InsuranceGroupCell } from './columnCells'
import { isHttpUrl, joinAnd, phoneText, shownValue, showsChip, whyListed, type SpecialtyMatch } from './directory'
import { namesLine, specialtyList } from './specialtyNames'
import type { SpecialtyName } from './types'
import type {
  CurrentUser, InsuranceStatus, Office, OfficeGroup, OfficeSortKey, UiPrefs,
} from './types'
import { formatDay } from './dates'
import { APP_NAME } from './appName'

/**
 * The Search grid's column vocabulary.
 *
 * `insurance:${plan}` is generated at read time from whichever insurance
 * plans the current search is filtered to -- it isn't a fixed field, because
 * "the matched plan's status" only means something while a plan is actually
 * selected. See optionalColumnsFor.
 */
export type ColumnKey =
  | 'provider_name' | 'specialty' | 'subspecialty' | 'location'
  | 'phone' | 'fax' | 'website' | 'booking_delay'
  | 'pedi' | 'new_patients' | 'spanish' | 'verified_at'
  | `insurance:${string}`

export interface ColumnDef {
  key: ColumnKey
  label: string
  /**
   * Present only when the API's sortable allow-list for offices
   * covers this field. A column with no sortKey renders with no sort
   * affordance at all, rather than a control that would 400 on click -- the
   * allow-list is not something this frontend is allowed to widen.
   */
  sortKey?: OfficeSortKey
  /** `ctx` carries what the page is searching for, which the match chip and
   *  the Specialty cell's tooltip read. Optional, so
   *  a caller with no search in hand (or an older one) renders as before. */
  render: (o: Office, ctx?: CellContext) => ReactNode
  /**
   * The same cell for a row standing for several offices. Every column has one:
   * a grouped grid with an em dash down a column would look like missing data
   * rather than a column that was never taught to fold.
   */
  renderGroup: (g: OfficeGroup, ctx?: CellContext) => ReactNode
  /**
   * Present only when the API's GROUP_SORTABLE covers this field --
   * a strict subset of sortKey, since not every column means something across
   * a group. Absent, the header loses its sort control while grouped, the same
   * way a column with no sortKey has never had one.
   */
  groupSortKey?: OfficeSortKey
}

/** What a cell may need to know about the search it sits in. */
export interface CellContext {
  /** The specialty in the search box, or "" when the search carries none. */
  searched: string
}

/** True when `label` is not the searched name itself -- the name was read
 *  through ReferralFinderX's reviewed list. */
const throughReviewedList = (label: string, searched: string) =>
  Boolean(searched) && Boolean(label) && label.trim().toLowerCase() !== searched.trim().toLowerCase()

const reviewedListClause = (label: string, searched: string) =>
  throughReviewedList(label, searched) ? `, which ${APP_NAME}'s reviewed list reads as ${searched}` : ''

/**
 * The chip's long form: one sentence, for the
 * `Tooltip`. The chip itself is the short form ("Listed as PT"), so this is
 * commentary and never the only copy of the fact.
 */
export function matchLongForm(match: SpecialtyMatch, searched: string): string {
  const clause = reviewedListClause(match.label, searched)
  switch (match.reason) {
    case 'office_label':
      return `This office is labelled ${match.label}${clause}.`
    case 'listed':
      return `The clinic lists ${match.label} for this office${clause}.`
    case 'person_label': {
      const others = Math.max(0, match.people_count - match.people.length)
      const names = others > 0
        ? `${match.people.join(', ')} and ${others} ${others === 1 ? 'other' : 'others'}`
        : joinAnd(match.people)
      const verb = match.people_count === 1 ? 'carries' : 'carry'
      return `${names || 'A person here'} ${verb} the label ${match.label}${clause}.`
    }
    default:
      return whyListed(match, searched)
  }
}

/** The match chip: "Labelled Allergy", "Listed as Allergy" or
 *  "Through Dr. Quillane", with its long form in a `Tooltip`. Nothing for a
 *  main-specialty match, nor for a row with no match. A render helper rather
 *  than an exported component, so this module stays a plain module for fast
 *  refresh; Search's list rows call it for their secondary line. */
export function matchChip(match: SpecialtyMatch | null | undefined, searched: string): ReactNode {
  if (!match || !showsChip(match)) return null
  return (
    <Tooltip content={matchLongForm(match, searched)}>
      <span className="inline-flex shrink-0">
        <Chip size="sm">{whyListed(match, searched)}</Chip>
      </span>
    </Tooltip>
  )
}

/** The best match among a group's sites: the lowest tier wins, and a main
 *  match on any site means the row shows no chip. */
export function groupMatch(g: OfficeGroup): SpecialtyMatch | null {
  let best: SpecialtyMatch | null = null
  for (const site of g.sites) {
    const m = site.specialty_match
    if (m && (best === null || m.tier < best.tier)) best = m
  }
  return best
}

/** The name cell with its chip: the name keeps the ellipsis, the chip keeps
 *  its width. */
const nameWithChip = (name: ReactNode, match: SpecialtyMatch | null | undefined, ctx?: CellContext) =>
  match && showsChip(match) ? (
    <span className="flex min-w-0 items-center gap-2">
      <span className="min-w-0 truncate">{name}</span>
      {matchChip(match, ctx?.searched ?? '')}
    </span>
  ) : name

/**
 * An office's specialties, main first: the server list; without it the
 * clinic's own text, else the derived one for a seeded row, so a held row
 * (no list) reads as it always has.
 */
export const officeSpecialtyList = (o: Office): SpecialtyName[] =>
  specialtyList({ specialties: o.specialties, specialty: o.specialty || o.derived?.specialty || '' })

/** An office's specialty as the grid shows it: the list's names " · " for a
 *  row with a list; a held row (no list) reads the clinic's own text
 *  untrimmed, else the derived one for a seeded row.
 *  The group cell and the sort keys are unchanged (the server list, the main). */
export const officeSpecialty = (o: Office) =>
  o.specialties === undefined
    ? shownValue(o.specialty, o.derived?.specialty ?? '')
    : namesLine(officeSpecialtyList(o))
/** Its town: the clinic's text as written, else the derived town. A location the clinic has changed is its own text, so it always
 *  shows as written. */
export const officeTown = (o: Office) => shownValue(o.location, o.derived?.town ?? '')
/** Its region: the clinic's text, else the region its town maps to. */
export const officeRegion = (o: Office) => shownValue(o.region, o.derived?.region ?? '')

/** Distinct, non-blank, in first-seen order. */
const distinct = (values: string[]) => [...new Set(values.filter((v) => v && v.trim()))]

/** A group's specialties, or -- for a seeded practice whose sites carry none
 *  of their own -- the distinct derived specialty of its sites. */
export const groupSpecialties = (g: OfficeGroup) =>
  g.specialties.length > 0 ? g.specialties : distinct(g.sites.map((s) => s.derived?.specialty ?? ''))
/** A group's regions, with the same fallback to the sites' derived regions. */
export const groupRegions = (g: OfficeGroup) =>
  g.regions.length > 0 ? g.regions : distinct(g.sites.map((s) => s.derived?.region ?? ''))

/** A grouped text cell: the shared value, or Varies where there isn't one.
 *
 *  The empty string is ambiguous on its own -- it means both "nothing recorded"
 *  and "the sites disagree" -- so `varies` is what decides, never the value. */
const groupText = (g: OfficeGroup, key: string, value: string) =>
  g.varies.includes(key) ? <Varies /> : dash(value)

/**
 * The default grid, in this order. Spanish is in the opt-in picker, and Phone
 * is a default because a directory row's job is to be dialed. This set does
 * not change by editing this constant casually; one account widens its own
 * grid through the
 * picker (ui_prefs.search_columns). A signed-in account with no saved ui_prefs
 * must see exactly this.
 */
export const DEFAULT_COLUMN_KEYS: readonly ColumnKey[] = Object.freeze([
  'provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi',
])

/** The one column that can't be hidden -- there must always be something to
 *  click to open a record. */
export const PINNED_COLUMN: ColumnKey = 'provider_name'

/** Left-to-right position for every non-insurance column. Insurance columns
 *  are appended after these, in the order their plan appears in the active
 *  filter -- there's no fixed slot for a plan that doesn't exist yet. */
const STATIC_ORDER: readonly ColumnKey[] = [
  'provider_name', 'specialty', 'subspecialty', 'location',
  'phone', 'fax', 'website', 'booking_delay',
  'new_patients', 'pedi', 'spanish', 'verified_at',
]

/** Optional (opt-in) static columns -- present on every office row today,
 *  in what GET /offices returns for each office. Nothing
 *  here is offered unless it's real data the grid can already see. */
const OPTIONAL_STATIC_KEYS: readonly ColumnKey[] = [
  'subspecialty', 'fax', 'booking_delay', 'website', 'spanish', 'verified_at',
]

/**
 * What each column is given in the directory's `table-fixed` grid.
 *
 * Every column holding a known shape of value is sized here. provider_name is
 * deliberately absent: a practice name is the one value with no width of its
 * own, so it takes whatever the sized columns leave. Insurance columns are
 * answered by columnWidth below -- there is no literal key to write for a plan
 * that does not exist yet. Numbers, in rem, so tableNeedRem can sum them --
 * columnWidth still hands back the same strings this grid has always used.
 */
export const COLUMN_WIDTHS: Partial<Record<ColumnKey, number>> = {
  specialty: 10,
  subspecialty: 10,
  location: 8.5,
  phone: 8.5,
  fax: 8.5,
  website: 12,
  booking_delay: 8,
  new_patients: 6,
  // A sentence ("Children under 18"), not the old one-word Pedi pill.
  pedi: 9,
  spanish: 6,
  verified_at: 8,
}

/** An insurance column's width, in rem -- the same narrow status column every
 *  plan gets, whatever it's called (see columnWidth). */
const INSURANCE_WIDTH_REM = 7
/** The picker cell every row opens from, in rem (`ui/Table.tsx`). */
const PICKER_CELL_REM = 2.5

const dash = (v: string) => v || '—'

/** What the server says when an office has no ages and no legacy answer:
 *  set in muted ink. */
export const AGES_NOT_RECORDED = 'Ages not recorded'

/**
 * The person glyph's tooltip (only clinicians have ranges):
 * "From clinicians' pages: Dr. Anne Quillane, Ages 16 and up", one clinician after
 * another. Empty when no counted clinician holds a range here.
 */
export function cliniciansTooltip(o: Pick<Office, 'clinician_age_ranges'>): string {
  const people = (o.clinician_age_ranges ?? []).filter((c) => c.ranges.length > 0)
  if (people.length === 0) return ''
  return `From clinicians' pages: ${people
    .map((c) => `${c.full_name}, ${c.ranges.map((r) => r.text).join(' · ')}`)
    .join('; ')}`
}

/** The person glyph beside an office's Ages text: the clinicians' ranges are
 *  a lead, never the office's own answer, so they are named, not merged. */
export function clinicianGlyph(o: Pick<Office, 'clinician_age_ranges'>): ReactNode {
  const tip = cliniciansTooltip(o)
  if (!tip) return null
  return (
    <Tooltip content={tip}>
      <span className="inline-flex shrink-0 text-[var(--muted)]" role="img" aria-label={tip}>
        <Icon name="user" size="sm" />
      </span>
    </Tooltip>
  )
}

/**
 * The Ages cell: the server's cell sentence, muted when nothing
 * is recorded, with the clinicians' glyph; while an age is searched, the
 * row's label ("Sees part of this age group") under it in muted ink.
 */
function agesCell(o: Office): ReactNode {
  const text = o.ages_text || AGES_NOT_RECORDED
  const label = o.age_match_text && o.age_match_text !== text ? o.age_match_text : ''
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1">
        <span
          className={`block truncate${text === AGES_NOT_RECORDED ? ' text-[var(--muted)]' : ''}`}
          title={text}
        >
          {text}
        </span>
        {clinicianGlyph(o)}
      </span>
      {label && (
        <span className="block truncate text-[length:var(--fs-12)] text-[var(--muted)]" title={label}>
          {label}
        </span>
      )}
    </span>
  )
}

/** A number to dial: tabular figures, on one line always. A phone number broken
 *  across two lines is the defect this column exists to avoid. */
const monoText = (v: string) =>
  v ? <span className="num whitespace-nowrap">{v}</span> : '—'

/** A value that has to survive a narrow column: one line, an ellipsis where it
 *  does not fit, and the whole of it on hover. */
const clipped = (v: string) => (
  <span className="block truncate" title={v || undefined}>{v}</span>
)

/**
 * The answers an office gives, in plain words: new patients Taking / Not taking / Not sure; Spanish Yes / No /
 * Not sure; a plan Accepts / Doesn't accept / Not sure. The stored codes stay
 * `accepted` / `declined` / `unknown`; only the word on screen changes, and
 * it always rides beside the status dot (never color alone).
 */
export type AnswerField = 'new_patients' | 'spanish' | 'insurance'

const ANSWER_WORDS: Record<AnswerField, Record<InsuranceStatus, string>> = {
  new_patients: { accepted: 'Taking', declined: 'Not taking', unknown: 'Not sure' },
  spanish: { accepted: 'Yes', declined: 'No', unknown: 'Not sure' },
  insurance: { accepted: 'Accepts', declined: 'Doesn’t accept', unknown: 'Not sure' },
}

/** The word for one stored answer; anything unrecognised reads "Not sure",
 *  the same way statusIntentFor reads it as unknown. */
export function answerWord(field: AnswerField, value: string | null | undefined): string {
  const v = (value ?? '').trim().toLowerCase()
  const words = ANSWER_WORDS[field]
  return v === 'accepted' || v === 'declined' ? words[v] : words.unknown
}

const STATIC_REGISTRY: Record<Exclude<ColumnKey, `insurance:${string}`>, ColumnDef> = {
  provider_name: {
    key: 'provider_name', label: 'Office', sortKey: 'provider_name',
    groupSortKey: 'provider_name',
    // The match chip says why the row is here; it
    // never reorders the list, which keeps the user's chosen sort.
    render: (o, ctx) => nameWithChip(clipped(o.provider_name), o.specialty_match, ctx),
    // The site count rides here rather than in a column of its own. The grid's
    // default columns are fixed by an invariant a few lines below, and this is
    // also the cell that has to say "there is more inside me" -- shown only
    // above one site, so its presence is the affordance.
    renderGroup: (g, ctx) => nameWithChip(
      <span className="inline-flex items-baseline gap-2">
        <span>{g.provider_name}</span>
        {g.site_count > 1 && (
          <span className="meta text-[var(--muted)]">{g.site_count} sites</span>
        )}
      </span>,
      groupMatch(g),
      ctx,
    ),
  },
  specialty: {
    key: 'specialty', label: 'Specialty', sortKey: 'specialty', groupSortKey: 'specialty',
    // A seeded row whose own text is blank reads its derived specialty. A
    // main match read through a listed name ("PT/OT" for a Physical Therapy
    // search) says why in a tooltip, and still shows no chip.
    render: (o, ctx) => {
      const cell = clipped(officeSpecialty(o))
      const m = o.specialty_match
      const searched = ctx?.searched ?? ''
      if (!m || m.reason !== 'main' || !throughReviewedList(m.label, searched)) return cell
      return (
        <Tooltip content={`${m.label}${reviewedListClause(m.label, searched)}`}>
          <span className="block min-w-0">{cell}</span>
        </Tooltip>
      )
    },
    // Every specialty the matching sites are filed under. Under a specialty
    // filter that is one value, because a group only ever holds sites that
    // matched -- so the cell always describes the row it sits in. A seeded
    // practice with none of its own reads its sites' derived specialty.
    renderGroup: (g) => dash(groupSpecialties(g).join(', ')),
  },
  subspecialty: {
    key: 'subspecialty', label: 'Subspecialty', sortKey: 'subspecialty',
    // No groupSortKey: a comma-joined set has no first member that is a fact
    // about the practice. The server falls back rather than refusing.
    render: (o) => dash(o.subspecialty),
    renderGroup: (g) => groupText(g, 'subspecialty', g.subspecialty),
  },
  location: {
    // Town, because that is what the field holds and what a coordinator asks
    // for. A grouped row still shows regions -- see GroupedRegions.
    key: 'location', label: 'Town', sortKey: 'location', groupSortKey: 'location',
    render: (o) => clipped(officeTown(o)),
    // Regions, read from the sites' derived regions for a seeded practice
    // whose own region text is blank.
    renderGroup: (g) => <GroupedRegions regions={groupRegions(g)} />,
  },
  phone: {
    // Not in SORTABLE server-side -- see the note on ColumnDef.sortKey.
    key: 'phone', label: 'Phone', render: (o) => monoText(phoneText(o.phone)),
    renderGroup: (g) => g.varies.includes('phone') ? <Varies /> : monoText(phoneText(g.phone)),
  },
  fax: {
    key: 'fax', label: 'Fax', render: (o) => monoText(phoneText(o.fax)),
    renderGroup: (g) => g.varies.includes('fax') ? <Varies /> : monoText(phoneText(g.fax)),
  },
  website: {
    key: 'website', label: 'Website',
    // Not folded to a link: where the sites disagree there is no one address to
    // point at, and where they agree the group's own value is the office's.
    renderGroup: (g) => g.varies.includes('website')
      ? <Varies />
      : STATIC_REGISTRY.website.render({ website: g.website } as Office),
    // Only an http(s) URL links, through the
    // same isHttpUrl gate the directory record pages use -- anything else
    // (javascript:, data:, a relative path) renders as plain text, never
    // as an href.
    render: (o) => {
      if (!o.website) return '—'
      if (!isHttpUrl(o.website)) return o.website
      return (
        <a
          href={o.website}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(e) => e.stopPropagation()}
          className="focus-inset rounded-[var(--r-xs)] text-[var(--accent)] hover:underline break-all"
        >
          {o.website.replace(/^https?:\/\//, '')}
        </a>
      )
    },
  },
  booking_delay: {
    key: 'booking_delay', label: 'Booking delay', render: (o) => dash(o.booking_delay),
    renderGroup: (g) => groupText(g, 'booking_delay', g.booking_delay),
  },
  pedi: {
    // The Ages column replaces Pedi and keeps the column key `pedi`, so saved
    // column picks (`ui_prefs.search_columns`) and the default and print
    // orders carry over unchanged. No sort key: a set of ranges has no single
    // order, and the server's SORTABLE does not include `pedi`.
    key: 'pedi', label: 'Ages seen',
    render: (o) => agesCell(o),
    // The sites' shared text, or Varies where they differ ("age_ranges"
    // joins `varies` server-side).
    renderGroup: (g) => g.varies.includes('age_ranges')
      ? <Varies />
      : (
        <span
          className={`block truncate${(g.ages_text || AGES_NOT_RECORDED) === AGES_NOT_RECORDED ? ' text-[var(--muted)]' : ''}`}
          title={g.ages_text || AGES_NOT_RECORDED}
        >
          {g.ages_text || AGES_NOT_RECORDED}
        </span>
      ),
  },
  new_patients: {
    key: 'new_patients', label: 'New patients', sortKey: 'new_patients', groupSortKey: 'new_patients',
    render: (o) => (
      <StatusPill intent={statusIntentFor(o.new_patients)} size="compact">{answerWord('new_patients', o.new_patients)}</StatusPill>
    ),
    renderGroup: (g) => <GroupStatusPill value={g.new_patients} />,
  },
  spanish: {
    key: 'spanish', label: 'Spanish', sortKey: 'spanish', groupSortKey: 'spanish',
    render: (o) => (
      <StatusPill intent={statusIntentFor(o.spanish)} size="compact">{answerWord('spanish', o.spanish)}</StatusPill>
    ),
    renderGroup: (g) => <GroupStatusPill value={g.spanish} />,
  },
  verified_at: {
    key: 'verified_at', label: 'Last verified',
    // A date is looked up, not read: tabular figures so a column of them lines
    // up digit under digit.
    render: (o) => (
      <span className="numeric">
        {formatDay(o.verified_at, { empty: 'Never' })}
      </span>
    ),
    // The oldest across the sites, and Never the moment one of them has not
    // been checked -- a practice is only as fresh as its stalest office.
    renderGroup: (g) => (
      <span title={g.site_count > 1 ? 'The oldest across this practice’s sites' : undefined}>
        {STATIC_REGISTRY.verified_at.render({ verified_at: g.verified_at } as Office)}
      </span>
    ),
  },
}

const INSURANCE_PREFIX = 'insurance:'

/** The definition for one column key. Insurance columns are synthesised --
 *  there's one per plan name, not one entry in the static registry. */
export function columnDef(key: ColumnKey): ColumnDef {
  if (key.startsWith(INSURANCE_PREFIX)) {
    const plan = key.slice(INSURANCE_PREFIX.length)
    return {
      key,
      label: plan,
      // Not a real Office column -- it's the office_insurance_status join,
      // read per-plan. Not in SORTABLE, and can't be: the server would have
      // to sort by a plan chosen at request time, which the allow-list
      // pattern (a fixed set of ORM columns) doesn't support.
      // An absent plan is unknown here for the same reason it is on an office:
      // nobody has been asked. The server folds it that way too, so this cell
      // and the insurance filter that produced the row cannot disagree. Only
      // the words differ for a plan from the standard list: "Not yet
      // checked", in the unknown color.
      render: (o) => {
        const status = o.insurance?.[plan]
        return (
          <InsuranceAnswerCell plan={plan} status={status}>
            <StatusPill intent={statusIntentFor(status ?? 'unknown')} size="compact">{answerWord('insurance', status)}</StatusPill>
          </InsuranceAnswerCell>
        )
      },
      renderGroup: (g) => (
        <InsuranceGroupCell
          plan={plan}
          value={g.insurance[plan] ?? 'unknown'}
          anySiteAnswered={(g.sites ?? []).some((s) => s.insurance?.[plan] !== undefined)}
        />
      ),
    }
  }
  // `startsWith` doesn't narrow a template-literal union in TS, so the
  // exclusion has to be asserted explicitly -- the `if` above already
  // guarantees it at runtime.
  return STATIC_REGISTRY[key as Exclude<ColumnKey, `insurance:${string}`>]
}

/** The width one column takes in the grid, or undefined for the column that
 *  takes the rest. Every insurance plan's column is the same narrow status
 *  column, whatever the plan is called. */
export function columnWidth(key: ColumnKey): string | undefined {
  const rem = columnWidthRem(key)
  return rem === undefined ? undefined : `${rem}rem`
}

/** `columnWidth`'s value as a number, for summing -- see `tableNeedRem`. */
function columnWidthRem(key: ColumnKey): number | undefined {
  if (key.startsWith(INSURANCE_PREFIX)) return INSURANCE_WIDTH_REM
  return COLUMN_WIDTHS[key]
}

/**
 * What the table needs to show `defs` without starving the name column below
 * its floor: the visible columns' declared widths, plus the picker
 * cell, plus the name floor itself, plus the panel's own hairlines.
 */
export function tableNeedRem(defs: readonly ColumnDef[]): number {
  const columnsRem = defs.reduce((sum, d) => sum + (columnWidthRem(d.key) ?? 0), 0)
  return columnsRem + PICKER_CELL_REM + NAME_MIN_REM + PANEL_EDGE_REM
}

function isKnownColumnKey(k: string): k is ColumnKey {
  return (STATIC_ORDER as readonly string[]).includes(k) || k.startsWith(INSURANCE_PREFIX)
}

/**
 * Columns worth offering to add, right now. The static ones are always
 * real (every office row carries them); the insurance ones exist only while
 * their plan is part of the active filter -- outside that there is no
 * "matched plan" for the status to refer to.
 */
export function optionalColumnsFor(activeInsurances: string[]): ColumnDef[] {
  return [
    ...OPTIONAL_STATIC_KEYS.map((k) => columnDef(k)),
    ...activeInsurances.map((plan) => columnDef(`${INSURANCE_PREFIX}${plan}` as ColumnKey)),
  ]
}

/**
 * What the column picker lists (its pop-over): every field in
 * the card's own order -- the defaults and the opt-in ones together, since a
 * picker is a list of what a card can show, not a history of what was added
 * when -- and, apart, one entry per insurance plan the search is filtered to.
 */
export function pickerColumns(activeInsurances: string[]): { fields: ColumnDef[]; plans: ColumnDef[] } {
  const offered = new Set<ColumnKey>([...DEFAULT_COLUMN_KEYS, ...OPTIONAL_STATIC_KEYS])
  return {
    fields: STATIC_ORDER.filter((k) => offered.has(k)).map((k) => columnDef(k)),
    plans: activeInsurances.map((plan) => columnDef(`${INSURANCE_PREFIX}${plan}` as ColumnKey)),
  }
}

/** Left-to-right order for whatever's selected. Unknown/stale keys (e.g. an
 *  insurance plan that's since been renamed) simply don't match anything and
 *  drop out here rather than erroring. */
function orderColumns(selected: readonly ColumnKey[]): ColumnKey[] {
  const set = new Set(selected)
  const staticCols = STATIC_ORDER.filter((k) => set.has(k))
  const insuranceCols = selected.filter((k) => k.startsWith(INSURANCE_PREFIX))
  return [...staticCols, ...insuranceCols]
}

/**
 * What the grid actually renders: `selected`, ordered, intersected with what
 * can be shown right now (statics are always offerable; an insurance column
 * only while its plan is in the active filter). A column a user turned on
 * under a different filter doesn't vanish from their saved preferences --
 * it just doesn't render until that filter is active again.
 */
export function visibleColumnDefs(selected: readonly ColumnKey[], activeInsurances: string[]): ColumnDef[] {
  const offerable = new Set<ColumnKey>([
    ...DEFAULT_COLUMN_KEYS,
    ...OPTIONAL_STATIC_KEYS,
    ...activeInsurances.map((p) => `${INSURANCE_PREFIX}${p}` as ColumnKey),
  ])
  return orderColumns(selected).filter((k) => offerable.has(k)).map((k) => columnDef(k))
}

/** The column set for a signed-in account: their saved picks, or -- for
 *  anyone who hasn't opened the picker yet -- exactly the defaults. */
export function columnsForUser(profile: Pick<CurrentUser, 'ui_prefs'> | null | undefined): ColumnKey[] {
  const saved = profile?.ui_prefs?.search_columns
  if (!Array.isArray(saved) || saved.length === 0) return [...DEFAULT_COLUMN_KEYS]
  const known = new Set(saved.filter(isKnownColumnKey))
  known.add(PINNED_COLUMN)
  return [...known]
}

// Invariant, not a comment: a fresh account (no saved ui_prefs) must see
// exactly the default columns, in this order -- the six defaults (Spanish in
// the opt-in picker, Phone in, because a directory row's job is to be dialed).
// They do not change by editing the constant casually. This exercises the real code path -- columnsForUser
// (undefined) -- at module load, in every environment including `npm run
// build`'s bundle, so the drift is caught wherever the grid is rendered and
// not only where someone remembered to write a test.
;(function assertDefaultColumnsUnchanged() {
  const sanctioned: ColumnKey[] = ['provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi']
  const actual = columnsForUser(undefined)
  const matches = actual.length === sanctioned.length && actual.every((k, i) => k === sanctioned[i])
  if (!matches) {
    throw new Error(
      'Column-picker invariant violated: a fresh account must see exactly the sanctioned default ' +
      `columns ${JSON.stringify(sanctioned)}, but columnsForUser(undefined) returned ${JSON.stringify(actual)}. ` +
      'The sanctioned set changes only as a deliberate product decision, never by editing DEFAULT_COLUMN_KEYS ' +
      'casually -- one account widens its own grid through the opt-in picker (ui_prefs.search_columns).',
    )
  }
})()

/**
 * Owns the Search grid's column selection: initialised from the signed-in
 * account's saved `ui_prefs.search_columns` (or the defaults, for
 * anyone who hasn't saved any), and kept in sync with PATCH /me.
 *
 * The optimistic-write, roll-back-and-say-so machinery lives in useUiPref,
 * which the grouping toggle shares -- two hooks writing the same JSON column
 * have to agree about what is already in flight, or the second silently drops
 * the first. See the note there.
 */
export function useSearchColumnPrefs() {
  const { value: selected, set } = useUiPref<ColumnKey[]>(
    'search_columns',
    (prefs) => columnsForUser(prefs ? ({ ui_prefs: prefs } as Pick<CurrentUser, 'ui_prefs'>) : null),
    'Could not save your column choice',
  )

  const toggle = (key: ColumnKey) => {
    // The trigger for this is disabled, but nothing server-side enforces it.
    if (key === PINNED_COLUMN) return
    const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]
    set(next, next as UiPrefs['search_columns'])
  }

  return { selected, toggle }
}

// Invariant, not a comment: every column the grid can show has to know how to
// render itself for a group. Same reasoning as the default-columns assertion
// above -- there is no test runner in this frontend, so the check runs at
// module load against the real registry. Without it, a column added later
// would render an em dash down the grouped grid, which reads as missing data
// rather than as a column nobody taught to fold.
;(function assertEveryColumnCanGroup() {
  const missing = STATIC_ORDER.filter((k) => typeof columnDef(k).renderGroup !== 'function')
  if (missing.length > 0) {
    throw new Error(
      `Grouped-grid invariant violated: ${JSON.stringify(missing)} have no renderGroup. ` +
      'Every entry in STATIC_REGISTRY needs one -- a column that cannot fold shows an em dash ' +
      'on every grouped row, which a user reads as missing data.',
    )
  }
})()
