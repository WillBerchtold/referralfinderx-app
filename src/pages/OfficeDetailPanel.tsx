import {
  createContext, Fragment, memo, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  useSyncExternalStore,
} from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, api } from '../lib/api'
import type { AgeRangeIn, ChangeRequestPayload, InsuranceStatus, Office, OfficeFilters, PersonalNote, PlaceOption, ValueCount } from '../lib/types'
import { ageRangesPayload, sameAgeRanges } from '../lib/types'
import { officeSectionAnchor, officeSectionFromHash } from '../lib/deepLinks'
import { useAskOrReport } from '../lib/tickets'
import { formatAgeRange, formatRanges } from '../lib/ages'
import { AGES_NOT_RECORDED, answerWord, clinicianGlyph, type AnswerField } from '../lib/columns'
import { NOT_YET_CHECKED, useFromListPlans } from '../lib/fromListPlans'
import AgeRangeEditor, { type AgeRangeRow, type ProgramOption } from '../ui/AgeRangeEditor'
import Button from '../ui/Button'
import DayFields from '../ui/DayFields'
import ConfirmButton from '../components/ConfirmButton'
import Input from '../ui/Input'
import SearchSelect from '../ui/SearchSelect'
import SameGroupPicker from '../components/SameGroupPicker'
import { pickedText, type PickedOffice } from '../lib/sameGroup'
import SpecialtyPicker, { NO_NEW_NAMES, useSpecialtyAsk } from '../ui/SpecialtyPicker'
import { flashNotesWords } from '../lib/notesFlash'
import { namesLine, specialtyList } from '../lib/specialtyNames'
import Select from '../ui/Select'
import SegmentedControl from '../ui/SegmentedControl'
import Textarea from '../ui/Textarea'
import Icon from '../ui/Icon'
import Alert from '../ui/Alert'
import Popover, { MenuItem, MenuRule } from '../ui/Popover'
import Skeleton from '../ui/Skeleton'
import { statusIntentFor } from '../ui/statusIntent'
import VerificationStamp, { Seal } from '../ui/VerificationStamp'
import Drawer from '../ui/Drawer'
import { reducedMotion } from '../ui/motion'
import { isSystemName } from '../lib/systemActor'
import { useToast } from '../ui/Toast'
import { useMediaQuery } from '../lib/useMediaQuery'
import OfficePlace from './OfficePlace'
import { useAuth, hasRole } from '../auth/AuthProvider'
import { StalenessDetail, stalenessOf } from '../lib/staleness'
import PersonName from '../ui/PersonName'
import SensitiveWarning from '../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../lib/phiGuard'
import NoteList from '../components/NoteList'
import OfficeHistorySection from '../components/OfficeHistorySection'
import RecordHeader from '../components/RecordHeader'
import { usePageHeadingLevel } from '../components/pageTitle'
import { FaxLineContext, useFaxLine, type FaxLineSay } from '../components/faxLine'
import OfficeDirectorySection from './directory/OfficeDirectorySection'
import { isHttpUrl, phoneText, regionUnlessTown, TAG_TYPE_LABEL, type OfficeDirectoryData } from '../lib/directory'
import { KIND_CLASS, kindOf, useTagKinds } from './search/compact/tagKinds'
import { dayMonthYear, fieldLabel as labelFor } from '../lib/history'
import { BAD_WEB_ADDRESS, isGroupName, isUnprocessable, isWebAddress, normaliseWebAddress, refusedLeadKeys } from '../lib/webAddress'
import { addDaysISO, easternTodayISO, formatDay } from '../lib/dates'
import { noteRecordChecked } from '../lib/recordChecks'
import { installCardPull, playCardPull, takePullSource } from '../lib/cardPull'
import DirGlyph from './directory/DirGlyph'
import HowDoI from '../components/HowDoI'
import { recordNoteLines, referralOf, specialistNoteLookup, useSpecialistNoteLookup } from './search/specialistReferred'
import TownField, { TownAskLine } from '../components/TownField'
import { townRefusal, townWire, type TownPick } from '../lib/townPick'
import { telHref } from '../lib/site'

/* `pedi` is not in this list: the update form offers the ages editor
   instead, and no form offers or sends the Pedi mark.
   "Suggest a change" reaches every detail the server's `update` request
   carries (the API's list of fixed office fields).
   `address_line` is not in the office read, so it starts blank and is sent
   only once typed. `region` is not in it: the town is picked from the list
   and brings its county.
   The name is not in it: several sites can share one name, and a rename is
   not a detail of one office. One exception, NAME_FIELD below: the clinic's own office that is not matched
   to the master (`name_editable` on the record) gets an Office name box. */
const STATIC_FIELDS = [
  'specialty', 'subspecialty', 'address_line', 'location', 'phone', 'fax',
  'new_patients', 'spanish', 'booking_delay', 'notes', 'website',
] as const

/** The name, offered only where the record says `name_editable`; the server refuses it
 *  on any other office. A blank box is no change (the office keeps its name). */
const NAME_FIELD = 'provider_name'

/** Clinic leads: where an office belongs, in the clinic's words. These three ride the
 *  request beside the office's fields but are never office fields themselves: they
 *  are not in STATIC_FIELDS, never part of what the review shows as "was", and the
 *  API strips them on approval. Typed text only says where to look. */
const LEAD_KEYS = ['group_name', 'group_website', 'same_group_office_id'] as const
const isLeadKey = (key: string) => (LEAD_KEYS as readonly string[]).includes(key)

/** The review's web addresses (the website and the group website) break where
 *  the design breaks them: after a slash (never inside "https://")
 *  and before a dot, never mid-word. */
const URL_KEYS = new Set(['website', 'group_website'])
const URL_BREAKS = /(?<=[^/]\/)(?!\/)|(?<=\w)(?=\.)/
function breakUrl(value: string): ReactNode {
  return value.split(URL_BREAKS).map((p, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {p}
    </Fragment>
  ))
}
const BAD_GROUP_SITE = BAD_WEB_ADDRESS
/** A group name of one character or over 120 (the server takes 2 to 120): the value stays out of the request. */
const BAD_GROUP_NAME = 'Type the group’s full name, or leave it blank.'

/** How far ahead a closing day may be picked (the API
 *  refuses 366 days after today, Eastern), the words for a day past it (the
 *  API's own line), and the form's last line for a day still ahead. */
const CLOSING_DAYS_AHEAD = 365
const CLOSING_TOO_FAR = 'Pick a closing day within a year from today.'
const CLOSING_AHEAD_LINE = 'It stays in the results until that day.'

/** The form's own names where the shared one is not the plain word for this
 *  form ("Office", "Town"): the rest come from lib/history. */
const FORM_LABELS: Record<string, string> = {
  subspecialty: 'Tags',
  address_line: 'Street address',
  location: 'Town',
  region: 'Region',
  booking_delay: 'Booking',
  spanish: 'Spanish spoken',
  group_name: 'Group name',
  group_website: 'Group website',
  same_group_office_id: 'Another site of…',
}
const formLabel = (key: string) => FORM_LABELS[key] ?? labelFor(key)

/** Phone and fax: the form starts from the number as every other screen
 *  prints it ("262-555-0120", `phoneText`), not as stored ("(262) 555-0120");
 *  what the person types stays as typed. */
const PHONE_FIELDS: ReadonlySet<string> = new Set(['phone', 'fax'])
const formStart = (key: string, stored: string) => (PHONE_FIELDS.has(key) ? phoneText(stored) : stored)

/** An answer in words for the review list: the three status fields and any
 *  insurance plan speak their plain answers; everything else prints as typed. */
function changeWord(key: string, value: string): string {
  if (key === 'new_patients' || key === 'spanish') return answerWord(key, value)
  // `specialties` is not a STATIC_FIELD (the form keeps it as a list, never
  // a string), but it still prints as typed -- never as an insurance answer.
  if ((STATIC_FIELDS as readonly string[]).includes(key) || key === NAME_FIELD || key === 'age_ranges' || key === 'specialties' || isLeadKey(key)) return value
  return answerWord('insurance', value)
}

/**
 * The Ages line's note, "From this office's notes · confirmed by
 * <PersonName> · {date}". The server's `ages_note` says only "confirmed"
 * when a person confirmed,
 * and names them beside it in `ages_confirmed_by` with their mark; this puts
 * the person back into that one segment. Any other note -- "not confirmed",
 * or an older server's note that still carries the name -- prints as sent.
 */
function AgesNote({ office }: { office: Office }) {
  const note = office.ages_note ?? ''
  const parts = note.split(' · ')
  const at = office.ages_confirmed_by ? parts.indexOf('confirmed') : -1
  if (at === -1) return <>{note}</>
  return (
    <>
      {parts.slice(0, at).map((part) => `${part} · `).join('')}
      confirmed by <PersonName name={office.ages_confirmed_by} />
      {parts.slice(at + 1).map((part) => ` · ${part}`).join('')}
    </>
  )
}

/** The legacy hint the server puts in an office's Ages text while it is read
 *  through its Pedi mark. */
const LEGACY_HINT = /(?:^|· )((?:Sees children|Does not see children) · ages not confirmed)$/

/** The editor's words for a list of rows: office-wide first, then each
 *  program's with its name, " · " between (the server's `describe_rows`). */
function rowsText(rows: readonly AgeRangeRow[]): string {
  const office = rows.filter((r) => !r.tagId)
  const programs = [...rows.filter((r) => r.tagId)].sort((a, b) => a.minAgeMonths - b.minAgeMonths)
  const parts = [
    ...(office.length ? [formatRanges(office.map((r) => [r.minAgeMonths, r.underAgeMonths] as const))] : []),
    ...programs.map((r) => `${formatAgeRange(r.minAgeMonths, r.underAgeMonths)}${r.programName ? ` (${r.programName})` : ''}`),
  ]
  return parts.length ? parts.join(' · ') : AGES_NOT_RECORDED
}

const YNU: InsuranceStatus[] = ['accepted', 'declined', 'unknown']
const answerOptions = (field: AnswerField) => YNU.map((v) => ({ value: v, label: answerWord(field, v) }))

/**
 * The heading level a titled part of the record takes: h3 under a drawer's
 * or a page's h2 (the record's name there), h2 on the record's own page,
 * where the name is the page's h1 (the page-title contract, pageTitle.ts).
 */
const SectionLevel = createContext<'h2' | 'h3'>('h3')

/** Set around a titled part whose title is read but not drawn (the phone
 *  record's "What they told us", which has no heading on a phone). A part
 *  can also say so with its own `quiet`. */
const QuietTitle = createContext(false)

/** The phone facts grid's place for the Row inside it (see `Row`). Set around
 *  each fact, so the facts read as plain `<Row label=...>` in the markup. */
type PhoneCell = { col: 'left' | 'right' | 'full'; ruled: boolean }
const PhoneCellContext = createContext<PhoneCell | undefined>(undefined)

/**
 * A titled part of the record (`.p-sec`): the title in the 16
 * size at 700 over a hairline rule, an aside beside it in the muted 14.
 */
function Section({ title, aside, children, className = '', quiet: quietProp = false }: {
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
  /** The title is read by a screen reader but not drawn: the phone record
   *  goes from the head to the reach box to the facts with no heading
   *  between. */
  quiet?: boolean
}) {
  const level = useContext(SectionLevel)
  const quietAbove = useContext(QuietTitle)
  const quiet = quietProp || quietAbove
  const heading = 'text-[length:var(--fs-16)] font-bold tracking-normal text-[var(--ds-color-ink)]'
  const Heading = level === 'h2' ? 'h2' : 'h3'
  if (quiet) {
    return (
      <section className={`min-w-0 ${className}`}>
        <Heading className="sr-only">{title}</Heading>
        {children}
      </section>
    )
  }
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-[var(--ds-color-line-2)] pb-2">
        <Heading className={heading}>{title}</Heading>
        {aside && <span className="text-[length:var(--fs-14)] font-medium text-[var(--ds-color-muted)]">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/* The full page lays the record out in two columns from 80rem of viewport
   (the page column then holds two ~29rem cards) and its form fields in pairs
   from 48rem; the drawer is always one column. Viewport queries, not
   container queries: a container on the record's root cost the drawer a
   dropped frame on open (measured opening the drawer at 1024x768). */
const WIDE_COLUMNS = 'min-[80rem]:grid-cols-2 min-[80rem]:gap-x-6'
const WIDE_FIELDS = 'min-[48rem]:grid-cols-2'
const WIDE_FIELD_SPAN = 'min-[48rem]:col-span-2'
/* The record's two main acts (Mark verified, Suggest a change). Wide, their
   box is `contents`, so they sit in the actions row as before. In a record
   under 30rem wide (a phone) the box takes the first line on its own: the
   two share it, each grown from its one-line width, or, when both cannot
   fit on one line, each takes a whole line -- never a label squeezed onto
   two. Report a problem and the menu take the next line. At
   30rem and up (the search drawer, a 1024 screen) all four acts fit one or
   two natural lines, so they keep their own widths there. */
const MAIN_ACTS = 'contents @max-[30rem]:flex @max-[30rem]:w-full @max-[30rem]:flex-wrap @max-[30rem]:gap-2'
const MAIN_ACT = '@max-[30rem]:flex-[1_1_auto]'
/**
 * The record's "How do I…?" list, in
 * that order; the link leaves out what is above the reader's level.
 */
const RECORD_AIDS = [
  'reading-a-record', 'is-this-current', 'report-a-problem', 'proposals', 'personal-notes',
  'marking-verified', 'proposing-a-correction', 'multi-site-practices', 'closing-an-office',
  'group-suggest',
]
/** On a phone a Basic reader's titles run taller than the room on
 *  either side of the row: the list keeps to under half the screen and
 *  scrolls, so its first titles never sit under the record's top bar. */
const RECORD_AIDS_LIST = 'max-[47.5rem]:max-h-[min(24rem,48dvh)] max-[47.5rem]:overflow-y-auto'
/** A phone's target for the record's other acts (the phone rule:
 *  44 for a target, 48 for the main ones, which set their own). */
const PHONE_ACT = '@max-[30rem]:min-h-[var(--ds-size-touch)]'

/** Suggest a change's "Changed" (and "Added"): `.chg` sits
 *  inside the field's label, so it is the label's size, 13 at 700, in the
 *  strong accent, 6 from the label (controls.css `.chg` sets the color and
 *  the gap). */
const CHANGED_MARK = 'text-[length:var(--fs-13)] font-bold leading-[var(--ds-type-lh-ui)]'

/** A line of the reach box after the numbers (the website, or what is not
 *  on file): the box's own rule between lines, its 12 inset. */
const REACH_LINE = 'grid min-h-14 min-w-0 grid-cols-[minmax(0,1fr)] content-center gap-0.5 border-b border-[var(--ds-color-line-2)] p-3 last:border-b-0'

/** A box of the record (flat, opaque parts): the surface, a
 *  hairline edge, the 6 corner. No glass, no inner highlight, no shadow. */
const CARD = 'rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)]'

/** How a fact's answer sits under its label: `center` for one answer (a
 *  state word or a phrase); `text` and `tags` for answers that may run to
 *  more lines. */
const ROW_ANSWER = {
  center: 'flex flex-wrap items-center gap-x-2',
  /* A container for the ages hint (`DotParts`): it counts the room the answer
     has, in rem, so it holds at 125 % text. */
  text: '@container',
  tags: 'pt-0.5',
} as const

/**
 * One fact on the record (`.facts .cell`): the label on top in
 * the muted 13, the answer under it in the 15 at 600, inside a ruled box of
 * two columns. `half` sets a fact beside its neighbor (`left` draws the rule
 * between them); a fact with no `half` runs across the box (Ages seen), so a
 * long answer is never squeezed into half the width. On
 * a phone the box is one column and every fact runs across it.
 */
function Row({ label, children, id, align = 'center', half }: {
  label: string
  children: ReactNode
  id?: string
  align?: keyof typeof ROW_ANSWER
  half?: 'left' | 'right'
}) {
  /* The phone record's two-column facts grid: the
     place comes from the `PhoneCellContext` around the fact. `left` and
     `right` share a line, `full` runs across it; `ruled` draws the hairline
     above (every line after the first). It overrides `half`. */
  const phoneCell = useContext(PhoneCellContext)
  const place = phoneCell
    ? `${phoneCell.ruled ? 'border-t' : ''} ${phoneCell.col === 'left' ? 'border-r' : phoneCell.col === 'full' ? 'col-span-2' : ''}`
    : `border-t first:border-t-0 ${half === 'left'
      ? 'min-[30rem]:border-r'
      : half === 'right' ? 'min-[30rem]:border-t-0' : 'min-[30rem]:col-span-2'}`
  return (
    <div
      className={`grid min-h-14 min-w-0 grid-cols-[minmax(0,1fr)] ${phoneCell ? 'content-start' : 'content-center'} gap-0.5 border-[var(--ds-color-line-2)] px-3 py-2 ${place}`}
    >
      <dt className="text-[length:var(--fs-13)] font-semibold leading-[var(--ds-type-lh-ui)] text-[var(--ds-color-muted)]">{label}</dt>
      {/* A muted part of an answer ("Not recorded") is the shared empty
          value: muted and regular, never bold. */}
      <dd
        className={`min-w-0 text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere] [&_[class*='--muted']]:font-normal ${ROW_ANSWER[align]}`}
        id={id}
      >
        {children}
      </dd>
    </div>
  )
}

/**
 * An answer of parts joined by " · " ("Sees children · ages not confirmed").
 * Where the answer has room for one line (21rem) it reads as one, the dot
 * hung on the second part so a line can never end on it. Where it has less,
 * the parts are two blocks and the dot is not drawn (a line must not end on
 * a dot). The text content is the same sentence either way.
 */
function DotParts({ text }: { text: string }) {
  const parts = text.split(' · ')
  if (parts.length < 2) return <>{text}</>
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={`${i}-${part}`}>
          {i > 0 && ' '}
          {/* Stacked, a qualifier ("ages not confirmed") is the muted hint:
              the 13, regular weight. */}
          <span className={i > 0
            ? 'inline-block @max-[21rem]:block @max-[21rem]:text-[length:var(--fs-13)] @max-[21rem]:font-normal @max-[21rem]:leading-[var(--ds-type-lh-body)] @max-[21rem]:text-[var(--ds-color-muted)]'
            : 'inline-block @max-[21rem]:block'}
          >
            {i > 0 && <span className="whitespace-pre @max-[21rem]:hidden">{'· '}</span>}
            {part}
          </span>
        </Fragment>
      ))}
    </>
  )
}


