import { useContext, useSyncExternalStore, type JSX, type ReactNode } from 'react'
import DirGlyph from '../../directory/DirGlyph'
import type { AgesChip, CompactOffice } from '../../../lib/compactResults'
import { formatDay } from '../../../lib/dates'
import { TAG_TYPE_LABEL } from '../../../lib/directory'
import { namesLine } from '../../../lib/specialtyNames'
import type { InsuranceStatus, SpecialtyName } from '../../../lib/types'
import { Seal } from '../../../ui/VerificationStamp'
import { reducedMotion } from '../../../ui/motion'
import { checkReplaces, recordCheckOf, subscribeRecordChecks } from '../../../lib/recordChecks'
import { TreeContext } from '../../directory/treeContext'
import type { OfficeFaceProps } from './OfficeCard'
import { useFromListPlans } from '../../../lib/fromListPlans'
import { checkedWords, insuranceFact, planAnswers, sealKindOf, specialtyTitle } from './rowFacts'
import { KIND_CLASS, kindOf, useTagKinds } from './tagKinds'
import { useStamp } from './useStamp'
import { specialistNotes, useSpecialistNoteLookup } from '../specialistReferred'

/** A face's own control (Details, Copy): a plain button. */
export function FaceControl(props: {
  className: string
  onActivate: () => void
  expanded?: boolean
  controls?: string
  label?: string
  title?: string
  children: ReactNode
}): JSX.Element {
  const { className, onActivate, expanded, controls, label, title, children } = props
  return (
    <button
      type="button"
      className={className}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={label}
      title={title}
      onClick={onActivate}
    >
      {children}
    </button>
  )
}

/**
 * A List row's stamp lands on the dotted leader before the number. Where
 * the leader is shorter than the stamp (the name and the town fill the
 * cell; its minimum is 18), or another column stands just before the fax
 * (the Tags column at 1920), that place would cover words -- the town's
 * last letters and its "…", a tag. The stamp
 * then lifts above the number's end instead (compact.css
 * `.cr-stamp[data-lift]`). Read once, as the stamp lands, from its laid-out
 * box (its press transform aside), against every line of words in the row
 * outside its own cell.
 */
function liftStampOffText(stamp: HTMLSpanElement | null): void {
  if (!stamp) return
  const row = stamp.closest('.cr-oline')
  const cell = stamp.offsetParent
  if (!row || !cell) return
  const c = cell.getBoundingClientRect()
  const left = c.left + stamp.offsetLeft
  const top = c.top + stamp.offsetTop
  const right = left + stamp.offsetWidth
  const bottom = top + stamp.offsetHeight
  const hits = (r: DOMRect) => r.width > 0 && r.height > 0 && r.left < right && r.right > left && r.top < bottom && r.bottom > top
  const range = document.createRange()
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (!node.textContent?.trim() || !parent || cell.contains(parent) || parent.closest('.sr-only')) continue
    range.selectNodeContents(node)
    for (const line of range.getClientRects()) {
      if (hits(line)) {
        stamp.setAttribute('data-lift', '')
        return
      }
    }
  }
  // The tag shapes before the leader are words too, drawn as shapes.
  for (const el of row.querySelectorAll<HTMLElement>('.cr-tg-mini')) {
    if (hits(el.getBoundingClientRect())) {
      stamp.setAttribute('data-lift', '')
      return
    }
  }
}

export function NumberCell(props: {
  kind: 'Phone' | 'Fax'
  value: string
  href?: string
  onCopy: OfficeFaceProps['onCopy']
  className?: string
  /**
   * Design standard "Row" (the fax copies on one press):
   * the number itself is the copy control, with no separate copy button
   * beside it. A List row's fax, a card's fax.
   */
  pressCopies?: boolean
  /** The key word the number carries ("Fax", "Phone"; a row's own short "Ph"). */
  keyWord?: string
  /** A card's dotted leader from the key to the number (the standard's `.oc-n`). */
  leader?: boolean
  /**
   * The phone design's `.tap`: the key the card's
   * phone target says instead ("Fax · tap to copy", "Call"), with its mark.
   * compact.css shows it, and hides the key and the leader, only where the
   * results are a phone's (container `cr-res`, 599 and under); there the
   * whole box is the number's control. A card's phone link is then named
   * "Call 262-555-0120".
   */
  tapKey?: ReactNode
}): JSX.Element {
  const { kind, value, href, onCopy, className, pressCopies = false, leader = false, tapKey } = props
  const key = props.keyWord ?? (kind === 'Phone' ? 'Ph' : 'Fax')
  const lower = kind === 'Phone' ? 'phone' : 'fax'
  const [stamp, pressStamp] = useStamp()
  const copy = () => {
    // The stamp presses only on a copy that landed; the list's handler
    // answers false when it did not (its toast says why).
    void Promise.resolve(onCopy(kind, value)).then((ok) => { if (ok !== false) pressStamp() })
  }
  const lead = leader ? <span className="cr-lead cr-k-lead" aria-hidden="true" /> : null
  // No number, no target: the box keeps its plain key ("Fax", "Phone") over "Not recorded".
  const tap = tapKey && value ? <span className="cr-kt" aria-hidden="true">{tapKey}</span> : null
  const stampMark = stamp > 0
    ? <span key={stamp} ref={liftStampOffText} className={reducedMotion() ? 'cr-stamp cr-still' : 'cr-stamp'} aria-hidden="true">Copied</span>
    : null
  if (pressCopies && value) {
    return (
      <div className={className ? `cr-num-cell cr-press ${className}` : 'cr-num-cell cr-press'}>
        <span className="cr-k" aria-hidden="true">{key}</span>
        {tap}
        {lead}
        <FaceControl
          className="cr-v cr-v-copy focus-inset"
          title={`Copy ${lower}`}
          label={`Copy ${lower} ${value}`}
          onActivate={copy}
        >
          {value}
        </FaceControl>
        {stampMark}
      </div>
    )
  }
  return (
    <div className={className ? `cr-num-cell ${className}` : 'cr-num-cell'}>
      <span className="cr-k" aria-hidden="true">{key}</span>
      {tap}
      <span className="sr-only">{kind}</span>
      {lead}
      {value ? (
        kind === 'Phone' && href ? (
          <a className="cr-v focus-inset" href={href} aria-label={tapKey ? `Call ${value}` : undefined}>{value}</a>
        ) : (
          <span className="cr-v">{value}</span>
        )
      ) : (
        <span className="cr-v cr-v-none">Not recorded</span>
      )}
      {value ? (
        <FaceControl
          className="cr-cp focus-inset"
          title={`Copy ${lower}`}
          label={`Copy ${lower} ${value}`}
          onActivate={copy}
        >
          <DirGlyph name="copy" />
        </FaceControl>
      ) : null}
      {stampMark}
    </div>
  )
}

/**
 * An office's ages as a badge (4 corners, the standard's `.age`): the clean
 * short form ("18+", "6 mo–17", "No children"),
 * whole, with the full sentence as its title and for a screen reader. In a
 * List cell an office with no ages on file says "Not recorded" in the muted
 * ink, as the design's cell does; a card keeps its "Ages?" badge, the
 * nudge to call and check.
 */
export function AgesChipView(props: { chip: AgesChip; layout: 'cards' | 'list' }): JSX.Element {
  const { chip, layout } = props
  if (layout === 'list' && chip.warn && !chip.long) {
    return (
      <span className="cr-none cr-nr cr-age-none" title={chip.title}>
        <span className="cr-nr-d" aria-hidden="true">Not recorded</span>
        <span className="cr-nr-n" aria-hidden="true">Ages not recorded</span>
        <span className="sr-only">{chip.sr}</span>
      </span>
    )
  }
  const text = chip.short ?? chip.text
  const warn = chip.warn || chip.shortWarn === true
  return (
    <span className={warn ? 'cr-age cr-warn' : 'cr-age'} title={chip.title}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{chip.sr}</span>
    </span>
  )
}