/** The stamp hold (--ds-motion-stampHold, 1500 ms), then its 220 ms fade
 *  (the base motion). */
const STAMP_HOLD_MS = 1500
const STAMP_FADE_MS = 220

/**
 * The stamp moment on Copy fax (`stampOn`): "Copied" pressed into the fax cell, a
 * 1.5 px accent edge, the 4 corner, 14 at 700 in the accent, turned -6deg,
 * at 208 from the cell's left and 8 from its top (12 from its right on a
 * phone). It comes down from 1.7 to its size over 260 ms, holds for the
 * stamp hold, and fades. Decorative: the toast says it in words. Under
 * reduced motion it is simply there for the hold, then gone.
 */
function CopiedStamp() {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reducedMotion() || typeof el.animate !== 'function') return undefined
    // Scale only: the turn is the element's own `rotate` (-rotate-6).
    el.animate(
      [{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'scale(.94)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    )
    const out = setTimeout(() => {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: STAMP_FADE_MS, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'forwards' })
    }, STAMP_HOLD_MS)
    return () => clearTimeout(out)
  }, [])
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-stamp="copied"
      className="pointer-events-none absolute top-2 left-52 z-[3] -rotate-6 whitespace-nowrap rounded-[var(--ds-radius-s)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-accent)] bg-[var(--ds-color-surface)] px-2 py-px text-[length:var(--fs-14)] font-bold leading-[1.4] tracking-[.05em] text-[var(--ds-color-accent)] max-[30rem]:right-3 max-[30rem]:left-auto"
    >
      Copied
    </span>
  )
}

/**
 * One way to reach the office, a line of the reach box
 * (`.reach .cell`): the label, the number, and its copy button at the right.
 * The fax is the hero: its number in the 38 size at 700, its label in ink,
 * and Copy fax as the record's primary button. The phone sits under it in the
 * 22 size, dials on a tap, and has a plain Copy phone. Under 30rem (a phone)
 * the button drops under the number so the number is never squeezed, and
 * the buttons are the phone's targets: 48 tall for Copy fax, 44 for Copy
 * phone (the phone rule).
 *
 * Copy fax presses the "Copied" stamp into the fax cell (the stamp moment);
 * Copy phone says "Copied" on its own button for the hold. The toast says
 * the rest.
 *
 * On a phone (`phone`) the buttons leave the box: Copy fax and Call live in
 * the bar above the phone bar (`RecordPhoneBar`, `.rec-acts`), so the box
 * is the numbers alone,
 * and the phone number's link is a 44 px target.
 *
 * A closed office (`closed`) still shows its fax, but the box says Closed
 * beside the label and Copy fax steps down to a plain button: nothing on the
 * record invites a referral fax to an office that has closed.
 */
function ContactTile({ kind, value, copied, onCopy, closed = false, phone = false }: {
  kind: 'Phone' | 'Fax'
  value: string
  /** The phone layout: the copy button is in the record's bar instead. */
  phone?: boolean
  /** Grows with each copy of this number (0: not just copied), so each
   *  copy presses the stamp again. */
  copied: number
  onCopy: (kind: string, value: string) => void
  closed?: boolean
}) {
  const hero = kind === 'Fax'
  const href = hero ? '' : telHref(value)
  const shown = phoneText(value)
  const number = hero ? (
    /* 30 px on a phone (no token
       carries 30: the hero steps down there only). */
    <b className="min-w-0 text-[length:var(--fs-38)] font-bold leading-[var(--ds-type-lh-snug)] tracking-[var(--ds-type-track-number)] tabular-nums text-[var(--ds-color-ink)] [overflow-wrap:anywhere] max-[30rem]:text-[1.875rem]">
      {shown}
    </b>
  ) : (
    <span className="min-w-0 text-[length:var(--fs-22)] font-semibold tracking-[.02em] tabular-nums text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
      {shown}
    </span>
  )
  const word = kind.toLowerCase()
  const phoneSaysCopied = !hero && copied > 0
  return (
    <div
      className={`relative grid min-h-18 min-w-0 items-center gap-x-4 border-b border-[var(--ds-color-line-2)] p-3 last:border-b-0 max-[30rem]:grid-cols-[minmax(0,1fr)] ${phone ? 'grid-cols-[minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}
      data-reach={word}
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
        <span className={`text-[length:var(--fs-13)] leading-[var(--ds-type-lh-ui)] ${hero ? 'font-bold text-[var(--ds-color-ink)]' : 'font-semibold text-[var(--ds-color-muted)]'}`}>
          {kind}
          {hero && closed && <span className="ml-1.5 text-[var(--ds-color-no)]" data-reach-closed>· Closed</span>}
        </span>
        {href
          ? (
            <a
              href={href}
              className={`min-w-0 hover:no-underline ${phone ? 'inline-flex min-h-[var(--ds-size-touch)] items-center' : ''}`}
            >
              {number}
            </a>
          )
          : number}
      </div>
      {!phone && (
      <Button
        variant={hero && !closed ? 'primary' : 'secondary'}
        size="md"
        icon={phoneSaysCopied ? 'check' : 'copy'}
        aria-label={phoneSaysCopied ? `Copied ${word} ${shown}` : `Copy ${word} ${shown}`}
        data-tour={hero ? 'copy-fax' : undefined}
        className={`max-[30rem]:mt-2 max-[30rem]:justify-self-start ${hero ? 'max-[30rem]:min-h-[var(--ds-size-phoneTap)]' : 'max-[30rem]:min-h-[var(--ds-size-touch)]'}`}
        onClick={() => onCopy(kind, shown)}
      >
        {phoneSaysCopied ? 'Copied' : `Copy ${word}`}
      </Button>
      )}
      {hero && copied > 0 && <CopiedStamp key={copied} />}
    </div>
  )
}

/**
 * The phone's action bar (`.rec-acts`):
 * Copy fax and Call, pinned to the bottom of the scrolling page so they are
 * under the thumb wherever the record is read. It sits above the phone bar
 * (the phone bar is below `main` in the frame, so the bar's own bottom is
 * `main`'s bottom). Two 48 px targets, Copy fax first and wider (1.3 to 1);
 * the sheet ground, a hairline on top, radius 6. A closed office keeps its
 * rule: Copy fax is a plain button, nothing invites a fax to it. With only a
 * fax, or only a phone, the one button takes the row.
 *
 * It is the last thing in the record, pulled out over the host's own
 * padding so it runs edge to edge: `-mx` and `-mb` match the host's inset
 * (the full page's gutter and foot tokens, the Search sheet's gutter token on a phone and 1.5
 * rem up to 760), and its buttons line up with the text above. The Search
 * sheet covers the phone bar, so there the bar clears the home indicator
 * itself.
 */
function RecordPhoneBar({ fax, phone, closed, faxCopied, onCopy, fullPage, clearHome }: {
  fax: string | null | undefined
  phone: string | null | undefined
  closed: boolean
  faxCopied: boolean
  onCopy: (kind: string, value: string) => void
  fullPage: boolean
  clearHome: boolean
}) {
  const faxShown = fax ? phoneText(fax) : ''
  const phoneShown = phone ? phoneText(phone) : ''
  const href = phone ? telHref(phone) : ''
  if (!faxShown && !href) return null
  const both = Boolean(faxShown && href)
  /* The inset is the host's, said in tokens: the page's is the phone gutter
     and the page foot (space 5, `.page`); the sheet's is 1.5 rem up to 760
     and the phone gutter on a phone (Drawer), the same 16 at any text size. */
  const hostInset = fullPage
    ? 'mx-[calc(var(--ds-size-gutterPhone)*-1)] mb-[calc(var(--ds-space-5)*-1)] px-[var(--ds-size-gutterPhone)]'
    : '-mx-6 -mb-6 px-6 max-[30rem]:mx-[calc(var(--ds-size-gutterPhone)*-1)] max-[30rem]:mb-[calc(var(--ds-size-gutterPhone)*-1)] max-[30rem]:px-[var(--ds-size-gutterPhone)]'
  return (
    <div
      data-record-bar
      className={`sticky bottom-0 z-[2] grid min-w-0 gap-2 border-t border-[var(--ds-color-line-2)] bg-[var(--ds-color-sheet)] pt-2 ${clearHome ? 'pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]' : 'pb-2'} ${both ? 'grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'} ${hostInset}`}
    >
      {faxShown && (
        <Button
          variant={closed ? 'secondary' : 'primary'}
          size="lg"
          className="btn-block"
          icon={faxCopied ? 'check' : 'copy'}
          aria-label={faxCopied ? `Copied fax ${faxShown}` : `Copy fax ${faxShown}`}
          data-tour="copy-fax"
          onClick={() => onCopy('Fax', faxShown)}
        >
          {faxCopied ? 'Copied' : 'Copy fax'}
        </Button>
      )}
      {href && (
        <a
          href={href}
          className="btn btn-secondary btn-lg btn-block"
          aria-label={`Call ${phoneShown}`}
          data-record-call
        >
          <Icon name="phone" size="md" px={17} />
          Call
        </a>
      )}
    </div>
  )
}

/* The record's two long lists, each its own memoised part: the record redraws
   as its stages land and its reads return, and rebuilding a few dozen plan
   rows each time was most of that redraw's cost (search-place-open). They
   redraw only when the office's own answers change. */

/** `YYYY-MM-DD` as `7 Oct 2026`: split, never `new Date`, so the day
 *  cannot shift a timezone over. A string that is not a date prints as is. */
const formatVerifiedDate = (ymd: string) => {
  const parts = ymd.split('-')
  if (parts.length !== 3) return ymd
  const [y, m, d] = parts
  const monthIndex = Number(m) - 1
  const day = Number(d)
  // Number('') is 0, and a month index of -1 would read December off the end.
  if (!/^\d{4}$/.test(y) || !Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11
      || !Number.isInteger(day) || day < 1) return ymd
  return formatDay(new Date(Number(y), monthIndex, day))
}

/** The insurance card mark (`M.card` / `M.cardq`): filled and
 *  edged for Accepts, the outline alone for Not sure, struck through for
 *  Doesn't accept. Decorative: the word beside it says the answer. */
function CardMark({ status }: { status: InsuranceStatus }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5 flex-none" focusable="false">
      {status === 'accepted' && <rect x={1} y={3} width={12} height={8.5} rx={1.6} fill="currentColor" opacity={0.16} />}
      <rect x={1} y={3} width={12} height={8.5} rx={1.6} fill="none" stroke="currentColor" strokeWidth={1.3} />
      <path d="M1 5.8h12" stroke="currentColor" strokeWidth={1.3} />
      {status === 'accepted' && <path d="M3.3 9h3" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />}
      {status === 'declined' && <path d="M2 12.6 12 1.6" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />}
    </svg>
  )
}

/** A plan's answer on the ledger: the card mark and the word. Accepts is
 *  the mark in the ok green beside an ink word; Not sure and Doesn't accept
 *  take their state's color, mark and word, so nothing is said by color
 *  alone. */
function PlanAnswer({ status }: { status: InsuranceStatus }) {
  const tone = status === 'accepted'
    ? 'text-[var(--ds-color-ink)] [&>svg]:text-[var(--ds-color-ok)]'
    : status === 'declined' ? 'text-[var(--ds-color-no)]' : 'text-[var(--ds-color-unknown)]'
  /* The word sits on the plan name's baseline: the line aligns its parts by
     baseline, and an answer whose first part is the mark would take the
     mark's bottom edge as its own, 3 px off the name. The mark centers on
     the word; the word gives the answer its baseline. */
  return (
    <span className={`inline-flex flex-none items-baseline gap-1.5 whitespace-nowrap [&>svg]:self-center ${tone}`} data-intent={statusIntentFor(status)}>
      <CardMark status={status} />
      {answerWord('insurance', status)}
    </span>
  )
}

/** The dotted leader from a name to its answer (`.lead`): 28
 *  at the least, lifted 4 to sit on the text's baseline, and drawn in green
 *  from the left while the line is under the pointer (a transform only; at
 *  once under reduced motion). */
function Leader() {
  return (
    <span
      aria-hidden="true"
      className="relative min-w-7 flex-[1_0_1.75rem] -translate-y-1 border-b-[length:var(--ds-line-strong)] border-dotted border-[var(--ds-color-line-2)]
        after:absolute after:inset-x-0 after:-bottom-[var(--ds-line-strong)] after:origin-left after:scale-x-0 after:border-b-[length:var(--ds-line-strong)] after:border-dotted after:border-[var(--ds-color-accent)] after:transition-transform after:duration-[var(--ds-motion-mid)] after:ease-[var(--ds-ease-out)] after:content-['']
        group-hover:after:scale-x-100"
    />
  )
}

/** Insurance as a ledger (`.ledger`): plan by plan, the name,
 *  a dotted leader and the answer on one ruled line. A long plan name wraps
 *  rather than being cut short. A plan the search asked for is bold and says
 *  so ("in your search"). */
const PlansInSearch = createContext<ReadonlySet<string>>(new Set())
const InsuranceList = memo(function InsuranceList({ insurance }: { insurance: Office['insurance'] }) {
  const inSearch = useContext(PlansInSearch)
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)]">
      {Object.entries(insurance).map(([plan, status]) => {
        const hit = inSearch.has(plan)
        return (
          <li
            key={plan}
            className="group flex min-h-8 items-baseline gap-2.5 border-b border-[var(--ds-color-line)] py-1.5 text-[length:var(--fs-15)]"
          >
            <span className={`min-w-0 flex-[0_1_auto] break-words text-[var(--ds-color-ink)] ${hit ? 'font-bold' : ''}`}>
              {plan}
              {hit && <span className="ml-2 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-accent)]">in your search</span>}
            </span>
            <Leader />
            <PlanAnswer status={status} />
          </li>
        )
      })}
    </ul>
  )
})

/**
 * The Insurance section's body. The plans this
 * office answered, as before; then, apart, the insurers picked from the
 * standard list that have no answer for it yet, under "Not yet checked", on
 * a compact grid, one plan to a cell and no dots between (a clinic may hold dozens). A typed plan with no answer
 * is not listed, as before. "No plans on this office yet." only when there is
 * nothing in either part.
 */
function InsuranceLedger({ answered, children }: { answered: Office['insurance']; children: ReactNode }) {
  const fromList = useFromListPlans()
  const notChecked = [...fromList].filter((p) => answered[p] === undefined)
  const answeredCount = Object.keys(answered).length
  if (answeredCount === 0 && notChecked.length === 0) return <p className="hint">No plans on this office yet.</p>
  return (
    <>
      {answeredCount > 0 && children}
      {notChecked.length > 0 && (
        <div className={`${answeredCount > 0 ? 'mt-4 ' : ''}grid grid-cols-[minmax(0,1fr)] gap-1`} data-insurance="not-checked">
          <p className="lbl" aria-hidden="true">{NOT_YET_CHECKED}</p>
          <ul
            aria-label={NOT_YET_CHECKED}
            className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-x-4 gap-y-0.5 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]"
          >
            {notChecked.map((p) => (
              <li key={p} className="break-words" title={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/** "Echo, Stress testing" as its list, as the body's `subsOf` reads it. */
const splitSubspecialties = (value: string) =>
  value ? value.split(',').map((v) => v.trim()).filter(Boolean) : []

/**
 * The office's tags as the row of tags under the reach box: each in its kind's shape and tint, its kind named on
 * hover. The kinds are Search's tag list (search/compact/tagKinds); with no
 * list (a held clinic, or a record outside Search) a tag reads as the
 * subspecialty it was filed as.
 */
const SubspecialtyTags = memo(function SubspecialtyTags({ subspecialty }: { subspecialty: string }) {
  const kinds = useTagKinds()
  return (
    <span className="tags">
      {splitSubspecialties(subspecialty).map((name) => {
        const kind = kindOf(kinds, name)
        return (
          <span key={name} className={`tag ${kind ? KIND_CLASS[kind] : 'k-sub'}`} title={kind ? `${name} (${TAG_TYPE_LABEL[kind].toLowerCase()})` : name}>
            <span className="shape" aria-hidden="true" />
            <span className="t">{name}</span>
          </span>
        )
      })}
    </span>
  )
})

/** The standard's fact marks (page.js `M`): 14 across, decorative -- the word
 *  beside each says the answer. */
function FactMark({ kind }: { kind: 'taking' | 'unsure' | 'not' | 'talk' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5 flex-none" focusable="false">
      {kind === 'taking' && (
        <>
          <rect x={1.5} y={1.5} width={11} height={11} rx={2} fill="currentColor" opacity={0.16} />
          <rect x={1.5} y={1.5} width={11} height={11} rx={2} fill="none" stroke="currentColor" strokeWidth={1.3} />
          <path d="m4.2 7.2 2 2 3.8-4.2" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'unsure' && (
        <>
          <rect x={1.5} y={1.5} width={11} height={11} rx={2} fill="none" stroke="currentColor" strokeWidth={1.3} />
          <path d="M5.4 5.6a1.7 1.7 0 0 1 3.2.6c0 1.1-1.6 1.3-1.6 2.3M7 10.4h.01" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
        </>
      )}
      {kind === 'not' && (
        <>
          <rect x={1.5} y={1.5} width={11} height={11} rx={2} fill="none" stroke="currentColor" strokeWidth={1.3} />
          <path d="m4.8 4.8 4.4 4.4M9.2 4.8 4.8 9.2" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
        </>
      )}
      {kind === 'talk' && (
        <>
          <path d="M2 2.5h10a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1H6.4L3.6 12.2V9.9H2a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z" fill="currentColor" opacity={0.16} />
          <path d="M2 2.5h10a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1H6.4L3.6 12.2V9.9H2a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" />
          <path d="M4 5.4h6M4 7.4h3.6" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

/** New patients, the np mark and word: the ticked
 *  box and Taking in the ok green at 600, the crossed box and Not taking in
 *  the no ink, the box with a question and Not sure in the unknown ink at
 *  500. */
function NpAnswer({ value }: { value: string }) {
  const tone = value === 'accepted'
    ? 'font-semibold text-[var(--ds-color-ok)]'
    : value === 'declined' ? 'font-semibold text-[var(--ds-color-no)]' : 'font-medium text-[var(--ds-color-unknown)]'
  const mark = value === 'accepted' ? 'taking' : value === 'declined' ? 'not' : 'unsure'
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${tone}`} data-intent={statusIntentFor(value)}>
      <FactMark kind={mark} />
      {answerWord('new_patients', value)}
    </span>
  )
}

/** Spanish spoken, `.es`: Yes is the talk mark in the muted
 *  ink beside the word in ink; No and Not sure are the word alone, muted
 *  and regular (`.none`). */
function SpanishAnswer({ value }: { value: string }) {
  if (value === 'accepted') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[var(--ds-color-ink)] [&>svg]:text-[var(--ds-color-muted)]" data-intent={statusIntentFor(value)}>
        <FactMark kind="talk" />
        {answerWord('spanish', value)}
      </span>
    )
  }
  return (
    <span className="font-normal text-[var(--ds-color-muted)]" data-intent={statusIntentFor(value)}>
      {answerWord('spanish', value)}
    </span>
  )
}

/** Suggest a change's "Was ..." words for a changed box, by its change key. */
const WasContext = createContext<(key: string) => string | undefined>(() => undefined)

/**
 * A form field of Suggest a change (the intake cell, controls.css
 * `.field-cell`): one box per question, the label on top inside it, the value
 * under it, the 1.5 px form edge. The label carries an id (`ed-<field>`).
 * `label` wraps a plain input so its name is the label's words;
 * a composite control (a picker, a segmented answer) names itself from the id
 * instead. The hint sits under the box, outside the label, so it never
 * becomes part of the control's name.
 *
 * The form is a copy of the record. A box whose value differs from the
 * record's says so: the soft green ground, "Changed" beside its label, and
 * what was there under the value ("Was 920-555-0133"). "Changed" sits beside
 * the label, never inside it, so the control's name stays the label's words.
 */
function FormField({ field, label, children, hint, wrap = 'label', className = '', changeKey, error }: {
  field: string
  label?: string
  /** A function child is handed what the control must carry to be read with
   *  its hint and its error (`aria-describedby`, `invalid`). */
  children: ReactNode | ((a: { 'aria-describedby': string | undefined; invalid: boolean }) => ReactNode)
  hint?: ReactNode
  wrap?: 'label' | 'div'
  className?: string
  /** The key this box's change travels under, when it is not `field`
   *  (Release 1's specialties list). */
  changeKey?: string
  /** The plain sentence for a refused value: `is-error` on the cell, the
   *  label in the declined ink, and the line under the box (as `Field` draws it). */
  error?: string
}) {
  /* What the record holds there, in words, once the box differs from it
     (the form's WasContext); undefined while it is as the record is. */
  const was = useContext(WasContext)(changeKey ?? field)
  /* A refused value is no change: the cell is drawn plain with its error (red
     border and label), never "edited" and never "Added" (mock frame 4). */
  const changed = was !== undefined && !error
  /* A box the office never had a value in says "Added", with no "Was" line
     (`wasWords` answers an empty string for it). */
  const added = was === ''
  const hintId = hint ? `ed-${field}-hint` : undefined
  const errorId = error ? `ed-${field}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const body = typeof children === 'function' ? children({ 'aria-describedby': describedBy, invalid: Boolean(error) }) : children
  const title = (
    <span
      className={`col-start-1 row-start-1 text-[length:var(--fs-13)] font-semibold leading-[var(--ds-type-lh-ui)] ${changed ? 'text-[var(--ds-color-ink)]' : 'text-[var(--ds-color-muted)]'} ${error ? 'cl-err' : ''}`}
      id={`ed-${field}`}
    >
      {label ?? formLabel(field)}
    </span>
  )
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1.5 ${className}`} data-changed={changed || undefined}>
      {/* The cell's own grid: the label and "Changed" share the first line,
          the control the second, "Was ..." the third. A wrapping <label> is
          `contents`, so its two children are the cell's own grid items and
          the label still names the control it holds. */}
      <div className={`field-cell grid-cols-[auto_minmax(0,1fr)] content-start gap-x-0 pr-3 ${error ? 'is-error' : ''} ${changed ? 'edited' : ''}`}>
        {wrap === 'label'
          ? <label className="contents">{title}<span className="col-span-2 row-start-2 min-w-0">{body}</span></label>
          : <>{title}<div className="col-span-2 row-start-2 min-w-0 pt-1">{body}</div></>}
        {changed && <span className={`chg col-start-2 row-start-1 ${CHANGED_MARK}`}>{added ? 'Added' : 'Changed'}</span>}
        {changed && !added && <span className="was col-span-2 row-start-3 [overflow-wrap:anywhere]">{was}</span>}
      </div>
      {hint && <p className="hint" id={hintId}>{hint}</p>}
      {error && (
        <p id={errorId} role="alert" className="error-line">
          <Icon name="alert-triangle" size="md" className="mt-px" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

/**
 * The record's own page names the office in the fax header line: drawn
 * only there, so a record in the Search drawer never hands Search's line
 * (the search in words and its count) back to the shell.
 */
function FaxLineNamesOffice({ name }: { name: string }) {
  useFaxLine({ words: name })
  return null
}

/**
 * While Suggest a change is open the fax header line says so: "Suggest a change: Orrisvale Physical Therapy,
 * Oconomowoc", then the changes counted as they are made ("1 change"). The
 * shell retypes the words as they change.
 *
 * The line has one speaker at a time (components/faxLine.ts), and Search is
 * speaking when the form opens from its drawer. So this takes the line over
 * and hands back what was there when the form closes: the shell's setter
 * takes an updater, which reads what the line held (outside the shell the
 * setter is a no-op and so is this).
 */
function FaxLineSuggests({ office, changes }: { office: Office; changes: number }) {
  const publish = useContext(FaxLineContext) as unknown as Dispatch<SetStateAction<FaxLineSay | null>>
  const before = useRef<FaxLineSay | null | undefined>(undefined)
  const words = `Suggest a change: ${office.provider_name}${office.location ? `, ${office.location}` : ''}`
  useEffect(() => {
    publish((held) => {
      if (before.current === undefined) before.current = held
      return { words, count: { n: changes, noun: changes === 1 ? 'change' : 'changes' } }
    })
  }, [publish, words, changes])
  // Read when the update runs, not now: the take-over above may not have run yet.
  useEffect(() => () => publish(() => before.current ?? null), [publish])
  return null
}

/** Suggest a change's line under the name (`.sug .p-sub`):
 *  the main specialty and how many more ("Physical Therapy +1"), the town,
 *  and how many offices the change reaches. */
function suggestMetaLine(office: Office): string {
  const list = specialtyList(office)
  const main = list.find((x) => x.main) ?? list[0]
  const doing = main ? `${main.name}${list.length > 1 ? ` +${list.length - 1}` : ''}` : office.specialty
  return [doing, office.location, '1 office'].filter(Boolean).join(' · ')
}

interface OfficeDetailPanelProps {
  officeId: number
  /** Offered only where the wizard can actually be mounted (the Search page). */
  onCopyToNewLocation?: (office: Office) => void
  onEditAllLocations?: (office: Office) => void
  /**
   * The filters the record was reached under. "Edit all" counts and edits only
   * the sites these match, so the number on the button is the number of records
   * the request will touch. Absent on the standalone /offices/:id route, where
   * no search led here and every site of the practice is in scope.
   */
  siblingFilters?: OfficeFilters
  /**
   * Edit mode, optionally controlled by the parent.
   *
   * The trigger lives in this component now, wherever the record renders, so
   * nothing outside has to reach in -- but the boolean stays liftable: a host
   * that wants to know whether a record is mid-edit (to keep a list from
   * re-sorting under it, say) passes `onEditingChange` and this falls back to
   * its own state everywhere else.
   */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
  /** False when the parent renders its own trigger. */
  showEditAction?: boolean
  /** False inside the record drawer, whose chrome band already prints the name. */
  showTitle?: boolean
  /**
   * True on the standalone `/offices/:id` page (OfficeDetail): the record is
   * already its own full page, so More actions does not offer "Open full
   * page" (a no-op there).
   */
  fullPage?: boolean
  /**
   * The office id whose editor should open once this record has loaded. The
   * command palette's "Request an update…" sets it: `load()` resets edit mode
   * before the fetch, so the request has to be applied after the office lands,
   * not alongside the selection. Read inside the fetch's `.then`, never a
   * dependency of the load effect.
   */
  editOnLoad?: number
}

/** A value a small part of the record reads without redrawing the whole
 *  record when it changes (the sibling count). */
interface Store<T> {
  get: () => T
  set: (next: T) => void
  subscribe: (listener: () => void) => () => void
}
function createStore<T>(initial: T): Store<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return
      value = next
      for (const l of listeners) l()
    },
    subscribe(l) {
      listeners.add(l)
      return () => { listeners.delete(l) }
    },
  }
}

/** Runs, in order, the updates held while the record was drawing. */
function drain(queue: { current: (() => void)[] }) {
  const held = queue.current
  queue.current = []
  for (const apply of held) apply()
}

/** "Suggest a change for these N offices", once the search matched more
 *  than one site of this practice. The count lands a read after the office
 *  does; only this entry (drawn only while the menu is open) shows it. */
function EditAllItem({ count, onPick, disabled = false }: { count: Store<number>; onPick: () => void; disabled?: boolean }) {
  const n = useSyncExternalStore(count.subscribe, count.get)
  if (n <= 1) return null
  return (
    <MenuItem icon="layout-rows" disabled={disabled} onClick={onPick}>
      Suggest a change for these {n} offices
    </MenuItem>
  )
}

/**
 * The record, memoised: a host that re-renders for its own reasons (Search
 * shutting the drawer on a click in the list, its results updating) must not
 * redraw the whole record in that click's frame (the list is clicked while
 * the record is still drawing its stages). The host's
 * copy and edit-all callbacks arrive as fresh arrows on every render, so this
 * wrapper hands the body stable ones that call the latest; the body then
 * redraws only when the record's own inputs change. `onEditingChange` passes
 * through as given: the load effect follows its identity on purpose (hosts
 * keep it stable).
 */
/* The card pull notes which row was pressed, before Search opens the record
   (lib/cardPull): installed with the record, once per app load. */
installCardPull()

export default function OfficeDetailPanel(props: OfficeDetailPanelProps) {
  const latest = useRef(props)
  useLayoutEffect(() => { latest.current = props })
  const hasCopy = !!props.onCopyToNewLocation
  const hasEditAll = !!props.onEditAllLocations
  const onCopyToNewLocation = useMemo(
    () => (hasCopy ? (o: Office) => latest.current.onCopyToNewLocation?.(o) : undefined),
    [hasCopy],
  )
  const onEditAllLocations = useMemo(
    () => (hasEditAll ? (o: Office) => latest.current.onEditAllLocations?.(o) : undefined),
    [hasEditAll],
  )
  return (
    <OfficeDetailBody
      {...props}
      onCopyToNewLocation={onCopyToNewLocation}
      onEditAllLocations={onEditAllLocations}
    />
  )
}