/**
 * Whether a row's facts are simply not on file: the
 * office's facts join has answered and holds no row for it. While the join is
 * still out the cell waits empty (its answers land in place); once it is in,
 * a missing value says "Not recorded", never an empty cell.
 */
function useFactsMissing(office: CompactOffice): boolean {
  const pending = useContext(TreeContext).factsPending === true
  return office.facts === null && !pending
}

/** "Not recorded", muted: a value the office has no answer on file for. A
 *  column says it alone; the one muted line of a 1024 or phone row names
 *  the fact too ("Insurance not recorded"), where no column heading does. */
function NotRecorded({ what }: { what: string }): JSX.Element {
  return (
    <span className="cr-none cr-nr" title={`${what}: not recorded`}>
      <span className="sr-only">{what}: not recorded</span>
      <span className="cr-nr-d" aria-hidden="true">Not recorded</span>
      <span className="cr-nr-n" aria-hidden="true">{what} not recorded</span>
    </span>
  )
}

/** A List row's Ages cell: the badge, "Not recorded", or nothing while its
 *  answers are on the way (or where its age section's heading says it). */
export function AgesCell({ office }: { office: CompactOffice }): JSX.Element {
  const missing = useFactsMissing(office)
  return (
    <span className="cr-c-age min-w-0 max-w-full">
      {office.ages ? (
        <>
          <span className="sr-only">Ages: </span>
          <AgesChipView chip={office.ages} layout="list" />
        </>
      ) : missing ? <NotRecorded what="Ages" /> : null}
    </span>
  )
}

/**
 * List's column header row (aria-hidden), the Referral desk's columns in
 * their order: the office, then Tags (1920), the bold fax,
 * the phone, new patients, ages, Insurance (1366 and up), Spanish (1536 and
 * up) and Last checked. compact.css shows each heading where its column
 * shows. No People column (an office's people are in its open details);
 * `people` is kept for callers.
 */
export function ColumnHeader(_props: { people: boolean }): JSX.Element {
  return (
    <div className="cr-colh" aria-hidden="true">
      <span className="cr-h-seal"></span>
      <span className="cr-h-nm">Office</span>
      <span className="cr-h-tg">Tags</span>
      <span className="cr-h-fx">Fax</span>
      <span className="cr-h-ph">Phone</span>
      <span className="cr-h-np">New patients</span>
      <span className="cr-h-ag">Ages</span>
      <span className="cr-h-in">Insurance</span>
      <span className="cr-h-es">Spanish</span>
      <span className="cr-h-ck">Last checked</span>
      <span className="cr-h-tw"></span>
    </div>
  )
}

/* ---- The Referral desk row's facts ------------------------------------- */

/** The row's first mark: the seal the most recent check earned (rosette or
 *  team tick), or the empty outline. Its words are its title. */
/**
 * The row's check, with a Mark verified made since the search answered
 * (lib/recordChecks: the record notes it) taken in, so the row's seal and
 * Last checked say the new check at once instead of the copy Search read.
 */
function useRowCheck(office: CompactOffice): { verifiedAt: string | null; verifiedBy: string | null } {
  const check = useSyncExternalStore(subscribeRecordChecks, () => recordCheckOf(office.id))
  return checkReplaces(check, office.verifiedAt)
    ? { verifiedAt: check.verified_at, verifiedBy: check.verified_by }
    : { verifiedAt: office.verifiedAt, verifiedBy: office.verifiedBy }
}

export function SealCell({ office }: { office: CompactOffice }): JSX.Element {
  const { verifiedAt, verifiedBy } = useRowCheck(office)
  const kind = sealKindOf(verifiedAt, verifiedBy)
  return (
    <span className="cr-c-seal">
      {kind ? <Seal kind={kind} label={checkedWords(verifiedAt, verifiedBy)} /> : null}
    </span>
  )
}