const OfficeDetailBody = memo(function OfficeDetailBody({
  officeId, onCopyToNewLocation, onEditAllLocations, siblingFilters,
  editing: editingProp, onEditingChange, showEditAction = true, showTitle = true, editOnLoad, fullPage = false,
}: OfficeDetailPanelProps) {
  const [office, setOffice] = useState<Office | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [notes, setNotes] = useState<PersonalNote[]>([])
  const [noteText, setNoteText] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteRefusal, setNoteRefusal] = useState<Refusal | null>(null)
  const [notesRefusal, setNotesRefusal] = useState<Refusal | null>(null)
  const [closeRefusal, setCloseRefusal] = useState<Refusal | null>(null)

  const [editingSelf, setEditingSelf] = useState(false)
  const editing = editingProp ?? editingSelf
  // Memoized (rather than a plain const re-created every render) so `load`
  // below can safely name it as a dependency of the officeId/canMaintain/
  // siblingFilters effect: an identity that changed on every render would
  // make that effect re-run -- and refetch the office -- on every render too.
  const setEditing = useCallback((next: boolean) => {
    setEditingSelf(next)
    onEditingChange?.(next)
  }, [onEditingChange])
  const [form, setForm] = useState<Record<string, string>>({})
  /* The town picked from the list (its text goes in `form.location`, its ids beside it on send),
     the list it is picked from (read once the form opens), and the API's town refusal, said as written. */
  const [townPick, setTownPick] = useState<TownPick | null>(null)
  const [placeRows, setPlaceRows] = useState<PlaceOption[]>([])
  const [townError, setTownError] = useState('')
  /* Clinic leads: the "Part of a group" block. Kept apart from `form` (the
     office's own fields): these only say where to look, and are sent only when filled. */
  const [groupName, setGroupName] = useState('')
  const [groupSite, setGroupSite] = useState('')
  const [samePick, setSamePick] = useState<PickedOffice | null>(null)
  /** Set once Review changes is pressed with a group website that is no web address, so the box says why. */
  const [siteRevealed, setSiteRevealed] = useState(false)
  /** The group name box was left (or Review changes was pressed) with a name the server would refuse: the box says so. */
  const [nameRevealed, setNameRevealed] = useState(false)
  /** The server refused the group website (a 422 that names it): the same error line, until the box is edited. */
  const [siteRefusedByServer, setSiteRefusedByServer] = useState(false)
  /* The office's own website box ("How to reach them"), held to the same one
     rule as the group website (the server checks `website` on every update): set once Review changes is pressed with no web
     address in it, and when a 422 names `website`, until the box is edited. */
  const [websiteRevealed, setWebsiteRevealed] = useState(false)
  const [websiteRefusedByServer, setWebsiteRefusedByServer] = useState(false)
  /** The form's specialties, the main one first. */
  const [specNames, setSpecNames] = useState<string[]>([])
  /* The ages in the update form. `null` is "as the office has
     them": the editor then reads the office's own rows, and nothing is sent.
     "Clear all ages" is its own flag, sent only beside an empty list. */
  const [ageRows, setAgeRows] = useState<AgeRangeRow[] | null>(null)
  const [agesCleared, setAgesCleared] = useState(false)
  const [insuranceForm, setInsuranceForm] = useState<Record<string, InsuranceStatus>>({})
  const [addedPlans, setAddedPlans] = useState<Set<string>>(new Set())
  const [allPlans, setAllPlans] = useState<string[]>([])
  const [specialties, setSpecialties] = useState<ValueCount[]>([])
  const [subspecialties, setSubspecialties] = useState<ValueCount[]>([])
  /* "Usually referred by a specialist (...)". The
     record reads it from the catalog rows it loads for Suggest a change;
     inside Search's drawer the page's own lookup answers until they land. */
  const pageSpecialistNote = useSpecialistNoteLookup()
  const ownSpecialistNote = useMemo(() => specialistNoteLookup(specialties, subspecialties), [specialties, subspecialties])
  const specialistNoteOf = useCallback(
    (name: string, id?: number | null) => ownSpecialistNote(name, id) ?? pageSpecialistNote(name, id),
    [ownSpecialistNote, pageSpecialistNote],
  )
  /** A catalog row as a picker option, with its referral note as the option's quiet second line. */
  const withReferralHint = (v: ValueCount) => {
    const note = referralOf(v)?.note
    return note ? { value: v.value, count: v.count, hint: note } : { value: v.value, count: v.count }
  }
  const [planToAdd, setPlanToAdd] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [verifying, setVerifying] = useState(false)
  /** The office checked in this visit: its Mark verified reads "Checked
   *  today" (`.done-v`) instead of going away. */
  const [checkedToday, setCheckedToday] = useState<number | null>(null)
  // Locations the current search matched, which is what "Edit all" will reach.
  // Drives whether it is offered at all -- on a single site it would be a
  // menu entry that does nothing. A store, not state: see `EditAllItem`.
  const [siblingCount] = useState(() => createStore(1))
  const [actionsOpen, setActionsOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeReason, setCloseReason] = useState('')
  const [closeDate, setCloseDate] = useState('')
  // Set while the three day lists hold a half-chosen or impossible day.
  const [closeDateProblem, setCloseDateProblem] = useState<string | null>(null)
  // Set when submit is pressed with a half-chosen day, so the lists say why.
  const [closeDateReveal, setCloseDateReveal] = useState(false)
  const [closeBusy, setCloseBusy] = useState(false)
  /** A failed send, said inside Suggest a change (where the edits still are),
   *  never on the record behind it. */
  const [submitError, setSubmitError] = useState('')
  /** Which number was just copied, and how many times (the stamp moment
   *  presses once per copy). */
  const [copied, setCopied] = useState<{ kind: string; n: number } | null>(null)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current) }, [])
  const { toast } = useToast()
  /** The record's root (the skeleton while the first read is on its way):
   *  where the card pull finds the head it lands in. */
  const rootRef = useRef<HTMLDivElement>(null)
  /* While Suggest a change is open its drawer is a modal: the record behind it
     leaves the accessibility tree, so a screen reader (and a test) reads one
     "How to reach them", the form's. Set after the drawer has taken focus (a
     child's effect runs first), never while focus is still on a button in the
     record, which a browser refuses to hide. Not `inert`: that would blur the
     button the drawer hands focus back to. */
  useEffect(() => {
    const root = rootRef.current
    if (!editing || !root) return undefined
    root.setAttribute('aria-hidden', 'true')
    return () => root.removeAttribute('aria-hidden')
  }, [editing])
  const pulledFor = useRef<number | null>(null)
  /* The card pull (lib/cardPull), once per office opened. In Search's drawer
     the head is the drawer's own (its name, the seal line), drawn the moment
     the drawer opens, so the copy of the pressed row flies there at once. On
     the record's own page the head is the record's (RecordHeader), drawn once
     the office is read: the pull plays then, or, with no row behind it,
     only the head's landing. */
  useLayoutEffect(() => {
    if (fullPage || pulledFor.current === officeId) return
    const dialog = rootRef.current?.closest('[role="dialog"]')
    const head = dialog?.querySelector<HTMLElement>('.drawer-head')
    if (!head) return
    pulledFor.current = officeId
    playCardPull(takePullSource(officeId), head)
  }, [officeId, fullPage])
  const shownId = office?.id
  useLayoutEffect(() => {
    if (!fullPage || shownId === undefined || pulledFor.current === shownId) return
    const head = rootRef.current?.querySelector<HTMLElement>('[data-record-head]')
    if (!head) return
    pulledFor.current = shownId
    playCardPull(takePullSource(shownId), head)
  }, [shownId, fullPage])
  /* The page-title contract (pageTitle.ts): on its own page the record's
     name is the page's one h1 and its parts are h2s; in the Search drawer
     (and anywhere a page title stands above it) the name is an h2 and its
     parts h3s. */
  const pageHeadingLevel = usePageHeadingLevel()
  const titleLevel = fullPage ? pageHeadingLevel : 2
  const navigate = useNavigate()

  const { profile } = useAuth()
  /**
   * A Lite account reads the record and copies from it; it does not maintain it.
   * That covers proposing an edit, stamping "verified", and personal notes --
   * all three are staff+ at the router, so this only decides whether a control
   * that would 403 is offered at all.
   */
  const canMaintain = hasRole(profile, 'staff')
  /** The new pickers show for Release 1 only. */
  const release1 = profile?.release1 === true
  const specAsk = useSpecialtyAsk()
  const subAsk = useSpecialtyAsk({ subspecialty: true })
  /** The group block only for a clinic whose leads are read (the profile's `leads_on`). */
  const leadsOn = profile?.leads_on === true
  // The opened office's foot, "Suggest a change for this office", pressed while
  // this record is already open: the form opens now. (An office still to load
  // opens it from `load`, above.) Search clears `editOnLoad` when the form closes.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the setter is the parent's; a request from outside opens the form
    if (editOnLoad !== undefined && office?.id === editOnLoad && !editing) setEditing(true)
  }, [editOnLoad, office?.id, editing, setEditing])
  /** The prompt's "Go to notes" focuses the form's notes box. */
  const focusOfficeNotes = () => {
    document.getElementById('office-notes')?.focus()
  }
  /**
   * "Add to the notes" marks the added words in the Notes box for about
   * 3 s. The click only records the words; the mark is drawn from an effect once
   * React has written the new notes into the box (drawing it in the click saw
   * the old text and found nothing). It never moves focus or scrolls.
   */
  const [notesAdded, setNotesAdded] = useState<{ words: string } | null>(null)
  useEffect(() => {
    if (notesAdded) flashNotesWords('office-notes', notesAdded.words)
  }, [notesAdded])
  /**
   * The change trail names who proposed each edit and who decided it, which is
   * the review queue's information rather than the directory's. Advanced and
   * above, matching the endpoint -- a hidden section is not an access control,
   * so this only decides whether a section that would 403 is offered at all.
   */
  const canSeeHistory = hasRole(profile, 'steward')
  /* The shell's phone: 760 and under (AppShell's `(min-width: 761px)` is
     the desk). False where matchMedia is missing, so a test draws the desk. */
  const phoneLayout = useMediaQuery('(max-width: 760px)')
  /* One condition gates the personal-notes block below: both its render and
     the `GET /notes/{id}` fetch for it. */
  const showPersonalNotes = canMaintain
  /**
   * The Report button: "Report a problem with this office", beside the contact block, for every level.
   * It opens the shell's one Ask or report drawer linked to this office, so
   * nobody has to describe which one. Not offered outside the shell.
   */
  const askOrReport = useAskOrReport()
  const canReport = askOrReport !== null

  /* Answers that land while the record is still drawing its stages (the
     directory block, the personal notes, the update form's catalogs) are held and applied in the
     update that draws the next stage, rather than each redrawing the whole
     record on its own: every redraw of this body is a 15-20 ms render (dev
     build) in the frames just after the record opens. Once the last stage is drawn an answer applies at
     once, as a transition. */
  const drawing = useRef(true)
  const held = useRef<(() => void)[]>([])
  const whenDrawn = useCallback((apply: () => void) => {
    if (drawing.current) held.current.push(apply)
    else startTransition(apply)
  }, [])

  /**
   * The office's
   * links, people and inherited labels, from `GET /directory/offices/{id}`,
   * directly under the header. Keyed to the office it was read for, so a
   * record opened next never shows the previous office's links while its
   * own are on the way.
   *
   * A refused or failed call, like an unlinked office, renders nothing: the record then looks exactly
   * as it does without it.
   */
  const [directory, setDirectory] = useState<OfficeDirectoryData | null>(null)
  useEffect(() => {
    let cancelled = false
    // Wrapped, so a missing method (an older fixture, a partial mock) fails
    // as a rejection this catch owns rather than a throw that takes the
    // whole record down with it.
    Promise.resolve()
      .then(() => api.getDirectoryOffice(officeId))
      // Held while the record draws (`whenDrawn`, above): applied in the
      // record's next stage rather than as a redraw of its own.
      .then((data) => { if (!cancelled) whenDrawn(() => setDirectory(data)) })
      .catch(() => { if (!cancelled) whenDrawn(() => setDirectory(null)) })
    return () => { cancelled = true }
  }, [officeId, whenDrawn])
  // When the office has a group, or people listed at it (a clinic's own
  // office with its doctors, as a spreadsheet load adds them). An office
  // with neither stays exactly as it was.
  const directoryShown =
    directory !== null && directory.office_id === officeId && (directory.group !== null || directory.people_count > 0)
      ? directory
      : null


  /**
   * Mark verified is a person's check, so it is said as one ("Verified"
   * is the engine's word alone; the team tick is ink, never green): the
   * button turns to "Checked today" in its place, the team tick is pressed
   * into the head's seal line (lib/recordChecks, so Search's drawer head
   * says it too), the foot's check line moves to today, and the toast names
   * the office and thanks the person.
   */
  const markVerified = async () => {
    setVerifying(true)
    try {
      const before = office?.verified_at ?? null
      const updated = await api.verifyOffice(officeId)
      setOffice(updated)
      setCheckedToday(updated.id)
      noteRecordChecked(updated, before)
      const firstName = (profile?.display_name ?? '').trim().split(/\s+/)[0]
      const where = updated.location ? `${updated.provider_name}, ${updated.location}` : updated.provider_name
      toast({ intent: 'positive', title: `${where} checked.`, body: firstName ? `Thanks, ${firstName}.` : 'Thanks.' })
    } catch (e) {
      toast({
        intent: 'negative',
        title: 'Could not record that',
        body: e instanceof Error ? e.message : undefined,
      })
    } finally {
      setVerifying(false)
    }
  }

  // Keeps the previous record on screen while the next one loads, so arrowing
  // down a list doesn't strobe the panel to a single gray word and back.
  const hasContent = office !== null

  /**
   * Suggest a change edits a copy of the record, never the record: the form
   * starts from the office as it is, and Cancel (or a sent request) puts the
   * copy back to it, so the next Suggest a change starts clean.
   */
  const resetCopy = (o: Office) => {
    setForm({
      ...Object.fromEntries(STATIC_FIELDS.map((f) => [f, formStart(f, String((o as unknown as Record<string, unknown>)[f] ?? ''))])),
      [NAME_FIELD]: o.provider_name ?? '',
    })
    setSpecNames(specialtyList(o).map((s) => s.name))
    setInsuranceForm(o.insurance)
    setAddedPlans(new Set())
    setPlanToAdd('')
    setGroupName('')
    setGroupSite('')
    setSamePick(null)
    setSiteRevealed(false)
    setNameRevealed(false)
    setSiteRefusedByServer(false)
    setWebsiteRevealed(false)
    setWebsiteRefusedByServer(false)
    setTownPick(null)
    setTownError('')
  }

  /** Closes Suggest a change and drops the copy's edits. */
  const closeForm = () => {
    setEditing(false)
    setReviewing(false)
    setSubmitError('')
    setNotesRefusal(null)
    setAgeRows(null)
    setAgesCleared(false)
    if (office) resetCopy(office)
  }

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/edit/review UI state before the async api.getOffice() fetch below runs
    setLoading(true)
    setEditing(false)
    setReviewing(false)
    setSubmitted(false)
    setError('')
    setAgeRows(null)
    setAgesCleared(false)
    setCheckedToday(null)
    drawing.current = true
    /* Answers for a run this effect has since left (the next office, or
       StrictMode's mount-unmount-mount in development) are dropped: each
       would otherwise land and redraw the whole record a second time, and a
       slow answer for the previous office could
       land over the next one. */
    let cancelled = false
    api
      .getOffice(officeId)
      .then((o) => {
        if (cancelled) return
        /* A transition, so the record's first full render is time-sliced
           rather than one blocking frame just after it opens. `loading` clears in the same update, so
           no frame shows the skeleton gone and the record not yet drawn. */
        startTransition(() => {
          drain(held)
          setOffice(o)
          resetCopy(o)
          if (editOnLoad === o.id) setEditing(true)
          setLoading(false)
        })
        // Sibling count for the "Edit all N" affordance. Asked for as a whole
        // name rather than a substring re-filtered here: the old form could hit
        // the limit on other practices containing this name and undercount, so
        // the entry offered fewer locations than the change would reach.
        //
        // Carries the search's own filters, so the count is of the sites the
        // edit will actually reach. A practice filed under two specialties has
        // sites the current search never returned, and offering to edit all
        // eight from a result that showed six would change records the user
        // was not looking at.
        api.listOffices({
          ...(siblingFilters ?? {}),
          name: o.provider_name, name_exact: true, search_field: 'provider_name',
          include_closed: true, limit: 50,
          sort: undefined, direction: undefined, offset: undefined,
        })
          .then((page) => { if (!cancelled) siblingCount.set(page.rows.length) })
          .catch(() => { if (!cancelled) siblingCount.set(1) })
      })
      .catch((e) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : "We couldn't load this office. Try again.")
        setLoading(false)
        // Nothing more will draw: what was held applies now.
        drawing.current = false
        startTransition(() => drain(held))
      })
    // Skipped for Lite rather than fired and swallowed: the endpoint is staff+,
    // so this would be a guaranteed 403 on every record they open, filling the
    // Logs tab with failures that aren't failures.
    if (showPersonalNotes) {
      api.getNotes(officeId).then((n) => { if (!cancelled) whenDrawn(() => setNotes(n)) }).catch(() => {})
    }
    // The catalogs behind the update form's plan and specialty controls. Failing
    // quietly is right: SearchSelect still accepts a typed value with an empty
    // option list, so a slow or refused catalog costs the suggestions, never
    // the edit. Settled together and applied in one update, so the three
    // answers cost the record one re-render rather than three (each was a
    // dropped frame just after the record opened) -- and, while the record
    // is still drawing, none of its own (`whenDrawn`).
    Promise.allSettled([api.listInsurancePlans(), api.listSpecialties(), api.listSubspecialties()])
      .then(([plans, specs, subs]) => {
        if (cancelled) return
        whenDrawn(() => {
          if (plans.status === 'fulfilled') setAllPlans(plans.value.map((p) => p.name))
          if (specs.status === 'fulfilled') setSpecialties(specs.value)
          if (subs.status === 'fulfilled') setSubspecialties(subs.value)
        })
      })
    return () => { cancelled = true }
  }

  // oxlint-disable-next-line react-hooks/exhaustive-deps -- editOnLoad is read inside load() deliberately, never as a dependency: see the prop's doc comment
  useEffect(load, [officeId, canMaintain, showPersonalNotes, siblingFilters, setEditing])

  // The town list, read once Suggest a change opens (never for a record only read).
  const placesAsked = useRef(false)
  useEffect(() => {
    if (!editing || placesAsked.current) return
    placesAsked.current = true
    Promise.resolve().then(() => api.listPlaces({ scope: 'reference' })).then((r) => setPlaceRows(r.options)).catch(() => { placesAsked.current = false })
  }, [editing])

  // The same request against a record that is already loaded -- the palette
  // asking for an update on the office already open -- never re-runs load(),
  // so it is answered here. A newly selected office is handled inside
  // load()'s .then instead: by the time it lands, the parent has already
  // cleared the prop in response to load()'s own reset.
  useEffect(() => {
    if (editOnLoad !== undefined && office !== null && office.id === editOnLoad && editOnLoad === officeId) {
      // oxlint-disable-next-line react/set-state-in-effect -- the setter is the parent's; a request from outside opens the form
      setEditing(true)
    }
  }, [editOnLoad, office, officeId, setEditing])

  /* Subspecialty is one comma-separated string on the record and a list in the
     control, exactly as OfficeWizard treats it -- split on read, join with
     ", " on write. Two representations of one field is the kind of thing that
     drifts, so both surfaces do it the same way. */
  const subsOf = splitSubspecialties

  const addPlan = (plan: string) => {
    if (!plan || plan in insuranceForm) return
    setInsuranceForm((s) => ({ ...s, [plan]: 'unknown' }))
    setAddedPlans((s) => new Set(s).add(plan))
    setPlanToAdd('')
  }

  const removeAddedPlan = (plan: string) => {
    setInsuranceForm((s) => { const { [plan]: _drop, ...rest } = s; return rest })
    setAddedPlans((s) => { const next = new Set(s); next.delete(plan); return next })
  }

  const addNote = async () => {
    if (!noteText.trim()) return
    const refusal = refuse({ text: noteText.trim() })
    if (refusal) { setNoteRefusal(refusal); return }
    setNoteBusy(true)
    try {
      const note = await api.addNote(officeId, noteText.trim())
      setNotes((n) => [note, ...n])
      setNoteText('')
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setNoteRefusal(serverRefusal); return }
      // Previously unguarded: the failure surfaced as an unhandled rejection
      // and the note simply never appeared.
      toast({
        intent: 'negative',
        title: 'Could not save that note',
        body: e instanceof Error ? e.message : undefined,
      })
    } finally {
      setNoteBusy(false)
    }
  }

  const saveNote = async (id: number, text: string) => {
    const updated = await api.updateNote(id, text)
    setNotes((n) => n.map((note) => (note.id === id ? updated : note)))
  }

  const deleteNote = async (id: number) => {
    try {
      await api.deleteNote(id)
      setNotes((n) => n.filter((note) => note.id !== id))
    } catch {
      toast({ intent: 'negative', title: 'Could not delete that note' })
    }
  }

  /**
   * Closing is a proposal, exactly like a field correction. Staff can start it;
   * only a steward's approval actually marks the office closed. An office is
   * never "closed" by editing its name (for example a zz prefix), which
   * would corrupt the name and leave no record of when or why.
   */
  const submitClosure = async () => {
    if (!office || !closeReason.trim()) return
    const refusal = refuse({ reason: closeReason.trim() })
    if (refusal) { setCloseRefusal(refusal); return }
    if (closeDateProblem) { setCloseDateReveal(true); return }
    setCloseBusy(true)
    try {
      if (office.is_closed) {
        await api.proposeReopen(officeId, closeReason.trim())
      } else {
        await api.proposeClosure(officeId, {
          reason: closeReason.trim(),
          closed_on: closeDate || undefined,
        })
      }
      setClosing(false)
      setCloseReason('')
      setCloseDate('')
      setCloseDateProblem(null)
      setCloseDateReveal(false)
      toast({
        intent: 'positive',
        title: office.is_closed ? 'Reopening submitted for review' : 'Closure submitted for review',
        body: 'A reviewer will check it before it goes live.',
      })
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setCloseRefusal(serverRefusal); return }
      toast({
        intent: 'negative',
        title: 'Could not submit that',
        body: e instanceof Error ? e.message : undefined,
      })
    } finally {
      setCloseBusy(false)
    }
  }

  /**
   * A steward cancels an approved closing still
   * ahead. The office was open all along, so only the note goes; the API's
   * own line says why when it refuses.
   */
  const canCancelClosing = hasRole(profile, 'steward')
  const [historyReload, setHistoryReload] = useState(0)
  const cancelClosing = async () => {
    if (!office) return
    try {
      await api.cancelScheduledClosure(officeId)
      setOffice((o) => (o ? { ...o, closing_on: null } : o))
      // The trail's "Closing ... Approved by ..." line goes at once too.
      setHistoryReload((n) => n + 1)
      toast({ intent: 'positive', title: 'Closing cancelled' })
    } catch (e) {
      // 404: nothing left to cancel -- the hourly pass closed the office in
      // the meantime. Read the record again so it shows what is true now.
      if (e instanceof ApiError && e.status === 404) {
        refreshOffice()
        setHistoryReload((n) => n + 1)
      }
      toast({
        intent: 'negative',
        title: 'Could not cancel the closing',
        body: e instanceof Error ? e.message : undefined,
      })
    }
  }

  const copyValue = (kind: string, value: string) => {
    navigator.clipboard.writeText(value)
      .then(() => {
        setCopied((c) => ({ kind, n: (c?.n ?? 0) + 1 }))
        if (copiedTimer.current) clearTimeout(copiedTimer.current)
        // The standard's stamp hold, then its fade.
        copiedTimer.current = setTimeout(() => setCopied(null), STAMP_HOLD_MS + STAMP_FADE_MS)
        // The standard's words: what was copied, and what to do with it.
        toast(kind === 'Fax'
          ? {
            intent: 'positive',
            title: `Fax ${value} copied.`,
            body: office?.is_closed ? 'This office is closed: check before you send a referral.' : 'Paste it into your fax cover sheet.',
          }
          : { intent: 'positive', title: `${kind} ${value} copied.` })
      })
      .catch(() => toast({ intent: 'negative', title: 'Could not copy', body: 'Clipboard access needs a secure connection.' }))
  }

  const copySummary = async () => {
    if (!office) return
    const accepted = Object.entries(office.insurance).filter(([, s]) => s === 'accepted').map(([p]) => p)
    const specLine = namesLine(specialtyList(office))
    const region = regionUnlessTown(office.location, office.region)
    const text = [
      office.provider_name,
      `${specLine}${office.subspecialty ? ` · ${office.subspecialty}` : ''}`,
      // As every screen prints them ("262-555-0125"), never as stored
      // ("(262) 555-0125"). Labeled, so the
      // two numbers can't be mistaken for each other once pasted.
      office.phone ? `Phone ${phoneText(office.phone)}` : '',
      office.fax ? `Fax ${phoneText(office.fax)}` : '',
      `${office.location}${region ? ` (${region})` : ''}`,
      accepted.length ? `Accepts: ${accepted.join(', ')}` : '',
    ].filter(Boolean).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast({ intent: 'positive', title: 'Summary copied' })
    } catch {
      // Optional chaining used to swallow this, so on a non-secure context the
      // button did nothing at all with no signal.
      toast({ intent: 'negative', title: 'Could not copy', body: 'Clipboard access needs a secure connection.' })
    }
  }

  /**
   * The exact payload that would be submitted, as before/after pairs. The old
   * flow computed this silently and posted it with a `changes_summary` of raw
   * field keys -- the user never saw what they were proposing.
   */
  /**
   * The office's own rows as editor rows. Each program row carries its
   * own `tag_id`, so it is matched to a label on
   * the office's chain (the directory section's inherited labels) by id,
   * never by name: two programs sharing a name (or a rename mid-flight)
   * could otherwise match the wrong tag. A program row no id on the chain
   * matches makes the editor read-only: sending the list without its tag
   * would turn that program's ages into the whole office's.
   */
  const programTags = useMemo(() => {
    const tags = directory && directory.office_id === officeId ? directory.tags : []
    return tags.map((t) => ({ id: String(t.tag.id), name: t.tag.name }))
  }, [directory, officeId])
  const officeAges = useMemo(() => {
    const rows: AgeRangeRow[] = []
    let unmatched = false
    for (const r of office?.age_ranges ?? []) {
      if (!r.program) {
        rows.push({ minAgeMonths: r.min_age_months, underAgeMonths: r.under_age_months })
        continue
      }
      const tag = r.tag_id !== null ? programTags.find((t) => t.id === String(r.tag_id)) : undefined
      if (!tag) unmatched = true
      rows.push({ minAgeMonths: r.min_age_months, underAgeMonths: r.under_age_months, tagId: tag?.id ?? null, programName: r.program })
    }
    return { rows, unmatched }
  }, [office, programTags])
  const programOptions: ProgramOption[] = programTags
  const editorRows = ageRows ?? officeAges.rows
  const agePayload: AgeRangeIn[] = ageRangesPayload(editorRows)
  const agesChanged = agesCleared || (ageRows !== null && !sameAgeRanges(agePayload, ageRangesPayload(officeAges.rows)))
  /** Read through its Pedi mark: no office-wide rows, and the server's text
   *  carries the legacy hint -- so "Clear all ages" names the hint it ends. */
  const readThroughPediMark = Boolean(
    office && !officeAges.rows.some((r) => !r.tagId) && LEGACY_HINT.test(office.ages_text ?? ''),
  )

  /** Reads the record again after a write, without resetting what else the
   *  panel holds (the form, the sibling count). */
  const refreshOffice = () => {
    api.getOffice(officeId).then(setOffice).catch(() => {})
  }

  /** `officeLink(id, "ages")` (lib/deepLinks.ts): the record scrolls to the
   *  line its address names, once per office. */
  const scrolledFor = useRef<number | null>(null)
  useEffect(() => {
    if (!office || editing || scrolledFor.current === office.id) return
    const section = officeSectionFromHash(window.location.hash)
    if (!section) return
    const el = document.getElementById(officeSectionAnchor(section))
    if (!el) return
    scrolledFor.current = office.id
    el.scrollIntoView?.({ block: 'center' })
  }, [office, editing])

  /* The record draws in two commits: the top (the name, the actions, how to
     reach them, what they told us) in the frame the office lands, the rest
     (insurance, notes, history, the foot) one frame later. One commit of the
     whole record costs the drawer a frame over budget on open; two smaller
     ones each fit, each rendered as a transition (a stage rendered in its
     frame callback costs that frame about 21 ms). Keyed to the office,
     so arrowing to the next record draws it the same way. */
  const [stage, setStage] = useState<{ id: number; n: number } | null>(null)
  useEffect(() => {
    if (!office) return undefined
    const n = stage?.id === office.id ? stage.n : 1
    if (n >= 3) {
      // Drawn already (the same office read again): nothing will hold the
      // answers for a stage, so they apply as they land, and any held apply now.
      if (drawing.current) {
        drawing.current = false
        if (held.current.length > 0) startTransition(() => drain(held))
      }
      return undefined
    }
    let inner = 0
    const outer = requestAnimationFrame(() => {
      // A transition, so React can split the stage's render across frames
      // and only its commit lands in one: a plain update from a frame
      // callback renders the whole stage without yielding, in that frame.
      inner = requestAnimationFrame(() => startTransition(() => {
        // The last stage: answers from here on apply as they land.
        if (n + 1 >= 3) drawing.current = false
        drain(held)
        setStage({ id: office.id, n: n + 1 })
      }))
    })
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner) }
  }, [office, stage])
  const drawn = office !== null && stage?.id === office.id ? stage.n : 1
  const restShown = drawn >= 2
  const footShown = drawn >= 3

  // The same check the server runs (`clean_url`), once `https://` is added where no scheme was typed;
  // a 422 that named the box counts until the box is edited.
  const groupSiteProblem = groupSite.trim() !== '' && (!isWebAddress(groupSite) || siteRefusedByServer)
  // A group name the server would refuse (outside 2 to 120 characters) never goes in the request.
  const groupNameSendable = groupName.trim() !== '' && isGroupName(groupName)
  /** The same refusal, said under the box once it is drawn (a blank box is no refusal). */
  const groupNameRefused = nameRevealed && groupName.trim() !== '' && !groupNameSendable
  /** The group website's error is drawn (Review was pressed with no web address in the box). */
  const groupSiteRefused = siteRevealed && groupSiteProblem
  // The office's own website, by the same rule: only when the clinic edited it and left something in it
  // (a blank box clears the website, as today; an untouched box is never sent).
  const websiteTyped = form.website ?? ''
  const websiteOnFile = office?.website ?? ''
  const websiteEdited = form.website !== undefined && websiteTyped !== websiteOnFile && websiteTyped !== formStart('website', websiteOnFile)
  const websiteProblem = websiteEdited && websiteTyped.trim() !== '' && (!isWebAddress(websiteTyped) || websiteRefusedByServer)
  /** The website's error is drawn: the box is no change, and says why. */
  const websiteRefused = websiteRevealed && websiteProblem
  const pendingChanges = useMemo(() => {
    if (!office) return []
    const out: { key: string; from: string; to: string }[] = []
    // The name: first in the review, as the box is first in the form; trimmed, never blank.
    if (office.name_editable) {
      const typedName = (form[NAME_FIELD] ?? '').trim()
      if (typedName && typedName !== (office.provider_name ?? '').trim()) {
        out.push({ key: NAME_FIELD, from: office.provider_name, to: typedName })
      }
    }
    for (const f of STATIC_FIELDS) {
      // Release 1 edits specialties as a list; the single text never sends.
      if (release1 && f === 'specialty') continue
      const current = String((office as unknown as Record<string, unknown>)[f] ?? '')
      // A town picked from the list is a change when it is not the town the office is filed
      // under (an office with no town yet gains one even when the words are the same).
      if (f === 'location' && townPick) {
        const same = townPick.town === (office.town ?? null) && (townPick.place ?? null) === (office.place ?? null)
        if (!same) out.push({ key: f, from: current, to: townPick.location })
        continue
      }
      if (f === 'website') {
        // A refused website (its error drawn) is no change; a sendable one goes as the server stores it
        // (`https://` when no scheme was typed), and one that is then what is on file is no change either.
        if (!websiteEdited || websiteRefused) continue
        const to = websiteTyped.trim() ? (normaliseWebAddress(websiteTyped) ?? websiteTyped) : websiteTyped
        if (to !== current) out.push({ key: f, from: current, to })
        continue
      }
      // The number as it was shown is the number on file, not a change.
      if (form[f] !== undefined && form[f] !== current && form[f] !== formStart(f, current)) {
        out.push({ key: f, from: current, to: form[f] })
      }
    }
    if (release1) {
      const from = specialtyList(office).map((s) => s.name)
      if (from.join('\n') !== specNames.join('\n')) {
        out.push({ key: 'specialties', from: from.join('; '), to: specNames.join('; ') })
      }
    }
    // The group block: the office never had these, so each is an addition ("Added", no "Was").
    if (groupNameSendable) out.push({ key: 'group_name', from: '', to: groupName.trim() })
    // A group website refused as no web address (its error drawn) is no change:
    // its box is drawn plain with the error, and the foot does not count it.
    if (groupSite.trim() && !groupSiteRefused) out.push({ key: 'group_website', from: '', to: normaliseWebAddress(groupSite) ?? groupSite.trim() })
    if (samePick) out.push({ key: 'same_group_office_id', from: '', to: pickedText(samePick) })
    for (const [plan, status] of Object.entries(insuranceForm)) {
      const current = office.insurance[plan] ?? 'unknown'
      if (current !== status) out.push({ key: plan, from: current, to: status })
    }
    // Ages seen, in words: sent only when changed.
    if (agesChanged) {
      out.push({
        key: 'age_ranges',
        from: office.ages_text || AGES_NOT_RECORDED,
        to: agesCleared ? 'Clears all ages' : rowsText(editorRows),
      })
    }
    return out
  }, [office, form, townPick, insuranceForm, agesChanged, agesCleared, editorRows, release1, specNames, groupName, groupNameSendable, groupSite, groupSiteRefused, samePick, websiteEdited, websiteRefused, websiteTyped])

  /** The plans the search asked for: the ledger marks them "in your search". */
  const plansInSearch = useMemo(() => new Set(siblingFilters?.insurances ?? []), [siblingFilters])

  /** Review changes: a website, group name or group website the server would refuse stays on the form, says so,
   *  and lands on the first such box in form order (the office's own website, then the group name, then the group
   *  website). A refused group name is never sent; the clinic fixes it or clears it before the review screen. */
  const reviewChanges = () => {
    const nameProblem = groupName.trim() !== '' && !groupNameSendable
    if (websiteProblem || nameProblem || groupSiteProblem) {
      if (websiteProblem) setWebsiteRevealed(true)
      if (nameProblem) setNameRevealed(true)
      if (groupSiteProblem) setSiteRevealed(true)
      document.getElementById(websiteProblem ? 'office-website' : nameProblem ? 'office-group-name' : 'office-group-website')?.focus()
      return
    }
    setReviewing(true)
  }

  const submitChangeRequest = async () => {
    if (!office || pendingChanges.length === 0) return
    const payload: ChangeRequestPayload = Object.fromEntries(
      pendingChanges.filter((c) => c.key !== 'age_ranges' && c.key !== 'specialties' && !isLeadKey(c.key)).map((c) => [c.key, c.to]),
    )
    // The lead keys travel only when filled, trimmed; the picked office as its integer id, never a name.
    if (groupNameSendable) payload.group_name = groupName.trim()
    const sentSite = normaliseWebAddress(groupSite)
    if (sentSite) payload.group_website = sentSite
    if (samePick) payload.same_group_office_id = samePick.id
    // The list travels as names with the main first, beside the single
    // key (the API's `validate_specialties`); `ChangeRequestPayload` predates
    // the list, so the one cast sits here, where it is sent.
    if (pendingChanges.some((c) => c.key === 'specialties')) {
      ;(payload as unknown as Record<string, unknown>).specialties = [...specNames]
      payload.specialty = specNames[0] ?? ''
    }
    // A town picked from the list travels by id beside its text.
    if (townPick && pendingChanges.some((c) => c.key === 'location')) Object.assign(payload, townWire(townPick))
    // The ages go as the request shape, never as words: `[]` with the flag
    // for "Clear all ages", the new list otherwise.
    if (agesChanged) {
      payload.age_ranges = agesCleared ? [] : agePayload
      if (agesCleared) payload.age_ranges_cleared = true
    }
    // Only `notes` is a listed free-text field here -- the rest of
    // STATIC_FIELDS (phone, name, and so on) are facts about the office, not
    // the notes that PHI leaks into.
    const refusal = refuse({ notes: payload.notes as string | undefined })
    if (refusal) { setNotesRefusal(refusal); setReviewing(false); return }
    setSubmitting(true)
    setSubmitError('')
    try {
      await api.submitChangeRequest({
        change_type: 'update',
        office_id: officeId,
        payload,
        changes_summary: pendingChanges.map((c) => formLabel(c.key)).join(', '),
      })
      setSubmitted(true)
      closeForm()
      toast({ intent: 'positive', title: 'Change sent for review' })
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setNotesRefusal(serverRefusal); setReviewing(false); return }
      const SUBMIT_FAILED = 'Could not submit that request. Nothing was sent - your edits are still here, so you can try again.'
      // A refused town is said as written, at the Town field.
      const townWords = townPick ? townRefusal(e instanceof Error ? e.message : '') : null
      if (townWords) { setTownError(townWords); setReviewing(false); return }
      // A 422 on a group box: the box's own error line, never the server's sentence (it names the key).
      if (isUnprocessable(e)) {
        const named = refusedLeadKeys(e)
        if (named.website) {
          setWebsiteRefusedByServer(true)
          setWebsiteRevealed(true)
          setReviewing(false)
          return
        }
        if (named.groupWebsite) {
          setSiteRefusedByServer(true)
          setSiteRevealed(true)
          setReviewing(false)
          return
        }
        if (named.groupName) { setSubmitError(SUBMIT_FAILED); return }
      }
      setSubmitError(e instanceof Error && e.message ? e.message : SUBMIT_FAILED)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading && !hasContent) {
    return (
      <div ref={rootRef} className="space-y-3" aria-busy="true">
        <Skeleton width="60%" height="1.1rem" />
        <Skeleton width="40%" height="0.8rem" />
        <Skeleton rows={6} />
      </div>
    )
  }
  if (error && !office) {
    return (
      <Alert intent="negative" title="We couldn't load this office" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
        {error}
      </Alert>
    )
  }
  if (!office) return null

  const staleness = stalenessOf(office.verified_at, office.verified_by)
  /* Mark verified while the record has never been checked; Re-verify once
     the last check is stale (see the actions row). */
  const showVerify = !office.verified_at || staleness.intent !== 'accepted'
  /* Whether any act draws before the "More actions" menu in
     the actions row below. With one there, the menu sits at the row's right
     and opens leftwards (`end`); alone -- a reader who cannot maintain the
     record, outside the shell -- it sits at the row's left edge, and a leftward panel
     would open off-screen (x = -183 on a 375 phone) or under the side rail on the
     full page, so it opens rightwards (`start`). Mirrors the three acts'
     own conditions. */
  const actsBeforeMenu =
    (canMaintain && (showEditAction || showVerify)) || canReport
  /* Copy summary is the menu's only entry when nothing
     else below would draw (the full page, nobody who can maintain, no copy
     or edit-all hooks -- Lite on /offices/:id). A menu of
     one is a tap for nothing, so Copy summary is drawn as a plain button
     there instead. Mirrors the menu's own conditions. */
  const copyOnly = fullPage && !canMaintain && !onCopyToNewLocation && !onEditAllLocations
  /** The full page (the record prints its own title) has the room for two
   *  columns; the drawer never does. */
  const wide = showTitle
  const plans = Object.entries(office.insurance)
  const acceptedCount = plans.filter(([, s]) => s === 'accepted').length
  /* The standard's sub-head, "accepts 6 of 7 plans" (14 at 500, muted).
     When no plan has an answer yet it says so, rather than "accepts 0",
     which reads as an office that takes none. */
  const planWord = plans.length === 1 ? 'plan' : 'plans'
  const noneAnswered = acceptedCount === 0 && plans.every(([, s]) => s === 'unknown')
  const insuranceAside = plans.length === 0 ? undefined
    : noneAnswered ? `${plans.length} ${planWord} · none confirmed yet`
      : `accepts ${acceptedCount} of ${plans.length} ${planWord}`
  // Plans the attribution does not cover, listed apart.
  const unconfirmedPlans = office.insurance_verified?.unconfirmed ?? []
  const unconfirmedSet = new Set(unconfirmedPlans)
  const confirmedInsurance = Object.fromEntries(plans.filter(([p]) => !unconfirmedSet.has(p))) as Office['insurance']
  const unconfirmedInsurance = Object.fromEntries(plans.filter(([p]) => unconfirmedSet.has(p))) as Office['insurance']
  const subspecialtyList = subsOf(office.subspecialty ?? '')
  /* The referral notes for what this office does -- its specialties, then its
     tags (Neuro Ophthalmology is a subspecialty in the engine's list). With
     more than one name on the record each note says which name it is for.
     Drawn in the record's head, under its specialty line; in Search's drawer the band draws them (Search.tsx). */
  const referralNotes = recordNoteLines(office, specialistNoteOf)
  /** The address as the reach box prints it: no scheme, no www, no last slash. */
  const websiteShown = (office.website ?? '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  const missingContact = [
    !office.phone && 'phone',
    !office.fax && 'fax',
    !office.website && 'website',
  ].filter(Boolean) as string[]

  /** The Ages read line. */
  const agesLine = (o: Office): ReactNode => {
    const rows = o.age_ranges ?? []
    const text = o.ages_text || AGES_NOT_RECORDED
    if (rows.length === 0) {
      return (
        <span className="inline-flex items-center gap-1">
          <span className={text === AGES_NOT_RECORDED ? 'text-[var(--muted)]' : 'text-[var(--ink)]'}><DotParts text={text} /></span>
          {clinicianGlyph(o)}
        </span>
      )
    }
    const ordered = [...rows.filter((r) => !r.program), ...rows.filter((r) => r.program)]
    const legacy = LEGACY_HINT.exec(text)
    return (
      <span className="block text-[var(--ink)]">
        {ordered.map((r, i) => (
          <span key={`${r.program ?? ''}-${r.min_age_months}-${i}`} className="block">
            {r.program ? `${r.text} (${r.program})` : r.text}
          </span>
        ))}
        {!rows.some((r) => !r.program) && (
          <span className="block text-[var(--muted)]"><DotParts text={legacy ? legacy[1] : 'Other programs not recorded'} /></span>
        )}
        {clinicianGlyph(o)}
      </span>
    )
  }

  /* Suggest a change: which boxes of the copy differ from the record, and
     what the record holds there, in words ("Was 920-555-0133"). */
  const changeByKey = new Map(pendingChanges.map((c) => [c.key, c]))
  const wasWords = (key: string): string | undefined => {
    const c = changeByKey.get(key)
    if (!c) return undefined
    if (isLeadKey(key)) return ''
    if (key === 'address_line' && !c.from) return 'Was the address on file'
    if (key === 'location' && c.from && c.from === c.to) return `Was ${c.from}, not yet from the town list`
    if (!c.from || c.from === AGES_NOT_RECORDED) return 'Was not recorded'
    return `Was ${PHONE_FIELDS.has(key) ? phoneText(c.from) : changeWord(key, c.from)}`
  }
  const sectionHeading = titleLevel === 1 ? 'h2' : 'h3'
  const ClosingHeading = sectionHeading
  /* The record's foot lists both checks when both exist (the seals): the
     record's own (a person's team tick, or the engine's rosette)
     and the engine's check of the insurance answers. */
  const insuranceCheck = office.insurance_verified

  /* Every way to reach them, defined in the order a reader is told them and
     drawn hero first: the fax with Copy fax, then the phone. */
  const copiedN = (kind: string) => (copied?.kind === kind ? copied.n : 0)
  const phoneTile = office.phone && <ContactTile kind="Phone" value={office.phone} copied={copiedN('Phone')} onCopy={copyValue} phone={phoneLayout} />
  const faxTile = office.fax && <ContactTile kind="Fax" value={office.fax} copied={copiedN('Fax')} onCopy={copyValue} closed={office.is_closed} phone={phoneLayout} />

  /* The facts box. A desk and a tablet keep the box of labeled answers (New
     patients | Spanish, then Ages seen and Booking across). A phone draws a
     grid: New patients | Ages seen,
     Spanish | Booking, two to a line. */
  const phoneCell = (col: PhoneCell['col'], ruled: boolean): PhoneCell | undefined => (
    phoneLayout ? { col, ruled } : undefined)
  const newPatientsRow = (
    <PhoneCellContext.Provider value={phoneCell('left', false)}>
      <Row label="New patients"><NpAnswer value={office.new_patients} /></Row>
    </PhoneCellContext.Provider>
  )
  const spanishRow = (
    <PhoneCellContext.Provider value={phoneCell('left', true)}>
      <Row label={formLabel('spanish')}><SpanishAnswer value={office.spanish} /></Row>
    </PhoneCellContext.Provider>
  )
  /* Ages seen: one range per line, a program's with
        its name; with no rows, the server's own sentence -- the
        legacy hint, the clinicians' ranges, or "Ages not recorded"
        in muted ink. */
  const agesRow = (
    <PhoneCellContext.Provider value={phoneCell('right', false)}>
      <Row label="Ages seen" id={officeSectionAnchor('ages')} align="text">
        {agesLine(office)}
        {/* Where seeded ages came from: the server's one-line note,
            "confirmed by" once answered -- the confirmer stamped with
            their mark. */}
        {office.ages_note && (
          <span className="mt-0.5 block text-[length:var(--fs-12)] font-normal text-[var(--ds-color-muted)]"><AgesNote office={office} /></span>
        )}
      </Row>
    </PhoneCellContext.Provider>
  )
  /* An empty answer says so in muted, regular words, never a
        bare dash: the data keeps "—" for a blank it was given. */
  const bookingRow = (
    <PhoneCellContext.Provider value={phoneCell('right', true)}>
      <Row label="Booking">
        {/^[\s\u2014\u2013-]*$/.test(office.booking_delay ?? '')
          ? <span className="font-normal text-[var(--ds-color-muted)]">Not recorded</span>
          : office.booking_delay}
      </Row>
    </PhoneCellContext.Provider>
  )

  /* The last fact, a cell across the whole box on the desk and the phone
     alike (`.cell.span`): the street address the office read sends
     (GET /offices/:id `address_line`). Blank, it says so in the muted words every empty fact
     uses. */
  const addressLine = (office.address_line ?? '').trim()
  const addressRow = (
    <PhoneCellContext.Provider value={phoneCell('full', true)}>
      <Row label="Address" align="text">
        {addressLine || <span className="font-normal text-[var(--ds-color-muted)]">Not recorded</span>}
      </Row>
    </PhoneCellContext.Provider>
  )

  return (
    <SectionLevel.Provider value={sectionHeading}>
    <div
      ref={rootRef}
      aria-busy={loading || undefined}
      className={`grid grid-cols-[minmax(0,1fr)] min-w-0 gap-6 transition-opacity ${loading ? 'opacity-60' : ''}`}
      /* This component is the record body in both its hosts -- the Search
         drawer and the /offices/:id page -- so the hook lives on this shared
         root rather than on either host container, and it resolves
         identically whichever shape is on screen. */
      data-callout="record-body"
      data-tour="record"
      /* Set once every stage of the record has drawn (see `stage`). */
      data-drawn={footShown ? '' : undefined}
    >
      {fullPage && <FaxLineNamesOffice name={office.provider_name} />}
      <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-4">
        {/* The referral notes: directly under the line that names what
            the office does, inside the head above its green rule, quietly:
            the muted ink, no icon. The specialty is never hidden for it. */}
        {showTitle && <RecordHeader office={office} level={titleLevel} notes={referralNotes} />}

        {/* Directly under the header. Renders nothing
            for an unlinked office or a refused call. */}
        <OfficeDirectorySection data={directoryShown} bodyShown={footShown} />
      </div>

      {office.is_closed && office.closure && (
        <Alert intent="negative" title="This office is closed">
          <p>
            {office.closure.closed_on
              ? `Closed ${dayMonthYear(office.closure.closed_on)}`
              : 'Closed'}
            {office.closure.reason ? ` — ${office.closure.reason}` : ''}
            {/* The recorder, stamped in the Alert's own color. */}
            {office.closure.recorded_by
              ? <>. Recorded by <PersonName name={office.closure.recorded_by} />.</>
              : '.'}
          </p>
          {office.closure.notes && <p className="mt-1">{office.closure.notes}</p>}
        </Alert>
      )}

      {/* An approved closing still ahead, where the
          closed office's line shows. The office is open until that day. */}
      {!office.is_closed && office.closing_on && (
        <Alert
          intent="caution"
          title={`Closing ${dayMonthYear(office.closing_on)}`}
          actions={canCancelClosing ? (
            <ConfirmButton
              label="Cancel closing"
              confirmLabel="Cancel the closing day"
              yesLabel="Cancel closing"
              keepLabel="Keep it"
              variant="secondary"
              onConfirm={cancelClosing}
            />
          ) : undefined}
        />
      )}

      {submitted && (
        <Alert intent="positive" title="Change sent for review">
          A reviewer will check it before it goes live.
        </Alert>
      )}
      {error && office && (
        <Alert intent="negative">{error}</Alert>
      )}

      {/* The record: two columns when the record is wide (the full page),
          one in the drawer and on a phone. Wide, it is two rows of two:
          how to reach them beside what they told us, the insurance beside
          the notes, so no column is left holding one line. One column keeps
          the same order. It stays as it is while Suggest a change is open:
          the form is a copy, in its own drawer, never the record edited in
          place. */}
      <div className={`grid grid-cols-[minmax(0,1fr)] min-w-0 items-start gap-6 ${wide ? WIDE_COLUMNS : ''}`}>
          <Section title="How to reach them" className="" quiet={phoneLayout}>
            {/* The standard's reach box: one box with the 1.5 px form edge,
                the fax first as the hero, the phone under it, then the
                practice website -- or, in words, what is not on file. */}
            <div className="min-w-0 rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)]" data-reach-box>
              {faxTile}
              {phoneTile}
              {office.website && !isHttpUrl(office.website) && (
                /* Only an http(s) address links, as in the grid and the
                   compact view (isHttpUrl): anything else -- a website saved
                   without https:// -- is shown as text, not a link that
                   would open a broken page inside the app. */
                <p className={`${REACH_LINE} text-[length:var(--fs-15)]`} data-reach="website">
                  <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Practice website</span>
                  <span className="min-w-0 truncate font-medium text-[var(--ds-color-ink)] max-[47.5rem]:whitespace-normal max-[47.5rem]:[overflow-wrap:anywhere]" title={office.website}>
                    {office.website}
                  </span>
                </p>
              )}
              {office.website && isHttpUrl(office.website) && (
                /* A narrow box cuts the address with "…": the link still
                   opens the full address, and its title carries it.
                   A phone has no hover, so there the whole address takes its
                   own lines instead. */
                <div className={`${REACH_LINE} max-[47.5rem]:pb-0`} data-reach="website">
                  <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Practice website</span>
                  <a
                    href={office.website}
                    title={office.website}
                    aria-label={`Practice website ${websiteShown}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex min-w-0 max-w-full items-center gap-1.5 justify-self-start text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-accent)] max-[47.5rem]:min-h-[var(--ds-size-touch)] max-[47.5rem]:py-2.5"
                  >
                    <DirGlyph name="globe" />
                    <span className="min-w-0 truncate max-[47.5rem]:whitespace-normal max-[47.5rem]:[overflow-wrap:anywhere]">
                      {websiteShown}
                    </span>
                    <DirGlyph name="ext" />
                  </a>
                </div>
              )}
              {/* "We have no fax for them" and "there is no fax line" are
                  different claims; only one is true, so the gap is said. */}
              {missingContact.length > 0 && (
                <p className={`${REACH_LINE} hint`} data-reach="missing">
                  No {missingContact.join(missingContact.length === 3 ? ', ' : ' or ').replace(/, (\w+)$/, ' or $1')} on file.
                </p>
              )}
            </div>
            {/* The office's tags, in their kinds' shapes, as a row under the
                reach box (the standard's record). */}
            {subspecialtyList.length > 0 && (
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)]" id="office-section-subspecialty" data-record-tags>
                <SubspecialtyTags subspecialty={office.subspecialty ?? ''} />
              </div>
            )}
          </Section>

          <QuietTitle.Provider value={phoneLayout}>
          <Section title="What they told us">
            {/* The standard's facts box: label over answer, two to a line
                where they fit, every long answer across the box. The first
                two facts (New patients, Spanish spoken) share a line from
                30rem, with a rule between them. */}
            <dl className={`grid rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] ${phoneLayout
              ? 'grid-cols-2'
              : `grid-cols-[minmax(0,1fr)] min-[30rem]:grid-cols-2
              min-[30rem]:[&>div:nth-child(-n+2)]:col-span-1 min-[30rem]:[&>div:first-child]:border-r min-[30rem]:[&>div:nth-child(2)]:border-t-0`}`}>
              {phoneLayout
                ? <>{newPatientsRow}{agesRow}{spanishRow}{bookingRow}{addressRow}</>
                : <>{newPatientsRow}{spanishRow}{agesRow}{bookingRow}{addressRow}</>}
            </dl>
            {/* The office's place on the map, while the clinic's map is on (OfficePlace.tsx). */}
            {profile?.map_view === true && <OfficePlace officeId={office.id} officeName={office.provider_name} />}
          </Section>
          </QuietTitle.Provider>

        {restShown && (
        <>
          {/* Insurance as a ledger: plan, leader, answer on one ruled line,
              one column whatever the width; a long plan name wraps rather
              than being cut short. */}
          <PlansInSearch.Provider value={plansInSearch}>
          <Section title="Insurance" aside={insuranceAside}>
            <InsuranceLedger answered={office.insurance}>
                {/* The engine's insurance check (in the
                    foot) covers only the plans that carry a date; a plan
                    with none (known only as an insurer lists it) sits
                    apart, under plain words, with no credit line. */}
                <InsuranceList insurance={confirmedInsurance} />
                {unconfirmedPlans.length > 0 && (
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-1" data-insurance="unconfirmed">
                    <p className="lbl">Not yet confirmed</p>
                    <InsuranceList insurance={unconfirmedInsurance} />
                  </div>
                )}
            </InsuranceLedger>
          </Section>
          </PlansInSearch.Provider>

          {/* The record's one notes section: the office's own note, shared
              with everyone, and the reader's own notes beneath it. The
              reader's part is absent for Lite (the endpoints refuse them,
              `showPersonalNotes`). */}
          {(office.notes || showPersonalNotes) && (
            <Section title="Notes">
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {office.notes && (
                  <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1">
                    <p className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">About this office · shared with everyone</p>
                    {/* Free text: people write lists, so the newlines stay. */}
                    {/* pre-line, not pre-wrap: the note keeps its own line
                        breaks, and a space at a wrap is dropped rather than
                        hanging past the column (1.7 px at 390 with 125 %
                        text). */}
                    <p className="whitespace-pre-line break-words text-[length:var(--fs-15)] text-[var(--ds-color-ink)]">{office.notes}</p>
                  </div>
                )}
                {showPersonalNotes && (
                  <div
                    data-tour="my-notes"
                    className={`grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-2.5 ${office.notes ? 'border-t border-[var(--ds-color-line-2)] pt-4' : ''}`}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="text-[length:var(--fs-14)] font-bold text-[var(--ink)]">My notes</span>
                      <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">only you can see these</span>
                    </div>
                    <form
                      className="flex flex-wrap items-center gap-2"
                      onSubmit={(e) => { e.preventDefault(); void addNote() }}
                    >
                      <Input
                        value={noteText}
                        onChange={(e) => { setNoteText(e.target.value); setNoteRefusal(null) }}
                        placeholder="Add a note…"
                        aria-label="Add a personal note"
                        className="min-w-0 flex-1"
                      />
                      {/* A form, so Enter submits. */}
                      <Button type="submit" size="lg" loading={noteBusy} disabled={!noteText.trim()}>Add</Button>
                    </form>
                    <SensitiveWarning text={noteText} refusal={noteRefusal} />
                    <NoteList
                      notes={notes}
                      onSave={saveNote}
                      onDelete={deleteNote}
                      empty={<p className="hint">No notes on this office yet.</p>}
                    />
                  </div>
                )}
              </div>
            </Section>
          )}
        </>
        )}
      </div>

      {/* Collapsed, and near the foot: it is the record's past rather than
          its content, and someone opening an office is reading the phone
          number. */}
      {canSeeHistory && footShown && <OfficeHistorySection officeId={officeId} reloadKey={historyReload} />}

      {/* The foot (`.p-foot`): the record's acts, then what
          the directory knows about this record rather than about the office
          -- when it was checked and by whom (both checks, when both exist:
          the record's own and the engine's check of the insurance answers),
          what that means today, and when it was added and last changed. */}
      {footShown && (
      <footer className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-[var(--ds-color-line-2)] pt-4" data-record-foot>
        {/* The acts (`.p-acts`): one primary act, one
            secondary, Report a problem as the quiet word at the row's end,
            and a menu for the rest, which opens upwards from the foot. On
            a phone the two main acts take the first line (MAIN_ACTS), 48
            and 44 tall, and Report a problem and the menu the next. */}
        <div className="@container">
          <div className="flex flex-wrap items-center gap-2" data-tour="record-actions">
            {/* Mark verified while the record has never been checked; Re-verify
                once the last check is more than 90 days old (the reconfirm and
                unconfirmed tiers of stalenessOf). A
                record checked this morning offers neither: re-stamping it would
                claim a check that did not happen. Pressed, it says "Checked
                today" in its place (`.done-v`), so the row
                never jumps. */}
            {canMaintain && (showVerify || showEditAction || checkedToday === office.id) && (
              <div className={MAIN_ACTS}>
                {checkedToday === office.id ? (
                  <span className={`${MAIN_ACT} inline-flex min-h-10 items-center gap-1.5 px-3 font-semibold text-[var(--ds-color-ok)] @max-[30rem]:min-h-[var(--ds-size-phoneTap)]`} data-done-check>
                    <Icon name="check" size="sm" className="![stroke-width:2.4]" />
                    Checked today
                  </span>
                ) : showVerify && (
                  <Button variant="primary" size="md" icon="check" loading={verifying} onClick={() => void markVerified()} data-tour="mark-verified" className={`${MAIN_ACT} @max-[30rem]:min-h-[var(--ds-size-phoneTap)]`}>
                    {office.verified_at ? 'Re-verify' : 'Mark verified'}
                  </Button>
                )}
                {showEditAction && (
                  <Button
                    variant="secondary"
                    size="md"
                    icon="pencil"
                    /* A transition: the form is a 20 ms render in the press's
                       own frame as a plain update (dev build). Sliced, only its commit
                       lands in one frame. */
                   
                    onClick={() => startTransition(() => { setEditing(true); setSubmitted(false) })}
                    data-tour="suggest-change"
                    className={`${MAIN_ACT} ${PHONE_ACT}`}
                  >
                    Suggest a change
                  </Button>
                )}
              </div>
            )}
            {/* With the place cards' flag (`.report`): a problem is
                reported the same way from a card and from its record. The
                quiet button, at the row's end. */}
            {canReport && (
              <Button
                variant="quiet"
                size="md"
                className={`ml-auto ${PHONE_ACT}`}
                aria-label="Report a problem with this office"
                data-tour="report-office"
                onClick={() => askOrReport.open({
                  category: 'data_problem',
                  about: {
                    kind: 'office',
                    id: String(office.id),
                    label: office.location ? `${office.provider_name} (${office.location})` : office.provider_name,
                  },
                })}
              >
                <DirGlyph name="flag" className="size-4" />
                Report a problem
              </Button>
            )}
            {copyOnly ? (
              <Button variant="quiet" size="md" icon="copy" className={canReport ? PHONE_ACT : `ml-auto ${PHONE_ACT}`} onClick={() => void copySummary()}>
                Copy summary
              </Button>
            ) : (
            <Popover
              open={actionsOpen}
              onClose={() => setActionsOpen(false)}
              align={actsBeforeMenu ? 'end' : 'start'}
              side="top"
              ariaLabel="More actions"
              heading="This office"
              className="w-64"
              trigger={
                <Button
                  variant="quiet"
                  size="md"
                  iconOnly
                  icon="more-horizontal"
                  aria-label="More actions"
                  className={canReport ? '@max-[30rem]:size-[var(--ds-size-touch)]' : 'ml-auto @max-[30rem]:size-[var(--ds-size-touch)]'}
                  onClick={() => setActionsOpen((o) => !o)}
                  data-tour="more-actions"
                />
              }
            >
              {/* The same card as every other menu; the destructive entry
                  sits below a rule, in the declined ink. */}
              <MenuItem icon="copy" onClick={() => { setActionsOpen(false); void copySummary() }}>
                Copy summary
              </MenuItem>
              {onCopyToNewLocation && (
                <MenuItem icon="plus" onClick={() => { setActionsOpen(false); onCopyToNewLocation(office) }}>
                  Add another office like this
                </MenuItem>
              )}
              {/* The route existed from the start and nothing ever linked to it,
                  so an office couldn't be bookmarked or sent to a colleague.
                  Not offered on that page itself, where it would do nothing. */}
              {!fullPage && (
                <MenuItem icon="external-link" onClick={() => { setActionsOpen(false); navigate(`/offices/${officeId}`) }}>
                  Open full page
                </MenuItem>
              )}
              {onEditAllLocations && (
                <EditAllItem count={siblingCount} onPick={() => { setActionsOpen(false); onEditAllLocations(office) }} />
              )}
              {/* An office with a closing day already
                  approved offers no "Mark closed" (the API would refuse a
                  second); its record's closing notice is the action there. */}
              {canMaintain && (office.is_closed || !office.closing_on) && (
                <>
                  <MenuRule />
                  <MenuItem
                    icon={office.is_closed ? 'refresh' : 'x'}
                    destructive={!office.is_closed}
                   
                    onClick={() => { setActionsOpen(false); setClosing(true); setCloseReason(''); setCloseDate(''); setCloseDateProblem(null); setCloseDateReveal(false) }}
                  >
                    {office.is_closed ? 'Reopen' : 'Mark closed'}…
                  </MenuItem>
                </>
              )}
            </Popover>
            )}
            {/* The record's one "How do I…?": the last thing on the actions row, its list
                filtered to the reader's level. Low on the record, so its
                list opens upwards where the room below runs out; on a phone
                it keeps to under half the screen and scrolls. */}
            <HowDoI ids={RECORD_AIDS} align="end" className={PHONE_ACT} listClassName={RECORD_AIDS_LIST} />
          </div>
        </div>

        {/* Mark closed or Reopen opens here, under the menu that asked for
            it. */}
        {closing && (
          /* Closing is a proposal: a reviewer still decides it, so the submit
             stays the accent plate and the declined ink is kept for the
             heading. */
          <section className={`${CARD} grid grid-cols-[minmax(0,1fr)] gap-3 p-4`}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
              <ClosingHeading className={`text-[length:var(--fs-16)] font-bold tracking-normal ${office.is_closed ? 'text-[var(--ds-color-ink)]' : 'text-[var(--ds-color-no)]'}`}>
                {office.is_closed ? 'Reopen this office' : 'Mark this office closed'}
              </ClosingHeading>
              <p className="hint">A reviewer will check it before it goes live.</p>
            </div>
            <form
              className="grid grid-cols-[minmax(0,1fr)] gap-3"
              onSubmit={(e) => { e.preventDefault(); void submitClosure() }}
            >
              <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ink)]">Reason</span>
                <Input
                  autoFocus
                  value={closeReason}
                  onChange={(e) => { setCloseReason(e.target.value); setCloseRefusal(null) }}
                  placeholder={office.is_closed ? 'For example, reopened' : 'For example, retired'}
                />
                <SensitiveWarning text={closeReason} refusal={closeRefusal} />
              </label>
              {!office.is_closed && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                  <span id="close-date-label" className="text-[length:var(--fs-13)] font-semibold text-[var(--ink)]">
                    Closing day <span className="font-normal text-[var(--muted)]">(optional)</span>
                  </span>
                  {/* Day first: three lists, never the browser's own picker, which
                      reads in the browser's locale ("09/16/2026"). The chosen
                      day is said back below in the app's one form, outside the
                      group's name, and only as a day chosen: the closure itself
                      is still only a proposal for a reviewer. */}
                  {/* A day up to a year ahead (Eastern), the
                      API's own limit. A day still ahead keeps the office in
                      the results until then: the form's last line says so. */}
                  <DayFields
                    value={closeDate}
                    max={addDaysISO(easternTodayISO(), CLOSING_DAYS_AHEAD)}
                    afterMax={CLOSING_TOO_FAR}
                    labelledBy="close-date-label"
                    describedBy={[closeDate ? 'close-date-echo' : '', closeDate > easternTodayISO() ? 'close-date-ahead' : ''].filter(Boolean).join(' ') || undefined}
                    echo={closeDate ? <span id="close-date-echo" className="hint" data-testid="close-date-echo">Day chosen: {formatDay(closeDate)}</span> : undefined}
                    reveal={closeDateReveal}
                    onChange={(v, problem) => { setCloseDate(v); setCloseDateProblem(problem); if (!problem) setCloseDateReveal(false) }}
                  />
                </div>
              )}
              {/* The form's action row, apart from the last field by the
                  standard's gap (24). */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="submit" variant="primary" loading={closeBusy} disabled={!closeReason.trim()}>
                  Submit for review
                </Button>
                <Button type="button" variant="quiet" onClick={() => { setClosing(false); setCloseDate(''); setCloseDateProblem(null); setCloseDateReveal(false) }}>Cancel</Button>
                {!closeReason.trim() && <span className="hint max-sm:basis-full">A reason is required.</span>}
              </div>
              {/* One sentence: a day still ahead (Eastern) says the office stays
                  in the results until then, in place of the usual line. */}
              {!office.is_closed && (closeDate > easternTodayISO()
                ? <p id="close-date-ahead" className="hint" data-testid="close-date-ahead">{CLOSING_AHEAD_LINE}</p>
                : <p className="hint" data-testid="close-date-leaves">It leaves the search results and stays in the history.</p>)}
            </form>
          </section>
        )}

        {/* The check lines (`.p-dates`): every line the same
            -- the 13 size in the muted ink, the date in bold ink, the seal 6
            from its words, 4 between lines -- so they read as one set. The
            verifier is stamped with their mark in both lines. */}
        <div
          className="grid grid-cols-[minmax(0,1fr)] gap-1 text-[length:var(--fs-13)] text-[var(--ds-color-muted)] [&_.hint]:text-[length:var(--fs-13)] [&_.vstamp]:gap-1.5! [&_.vstamp--line]:text-[length:var(--fs-13)]!"
          data-tour="record-freshness"
        >
          <p className="m-0" data-check="record">
            <VerificationStamp
              variant="long"
              verifiedAt={office.verified_at}
              verifiedBy={office.verified_by}
            />
          </p>
          {insuranceCheck && (
            /* The engine's own line for the plans (seed-007): the rosette when
               the data hygiene engine checked them, the date day first. */
            <p className="hint vstamp vstamp--line" data-check="insurance">
              {isSystemName(insuranceCheck.method) && <Seal kind="engine" />}
              <span className="vstamp__words"><b>Insurance verified {formatVerifiedDate(insuranceCheck.verified_at)}</b> by the {insuranceCheck.method}</span>
            </p>
          )}
          {/* The sentence under the stamp says what the stamp does not: that
              nobody has checked yet, or that a check is old. A fresh check
              ("Checked by Lena Hartlowe today.", the moment after Mark
              verified) would say the stamp's check a second time, so the foot
              says it once. */}
          {!(office.verified_at && stalenessOf(office.verified_at, office.verified_by).intent === 'accepted') && (
            <p className="hint">
              <StalenessDetail verifiedAt={office.verified_at} verifiedBy={office.verified_by} engineNamedAbove />
            </p>
          )}
          {/* Only what the record knows about itself. "Last changed" rather
              than "verified", because a typo fix moves it. */}
          {(office.created_at || office.updated_at) && (
            <p data-record-dates>
              {[
                // Day first, as the insurance line and the stamp above print it.
                office.created_at ? `Added ${dayMonthYear(office.created_at)}` : '',
                office.updated_at ? `Last changed ${dayMonthYear(office.updated_at)}` : '',
              ].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </footer>
      )}

      {/* The phone's Copy fax and Call, pinned above the phone bar. */}
      {phoneLayout && (
        <RecordPhoneBar
          fax={office.fax}
          phone={office.phone}
          closed={office.is_closed}
          faxCopied={copiedN('Fax') > 0}
          onCopy={copyValue}
          fullPage={fullPage}
          clearHome={!fullPage}
        />
      )}

      {/* Suggest a change: a copy of the record in its own drawer (the
          standard's `.sug` panel), never the record edited in place. The
          name heads it; the boxes start as the record is; a box that differs
          says Changed and what was there; the drawer's foot holds the count's
          button. Cancel, Escape or the wash behind it drop the copy. */}
      {/* Built only while open: the form is most of a record's markup, and
          the record redraws as its stages land. */}
      {editing && (
      <Drawer
        open
        onClose={closeForm}
        title={office.provider_name}
        /* The standard's `.sug` head: "Suggest a change" its first line
           (14 at 600, the accent), above the name -- the first child of the
           name's own wrapping row, the whole line wide -- and under the name
           what it is, where, and how many offices the change reaches. */
        badge={(
          <span className="order-first basis-full text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)]" data-suggest-head>Suggest a change</span>
        )}
        subtitle={suggestMetaLine(office)}
        width="min(var(--ds-size-panelWide), 94vw)"
        footer={reviewing ? (
          <>
            <Button variant="quiet" onClick={() => setReviewing(false)}>Back to editing</Button>
            <Button variant="primary" loading={submitting} onClick={() => void submitChangeRequest()}>
              Submit for review
            </Button>
          </>
        ) : (
          <>
            {/* The standard's foot: the count on the left ("1 change", the
                15 size in the muted ink, the number bold in ink), then
                Cancel and Review changes. Submitting an unchanged form used
                to close edit mode silently, which reads exactly like a
                successful submission, so until something changes the left
                says so. */}
            <div className="mr-auto">
              {pendingChanges.length === 0 ? (
                <span className="hint">Nothing changed yet.</span>
              ) : (
                <span className="text-[length:var(--fs-15)] text-[var(--ds-color-muted)]" data-change-count>
                  <b className="font-bold tabular-nums text-[var(--ds-color-ink)]">{pendingChanges.length}</b> change{pendingChanges.length === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <Button variant="quiet" onClick={closeForm}>Cancel</Button>
            <Button
              variant="primary"
              onClick={reviewChanges}
              disabled={pendingChanges.length === 0}
              data-tour="review-changes"
            >
              Review changes
              <Icon name="arrow-down" size="sm" className="-rotate-90" />
            </Button>
          </>
        )}
      >
      <SectionLevel.Provider value="h3">
      <WasContext.Provider value={wasWords}>
      <FaxLineSuggests office={office} changes={pendingChanges.length} />
      {submitError && <div className="mb-4"><Alert intent="negative">{submitError}</Alert></div>}
      {reviewing ? (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-label="Check your changes">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
              <h3 className="text-[length:var(--fs-17)] font-bold text-[var(--ds-color-ink)]">Check your changes</h3>
              <p className="hint">A reviewer will check it before it goes live.</p>
            </div>
            {/* Show what actually changes before it is proposed, not a list of
                field names after the fact. */}
            <ul className={`${CARD} grid grid-cols-[minmax(0,1fr)]`}>
              {pendingChanges.map((c) => (
                <li key={c.key} className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t border-[var(--ds-color-line-2)] px-3 py-3 first:border-t-0">
                  <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">{formLabel(c.key)}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--fs-15)]">
                    <span className="struck min-w-0 [overflow-wrap:anywhere]">
                      {c.key === 'address_line' && !c.from
                        ? 'What’s on file now'
                        : (c.from ? (PHONE_FIELDS.has(c.key) ? phoneText(c.from) : URL_KEYS.has(c.key) ? breakUrl(changeWord(c.key, c.from)) : changeWord(c.key, c.from)) : '—')}
                    </span>
                    <Icon name="arrow-down" size="sm" className="-rotate-90 text-[var(--ds-color-muted)]" />
                    <span className={`min-w-0 [overflow-wrap:anywhere] font-semibold text-[var(--ds-color-ink)] ${isLeadKey(c.key) ? 'cl-gv' : ''}`}>{c.to ? (URL_KEYS.has(c.key) ? breakUrl(changeWord(c.key, c.to)) : changeWord(c.key, c.to)) : '—'}</span>
                  </span>
                </li>
              ))}
            </ul>
            {pendingChanges.some((c) => isLeadKey(c.key)) && (
              <p className="hint cl-group-note">The group details are not shown on the office.</p>
            )}
          </section>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6" data-callout="edit-form" data-tour="suggest-form">
            {/* "Suggest a change" heads the drawer (its first line); the
                body opens on what to do. */}
            <p className="text-[length:var(--fs-15)] text-[var(--ds-color-muted)]">
              Change only what is different. Everything else stays as it is. A reviewer will check it before it goes live.
            </p>

            {/* What the office does. A value new to the list gets the
                reviewer's typo check and remap before approval
                (NewValueReview), same as any other. */}
            {/* The name box: only the clinic's own office that is not matched to the master. */}
            {office.name_editable && (
              <Section title="What it is called">
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                  <FormField field={NAME_FIELD} hint="Shown in your directory only.">
                    {(a) => (
                      <Input
                        id="office-name"
                        value={form[NAME_FIELD] ?? ''}
                        autoComplete="off"
                        onChange={(e) => setForm((s) => ({ ...s, [NAME_FIELD]: e.target.value }))}
                        {...a}
                      />
                    )}
                  </FormField>
                </div>
              </Section>
            )}

            <Section title="What they do">
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                <FormField
                  field="specialty"
                  wrap="div"
                  label={release1 ? 'Specialties' : undefined}
                  hint={release1 ? 'The main one first. Add another if the office does more than one.' : 'Choose from the list.'}
                  changeKey={release1 ? 'specialties' : 'specialty'}
                >
                  {release1 ? (
                    <SpecialtyPicker
                      mode="specialties"
                      value={specNames}
                      onChange={setSpecNames}
                      options={specialties.map(withReferralHint)}
                      notes={form.notes ?? ''}
                      onNotesChange={(v) => setForm((s) => ({ ...s, notes: v }))}
                      onGoToNotes={focusOfficeNotes}
                      onNotesAdded={(w) => setNotesAdded({ words: w })}
                      ariaLabelledBy="ed-specialty"
                      placeholder="Search the list…"
                      standardList
                    />
                  ) : (
                    <>
                    <SearchSelect
                      placeholder="Search the list…"
                      options={specialties.map(withReferralHint)}
                      value={form.specialty ? [form.specialty] : []}
                      onChange={(v) => setForm((s) => ({ ...s, specialty: v[0] ?? '' }))}
                      multiple={false}
                      ariaLabelledBy="ed-specialty"
                      allowCreate
                      canCreate={NO_NEW_NAMES}
                      emptyAction={specAsk.emptyAction}
                    />
                      {specAsk.line}
                    </>
                  )}
                </FormField>
                <FormField field="subspecialty" wrap="div" hint="Add or remove as many as they have.">
                  {release1 ? (
                    <SpecialtyPicker
                      mode="tags"
                      value={subsOf(form.subspecialty ?? '')}
                      onChange={(v) => setForm((s) => ({ ...s, subspecialty: v.join(', ') }))}
                      options={subspecialties.map(withReferralHint)}
                      notes={form.notes ?? ''}
                      onNotesChange={(v) => setForm((s) => ({ ...s, notes: v }))}
                      onGoToNotes={focusOfficeNotes}
                      onNotesAdded={(w) => setNotesAdded({ words: w })}
                      ariaLabelledBy="ed-subspecialty"
                      placeholder="Search the list…"
                      standardList
                    />
                  ) : (
                    <>
                    <SearchSelect
                      placeholder="Search the list…"
                      options={subspecialties.map(withReferralHint)}
                      value={subsOf(form.subspecialty ?? '')}
                      onChange={(v) => setForm((s) => ({ ...s, subspecialty: v.join(', ') }))}
                      ariaLabelledBy="ed-subspecialty"
                      allowCreate
                      canCreate={NO_NEW_NAMES}
                      emptyAction={subAsk.emptyAction}
                    />
                      {subAsk.line}
                    </>
                  )}
                </FormField>
              </div>
            </Section>

            <Section title="Where they are">
              <div className={`grid grid-cols-[minmax(0,1fr)] gap-3 ${WIDE_FIELDS}`}>
                <FormField field="address_line" className={WIDE_FIELD_SPAN} hint="Leave it blank to keep the address on file.">
                  <Input
                    value={form.address_line ?? ''}
                    placeholder={phoneLayout ? '100 Example Street, Suite 240' : 'For example, 100 Example Street, Suite 240'}
                    onChange={(e) => setForm((s) => ({ ...s, address_line: e.target.value }))}
                  />
                </FormField>
                {/* The town from the list; its county comes with it (no Region box). */}
                <FormField field="location" wrap="div" hint={<TownAskLine />} error={townError || undefined}>
                  <TownField
                    bare
                    labelledBy="ed-location"
                    options={placeRows}
                    value={townPick}
                    currentText={office.location}
                    error={townError || undefined}
                    onChange={(pick) => {
                      setTownPick(pick)
                      setTownError('')
                      setForm((s) => ({ ...s, location: pick ? pick.location : office.location }))
                    }}
                  />
                </FormField>
              </div>
            </Section>

            <Section title="How to reach them">
              <div className={`grid grid-cols-[minmax(0,1fr)] gap-3 ${WIDE_FIELDS}`}>
                {(['phone', 'fax', 'website', 'booking_delay'] as const).map((f) => (
                  <FormField key={f} field={f} error={f === 'website' && websiteRefused ? BAD_WEB_ADDRESS : undefined}>
                    {(a) => (
                      <Input
                        id={f === 'website' ? 'office-website' : undefined}
                        value={form[f] ?? ''}
                        inputMode={f === 'phone' || f === 'fax' ? 'tel' : f === 'website' ? 'url' : undefined}
                        className={f === 'phone' || f === 'fax' ? 'tabular-nums' : undefined}
                        placeholder={f === 'booking_delay' ? 'For example, 1–2 weeks' : undefined}
                        onChange={(e) => {
                          setForm((s) => ({ ...s, [f]: e.target.value }))
                          if (f === 'website') setWebsiteRefusedByServer(false)
                        }}
                        {...a}
                      />
                    )}
                  </FormField>
                ))}
              </div>
            </Section>

            {/* Clinic leads: where the office belongs. All three optional; typed
                text only says where to look and is never shown on the office. */}
            {leadsOn && (
              <Section title="Part of a group" aside="Optional">
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                  <p className="hint cl-group-lead">If this office belongs to a practice or health system, tell us which.</p>
                  <FormField field="group_name" hint="The practice or health system, as the office names it." error={groupNameRefused ? BAD_GROUP_NAME : undefined}>
                    {(a) => (
                      <Input
                        id="office-group-name"
                        value={groupName}
                        maxLength={120}
                        onChange={(e) => setGroupName(e.target.value)}
                        onBlur={() => { if (groupName.trim() !== '') setNameRevealed(true) }}
                        {...a}
                      />
                    )}
                  </FormField>
                  <FormField
                    field="group_website"
                    hint="The group’s own website, ideally the page that lists its offices."
                    error={groupSiteRefused ? BAD_GROUP_SITE : undefined}
                  >
                    {(a) => (
                      <Input
                        id="office-group-website"
                        value={groupSite}
                        maxLength={300}
                        inputMode="url"
                        onChange={(e) => { setGroupSite(e.target.value); setSiteRefusedByServer(false) }}
                        {...a}
                      />
                    )}
                  </FormField>
                  <FormField field="same_group_office_id" wrap="div" hint="One of your offices that belongs to the same group.">
                    {(a) => (
                      <SameGroupPicker
                        officeId={officeId}
                        value={samePick}
                        onChange={setSamePick}
                        labelledBy="ed-same_group_office_id"
                        describedBy={a['aria-describedby']}
                      />
                    )}
                  </FormField>
                </div>
              </Section>
            )}

            <Section title="What they told us">
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {/* One answer to a line: three words side by side need the
                    drawer's whole width, never a half that wraps them. */}
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                  {(['new_patients', 'spanish'] as const).map((f) => (
                    <FormField key={f} field={f} wrap="div">
                      <SegmentedControl
                        ariaLabel={formLabel(f)}
                        options={answerOptions(f)}
                        value={form[f] || 'unknown'}
                        onChange={(v) => setForm((s) => ({ ...s, [f]: v }))}
                      />
                    </FormField>
                  ))}
                </div>
                {/* Ages seen: the one editor, in place of the
                    Pediatric select. */}
                <FormField field="age_ranges" wrap="div">
                  <AgeRangeEditor
                    ranges={editorRows}
                    onChange={(next) => { setAgeRows(next); setAgesCleared(false) }}
                    onClearAll={() => { setAgeRows([]); setAgesCleared(true) }}
                    specialties={specNames}
                    programOptions={programOptions}
                    readThroughPediMark={readThroughPediMark}
                    disabled={officeAges.unmatched}
                  />
                  {officeAges.unmatched && (
                    <p className="hint">
                      One program here can&apos;t be matched to its label, so the ages can&apos;t be changed in this form.
                    </p>
                  )}
                </FormField>
              </div>
            </Section>

            <Section title="Insurance" aside="One answer for each plan">
              <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)]">
                {Object.keys(insuranceForm).length === 0 && (
                  <p className="hint px-3 py-3">No plans on this office yet. Add one below.</p>
                )}
                {/* Every plan in the flow of the form, never a box that scrolls
                    inside the record: one scroller per screen.
                    A plan whose answer differs from the record's says Changed
                    and what it was, on the soft green ground. */}
                {Object.entries(insuranceForm).map(([plan, status]) => {
                  const was = wasWords(plan)
                  return (
                  <div
                    key={plan}
                    data-changed={was !== undefined || undefined}
                    className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--ds-color-line-2)] px-3 py-2.5 first:border-t-0 max-[30rem]:flex-col max-[30rem]:items-stretch ${was !== undefined ? 'bg-[var(--ds-color-accent-soft)]' : ''}`}
                  >
                    {/* The name takes what the answer leaves and wraps at its
                        spaces there; it is never narrower than its longest
                        word (so "Bramblecote" is never split mid-word
                        at 1280). Only when that word and the answer do not
                        fit side by side does the answer move under the name.
                        On a phone the answer is always under the name, so
                        every plan reads the same way down the list. */}
                    <span className="grid min-w-min flex-[1_1_0%] grid-cols-[minmax(0,1fr)] gap-0.5 max-[30rem]:flex-none">
                      <span className="break-words text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">
                        {plan}
                        {addedPlans.has(plan) && <span className={`ml-1.5 ${CHANGED_MARK} text-[var(--ds-color-accent-strong)]`}>Added</span>}
                        {was !== undefined && !addedPlans.has(plan) && <span className={`ml-1.5 ${CHANGED_MARK} text-[var(--ds-color-accent-strong)]`}>Changed</span>}
                      </span>
                      {was !== undefined && !addedPlans.has(plan) && <span className="text-[length:var(--fs-13)] text-[var(--ds-color-ink)]">{was}</span>}
                    </span>
                    <span className="ml-auto flex min-w-0 items-center justify-end gap-1.5 max-[30rem]:ml-0 max-[30rem]:w-full max-[30rem]:justify-start">
                      {/* The three answers share the row in even columns. A
                          label wider than its column ("Doesn't accept" at 360
                          px and 125 % text) wraps at its space onto a centered
                          second line inside its own segment, never over its
                          neighbor. */}
                      <SegmentedControl
                        size="sm"
                        className="grid min-w-0 grid-cols-3 max-[30rem]:w-full [&>button]:min-w-0 [&>button]:whitespace-normal [&>button]:py-1 [&>button]:text-center [&>button]:leading-[1.2] [&>button]:break-words"
                        ariaLabel={`${plan} answer`}
                        options={answerOptions('insurance')}
                        value={status}
                        onChange={(v) => setInsuranceForm((s) => ({ ...s, [plan]: v as InsuranceStatus }))}
                      />
                      {addedPlans.has(plan) && (
                        <button
                          type="button"
                          onClick={() => removeAddedPlan(plan)}
                          className="iconbtn sm"
                          aria-label={`Remove ${plan}`}
                        >
                          <Icon name="x" size="sm" />
                        </button>
                      )}
                    </span>
                  </div>
                  )
                })}
                {allPlans.some((p) => !(p in insuranceForm)) && (
                  <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 border-t border-[var(--ds-color-line-2)] px-3 py-3">
                    <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ink)]">Add a plan</span>
                    <Select value={planToAdd} onChange={(e) => addPlan(e.target.value)}>
                      <option value="">Choose a plan…</option>
                      {allPlans.filter((p) => !(p in insuranceForm)).map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </Select>
                  </label>
                )}
              </div>
            </Section>

            {/* The office's own note: about the office, shared with everyone.
                This is where patient detail leaks in, so it is checked as it
                is typed. */}
            <Section title="About this office" aside="Shared with everyone">
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <div className={`field-cell ${wasWords('notes') !== undefined ? 'edited' : ''}`}>
                  <label className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
                    <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ink)]" id="ed-notes">Notes</span>
                    <Textarea
                      id="office-notes"
                      value={form.notes ?? ''}
                      onChange={(e) => { setForm((s) => ({ ...s, notes: e.target.value })); setNotesRefusal(null) }}
                      rows={3}
                    />
                  </label>
                  {wasWords('notes') !== undefined && (
                    <span className="flex flex-wrap gap-x-1.5">
                      <span className={`chg ml-0 ${CHANGED_MARK}`}>Changed</span>
                      <span className="was line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]" title={office.notes || undefined}>{wasWords('notes')}</span>
                    </span>
                  )}
                </div>
                <SensitiveWarning text={form.notes ?? ''} refusal={notesRefusal} />
              </div>
            </Section>
          </div>
        )}
      </WasContext.Provider>
      </SectionLevel.Provider>
      </Drawer>
      )}
    </div>
    </SectionLevel.Provider>
  )
})