/** Last checked, day first ("2 Oct 2026"); the seal at the row's start says who. */
export function CheckedCell({ office, full = false }: { office: CompactOffice; full?: boolean }): JSX.Element {
  const { verifiedAt, verifiedBy } = useRowCheck(office)
  const day = formatDay(verifiedAt, { empty: '' })
  const words = checkedWords(verifiedAt, verifiedBy)
  return (
    <span className="cr-c-ck" title={words}>
      <span className="sr-only">Last checked: </span>
      {/* A row's column says "Last checked: Not yet" -- its empty outline
          seal and this cell's title say "Not yet verified" in full; a card's
          foot (`full`) says it whole. */}
      {day ? <span className="cr-ckd">{day}</span> : <span className="cr-ckd cr-none">{full ? 'Not yet verified' : 'Not yet'}</span>}
    </span>
  )
}

/* The fact marks, drawn for 14 px (the design's `M`): a ticked slip box
   for Taking, a "?" box for Not sure, a crossed box for Not taking or
   Closed; a card for insurance (outline only for Not sure); a speech mark
   for Spanish. Each always sits beside its word. */
function Mark({ kind }: { kind: 'taking' | 'unsure' | 'not' | 'card' | 'cardq' | 'talk' }): JSX.Element {
  return (
    <svg className="cr-fm" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
      {kind === 'taking' && (
        <>
          <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="currentColor" opacity=".16" />
          <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="m4.2 7.2 2 2 3.8-4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'unsure' && (
        <>
          <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M5.4 5.6a1.7 1.7 0 0 1 3.2.6c0 1.1-1.6 1.3-1.6 2.3M7 10.4h.01" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      {kind === 'not' && (
        <>
          <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="m4.8 4.8 4.4 4.4M9.2 4.8 4.8 9.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {(kind === 'card' || kind === 'cardq') && (
        <>
          {kind === 'card' && <rect x="1" y="3" width="12" height="8.5" rx="1.6" fill="currentColor" opacity=".16" />}
          <rect x="1" y="3" width="12" height="8.5" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M1 5.8h12" stroke="currentColor" strokeWidth="1.3" />
          {kind === 'card' && <path d="M3.3 9h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />}
        </>
      )}
      {kind === 'talk' && (
        <>
          <path d="M2 2.5h10a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1H6.4L3.6 12.2V9.9H2a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z" fill="currentColor" opacity=".16" />
          <path d="M2 2.5h10a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1H6.4L3.6 12.2V9.9H2a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M4 5.4h6M4 7.4h3.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

/** New patients as a mark and its word ("Taking", "Not sure", "Not taking", "Closed"). */
export function NpFact({ np }: { np: CompactOffice['np'] }): JSX.Element {
  const mark = np.tone === 'ok' ? 'taking' : np.tone === 'unk' ? 'unsure' : 'not'
  return (
    <span className={`cr-np cr-${np.tone}`}>
      <Mark kind={mark} />
      {np.word}
    </span>
  )
}

export function InsFact({ office, plans }: { office: CompactOffice; plans: readonly string[] }): JSX.Element {
  const fromList = useFromListPlans()
  const fact = insuranceFact(office.insurance, plans, fromList)
  const missing = useFactsMissing(office)
  return (
    <span className="cr-c-in">
      {!fact && missing ? <NotRecorded what="Insurance" /> : fact ? (
        <span className={`cr-ins cr-${fact.tone}`} title={fact.title}>
          <span className="sr-only">Insurance: </span>
          <Mark kind={fact.tone === 'ok' ? 'card' : 'cardq'} />
          <span className="cr-w">{fact.word}</span>
        </span>
      ) : null}
    </span>
  )
}

/** A card's answer for each plan the search names, the plan's name with it: a card has no Insurance column to say it. */
export function PlanFacts({ office, plans = [] }: { office: CompactOffice; plans?: readonly string[] }): JSX.Element | null {
  const fromList = useFromListPlans()
  const missing = useFactsMissing(office)
  // Nothing while the answers are being read; with none on file, no plan is confirmed.
  const answers = office.insurance ?? (missing ? {} : null)
  return answers && <>
    {planAnswers(answers, plans, fromList).map(({ plan, answer, word }) => (
      <span key={plan} className={`cr-ins cr-${answer === 'accepted' ? 'ok' : answer === 'declined' ? 'no' : 'unk'}`}>
        <Mark kind={answer === 'accepted' ? 'card' : 'cardq'} />
        <span className="cr-w">{plan}: {word}</span>
      </span>
    ))}
  </>
}

export function SpanishFact({ answer, office }: { answer: InsuranceStatus | null; office?: CompactOffice }): JSX.Element {
  const pending = useContext(TreeContext).factsPending === true
  const missing = answer === null && !pending && (office ? office.facts === null : false)
  return (
    <span className="cr-c-es">
      {missing ? <NotRecorded what="Spanish spoken" /> : answer === null ? null : (
        <span className={`cr-es${answer === 'accepted' ? '' : ' cr-unk'}`}>
          <span className="sr-only">Spanish spoken: </span>
          {answer === 'accepted' && <Mark kind="talk" />}
          {answer === 'accepted' ? 'Yes' : answer === 'declined' ? 'No' : 'Not sure'}
        </span>
      )}
    </span>
  )
}

/** A card's "Spanish": the speech mark and the word (never a pill). */
export function SpanishWord(): JSX.Element {
  return (
    <span className="cr-es">
      <Mark kind="talk" />
      Spanish
    </span>
  )
}

/** "Interventional Cardiology (procedure), Echo (test)": every tag, its kind named. */
function tagsTitle(names: readonly string[], kinds: ReturnType<typeof useTagKinds>): string {
  return `Tags: ${names.map((n) => {
    const k = kindOf(kinds, n)
    return k ? `${n} (${TAG_TYPE_LABEL[k].toLowerCase()})` : n
  }).join(', ')}`
}

/** Below 1920: the office's tags as their kinds' shapes, the names on hover and for a screen reader. */
export function TagShapes({ names }: { names: readonly string[] }): JSX.Element | null {
  const kinds = useTagKinds()
  if (names.length === 0) return null
  const title = tagsTitle(names, kinds)
  const shown = names.slice(0, 4)
  return (
    <span className="cr-tg-mini" title={title}>
      {shown.map((n) => {
        const k = kindOf(kinds, n)
        return <span key={n} className={k ? KIND_CLASS[k] : 'k-none'} aria-hidden="true"><span className="shape" /></span>
      })}
      {names.length > shown.length && <span className="cr-tg-more" aria-hidden="true">+{names.length - shown.length}</span>}
      <span className="sr-only">{title}</span>
    </span>
  )
}

/** At 1920: the first tag as its chip, then "+N" (every name in the title). */
export function TagsCell({ names }: { names: readonly string[] }): JSX.Element {
  const kinds = useTagKinds()
  if (names.length === 0) return <span className="cr-c-tg"><span className="cr-none">No tags</span></span>
  const k = kindOf(kinds, names[0])
  const title = tagsTitle(names, kinds)
  return (
    <span className="cr-c-tg" title={title}>
      <span className={`tag ${k ? KIND_CLASS[k] : 'k-none'}`} aria-hidden="true">
        <span className="shape" />
        <span className="t">{names[0]}</span>
      </span>
      {names.length > 1 && <span className="tag cr-tg-n" aria-hidden="true">+{names.length - 1}</span>}
      <span className="sr-only">{title}</span>
    </span>
  )
}

/**
 * The specialty, whole or in its short form,
 * then the place, which is the part that shortens first. Both forms are
 * drawn; `data-fit` on the name cell (nameFit.ts) shows one. The full list
 * is the title and the screen reader's words.
 */
export function SpecPlace({ specialties, place }: { specialties: SpecialtyName[]; place: string }): JSX.Element {
  const ordered = [...specialties].sort((a, b) => Number(b.main) - Number(a.main))
  const full = namesLine(ordered)
  /* "Usually referred by a specialist (...)". On the desk's List row it is
     its own small muted line under the name (SpecialistNoteLine): out of the
     specialty's one-line forms, so nameFit never counts it and no fit
     hides or clips it (the row's name cell lets it take the next line:
     OfficeRow). The hover words and the screen reader's keep it too. */
  const notes = specialistNotes(ordered, useSpecialistNoteLookup())
  const noteWords = notes.map((n) => n.note)
  const title = [specialtyTitle(ordered), ...noteWords].join('. ')
  return (
    // A narrow list draws this as its own line (compact.css, under 600):
    // with a note it may wrap there too, so the note takes a line of its own.
    <span className={noteWords.length > 0 ? 'cr-c-sub flex-wrap' : 'cr-c-sub'}>
      {ordered.length > 0 && (
        <span className="cr-sp" title={title}>
          <span className="cr-sp-full" aria-hidden="true">{full}</span>
          <span className="cr-sp-short" aria-hidden="true">
            {ordered[0].name}
            {ordered.length > 1 && <span className="cr-sp-n"> +{ordered.length - 1}</span>}
          </span>
          <span className="sr-only">, {[...ordered.map((s) => s.name), ...noteWords].join(', ')},</span>
        </span>
      )}
      {place && (
        <span className="cr-c-town" title={place}>{place}</span>
      )}
      {noteWords.length > 0 && <SpecialistNoteLine notes={noteWords} className="order-last basis-full" />}
    </span>
  )
}

/**
 * The specialist note as its own line: "Usually
 * referred by a specialist (...)" in the muted ink at 13, under the
 * specialty line, on the desk's List row (SpecPlace), the desk card and the
 * phone card alike. Shown, never hover-only or screen-reader-only; it wraps
 * inside its own line rather than clipping. No icon, no color of its own.
 * The read-out words are the face's own sr-only copy, so this line is
 * hidden from the screen reader (said once, not twice).
 */
export function SpecialistNoteLine({ notes, className = '' }: { notes: readonly string[]; className?: string }): JSX.Element | null {
  if (notes.length === 0) return null
  return (
    <span
      className={`block min-w-0 text-[length:var(--fs-13)] leading-[var(--ds-type-lh-ui)] font-normal whitespace-normal [overflow-wrap:break-word] text-[var(--ds-color-muted)] ${className}`}
      aria-hidden="true"
      data-specialist-note=""
    >
      {notes.join(' · ')}
    </span>
  )
}

/** "Closing 15 Nov" (the year only when not this year): an open office's
 *  scheduled closing day, in the face's own words. */
export function closingWords(day: string): string {
  return `Closing ${formatDay(day, { year: 'auto' })}`
}

/**
 * An open office whose closing is scheduled for a later day says so in one
 * small line, in the specialist note's style (SpecialistNoteLine):
 * the muted ink at 13, its own line under the name and specialty, never in
 * the name's room and never cut (it wraps). No column, no color of its own.
 * Read out where it stands, except where the face says it in its own name.
 */
export function ClosingNoteLine({ day, className = '', readOut = true }: {
  day: string | null | undefined
  className?: string
  /** false where the face reads its own copy out (the phone card's link is named by its heading). */
  readOut?: boolean
}): JSX.Element | null {
  if (!day) return null
  return (
    <span
      aria-hidden={readOut ? undefined : 'true'}
      className={`block min-w-0 text-[length:var(--fs-13)] leading-[var(--ds-type-lh-ui)] font-normal whitespace-normal [overflow-wrap:break-word] text-[var(--ds-color-muted)] ${className}`}
      data-closing-note=""
    >
      {closingWords(day)}
    </span>
  )
}

/** A face not drawn yet (staging.ts): its own box at its own closed size
 *  (content-visibility: hidden keeps the port's contain-intrinsic-size, also
 *  on screen), invisible and out of the accessibility tree, for a frame or
 *  two until its stage draws it. */
export function StagedFace(props: { layout: 'cards' | 'list' }): JSX.Element {
  return (
    <div
      className={`${props.layout === 'cards' ? 'cr-ocard' : 'cr-orow'} invisible [content-visibility:hidden]`}
      aria-hidden="true"
      data-staged=""
    />
  )
}
