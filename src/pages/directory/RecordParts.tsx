import { Fragment, startTransition, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { usePageHeadingLevel } from '../../components/pageTitle'
import LevelHeading, { type HeadingLevel } from '../../ui/LevelHeading'
import {
  TAG_TYPE_LABEL, groupTagsByType, initials, isHttpUrl, phoneText, splitDisplay, websiteDomain,
  type InheritedTag, type PersonRef, type TagType,
} from '../../lib/directory'
import { namesLine, showsMain, specialtyList } from '../../lib/specialtyNames'
import { fitWholeWords } from '../../lib/wholeWords'
import type { SpecialtyName } from '../../lib/types'
import ActionRow from '../../ui/ActionRow'
import { Seal } from '../../ui/VerificationStamp'
import WholeWords from '../../ui/WholeWords'
import DirGlyph from './DirGlyph'
import TagOrigins from './TagOrigins'
import { Kicker } from './TreeParts'

/**
 * The pieces the group, place and person records share, in the search
 * screen's visual language: the kicker with
 * its glyph tile, the name at the group card's size, chips, place-style cards
 * on `--card-2`, tags in their kinds' shapes, and people as faces.
 */

/** One item inside a record (a practice, an office, a works-at line): the
 *  search screen's place card surface. `@container` so the phone and fax
 *  tiles inside can fold to one column in a narrow card. Its one column is
 *  `minmax(0,1fr)`: an unbreakable website or a
 *  long button label never widens the card past its list. */
export const RECORD_CARD =
  '@container relative grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-4 transition-[border-color] duration-[var(--ds-motion-fast)] hover:border-[var(--ds-color-accent)] max-[47.5rem]:p-3'

/** Cards side by side where there is room, one across in a narrow panel
 *  (the mock-up's `.places`: auto-fit, so a lone card takes the width). */
export const CARD_GRID = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,18.75rem),1fr))] items-start gap-3'

/** A card's name: the standard's `name` role (19, 700, the title tracking). */
export const CARD_NAME = 'text-[length:var(--fs-19)] font-bold leading-[1.25] tracking-[var(--ds-type-track-title)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere]'

/**
 * The heading level a part of a record takes (the page-title contract,
 * components/pageTitle.ts). `depth` counts down from the record's name: 0 the
 * name, 1 a section, 2 a card's name or a section's sub-part. On a page of its
 * own the name is the page's one h1 and the rest follow from h2; in the
 * search drawer, under Search's h1, the name is an h2 and the rest follow.
 */
function useRecordLevel(depth: 0 | 1 | 2): HeadingLevel {
  const top = usePageHeadingLevel()
  return (top + depth) as HeadingLevel
}

/** A card's name inside a record (a practice, an office, a works-at line):
 *  one level under the record's sections. */
export function CardName({ children }: { children: ReactNode }) {
  const level = useRecordLevel(2)
  return <LevelHeading level={level} className={CARD_NAME}>{children}</LevelHeading>
}

/**
 * The record's body, one frame after its head: the head paints in the frame
 * the record opens, and the heavy lists (offices, people, labels) mount from
 * the next frame's callback as a transition React can split across frames,
 * then rise in. This keeps opening a place from search smooth. A deferred
 * value alone lets React render the body before the head's first paint.
 */
export function AfterShell({ children, className = 'gap-7' }: { children: ReactNode; className?: string }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => startTransition(() => setReady(true)))
    return () => cancelAnimationFrame(frame)
  }, [])
  if (!ready) return null
  return <div className={`rise grid grid-cols-[minmax(0,1fr)] ${className}`}>{children}</div>
}

/** The record's own head: kicker, name, then its chips and meta. `actions`
 *  sits at the right of the name (under it on a phone). */
export function RecordHead({
  glyph, kicker, title, lead, actions, children,
}: {
  glyph: 'group' | 'pin' | 'person'
  kicker: string
  title: string
  /** Drawn before the name (the person's face). */
  lead?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  const titleLevel = useRecordLevel(0)
  return (
    // A container, so the action drops under the name wherever the record
    // is narrower than 48rem (a 1024 screen, the search drawer, a phone)
    // and the chips keep the full width instead of stacking one per line.
    // The row is an ActionRow: wide, the actions sit at the
    // right of the name, lined up with its top; under 48rem the head takes
    // the whole line and the actions take the next one, full width from the
    // start, so a phone-wide button fills it instead of leaving a jagged edge.
    <header className="@container border-b-[length:var(--ds-line-rule)] border-[var(--ds-color-accent)] pb-4">
      <ActionRow
        align="start"
        textClassName="flex items-start gap-4 @max-[48rem]:basis-full"
        actionsClassName="@max-[48rem]:ml-0 @max-[48rem]:w-full"
        actions={actions || undefined}
      >
        {lead}
        <div className="min-w-0 flex-1">
          <Kicker glyph={glyph}>{kicker}</Kicker>
          {/* The record's name takes the level the shell gives it: the page's
              one h1 on a page of its own, an h2 under Search's h1 in the drawer. */}
          <LevelHeading level={titleLevel} className="mt-2 mb-2 text-[length:var(--fs-26)] font-bold leading-[var(--ds-type-lh-snug)] tracking-[var(--ds-type-track-title)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere] max-[47.5rem]:text-[length:var(--fs-22)]">
            {title}
          </LevelHeading>
          {children}
        </div>
      </ActionRow>
    </header>
  )
}

/** A section of a record: its heading (with a count when it has one), then
 *  its body -- the mock-up's `.sub-h` (the 14 at 700, the count and the note
 *  in the faint 13), as the office record's sections are. Unless a `level` is
 *  given, the heading sits one level under the record's name: an h2 on the
 *  record's own page (the name is the h1), an h3 in the drawer. */
export function RecordSection({
  title, count, note, level, children, className = '',
}: {
  title: string
  count?: number
  note?: ReactNode
  level?: 3 | 4
  children: ReactNode
  className?: string
}) {
  const own = useRecordLevel(1)
  const headingLevel: HeadingLevel = level ?? own
  return (
    <section className={`grid grid-cols-[minmax(0,1fr)] gap-2.5 ${className}`}>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <LevelHeading level={headingLevel} className="text-[length:var(--fs-14)] font-bold tracking-normal text-[var(--ds-color-ink)]">
          {title}
          {count !== undefined && (
            <>
              {' '}
              <span className="ml-1 text-[length:var(--fs-13)] font-normal text-[var(--ds-color-muted)] tabular-nums">{count}</span>
            </>
          )}
        </LevelHeading>
        {note && <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{note}</span>}
      </div>
      {children}
    </section>
  )
}

/* A website's break points: before every dot, so an address
   too long for its line splits at ".example"; and, inside a part longer than
   any phone line (an unbreakable 66-letter name), between even pieces of at
   most 16 letters, so the split there falls between two pieces instead of
   leaving one letter alone ("…networ" / "k.example"). */
const LONG_PART = 24
const PIECE = 16
function sitePieces(part: string): string[] {
  if (part.length <= LONG_PART) return [part]
  const size = Math.ceil(part.length / Math.ceil(part.length / PIECE))
  const pieces: string[] = []
  for (let i = 0; i < part.length; i += size) pieces.push(part.slice(i, i + size))
  return pieces
}

/** "sample-health.example ↗": an http(s) website only, a new tab, no opener.
 *  The arrow is held to the last letter, so it always ends the last line. */
export function SiteLink({ url, label }: { url: string; label?: string }) {
  if (!isHttpUrl(url)) return null
  const domain = websiteDomain(url)
  const text = label ?? (domain || url)
  const parts = text.slice(0, -1).split('.')
  return (
    <a
      className="block w-fit max-w-full min-w-0 text-[length:var(--fs-14)] font-semibold [overflow-wrap:anywhere] max-[30rem]:inline-flex max-[30rem]:min-h-11 max-[30rem]:items-center"
      href={url}
      target="_blank"
      rel="noopener"
    >
      <span className="min-w-0">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <><wbr />.</>}
          {sitePieces(part).map((piece, j) => (
            <Fragment key={j}>
              {j > 0 && <wbr />}
              {piece}
            </Fragment>
          ))}
        </Fragment>
      ))}
      <span className="whitespace-nowrap">
        {text.slice(-1)}
        <DirGlyph name="ext" className="ml-1.5 size-[0.8125rem] align-[-0.0625rem]" />
      </span>
      </span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  )
}

/** A chip that links to another record: the group a place belongs to, the
 *  place a person works at. */
export function RecordChipLink({ to, glyph, children }: { to: string; glyph: 'group' | 'pin' | 'practice'; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="chip accent max-w-full min-w-0 whitespace-normal font-semibold max-[30rem]:min-h-11 hover:no-underline hover:border-[var(--ds-color-accent)]"
    >
      <DirGlyph name={glyph} className="flex-none" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </Link>
  )
}

/** The labels, one block per kind, each with where it comes from.
 *  With `foldAt`, a kind with more than that folds to "Show all {n}". */
export function TagsByType({ tags, foldAt }: { tags: InheritedTag[]; foldAt?: number }) {
  const grouped = groupTagsByType(tags)
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {grouped.map((g) => (
        <TagKind key={g.type} type={g.type} tags={g.tags} foldAt={foldAt} />
      ))}
    </div>
  )
}

function TagKind({ type, tags, foldAt }: { type: TagType; tags: InheritedTag[]; foldAt?: number }) {
  const [expanded, setExpanded] = useState(false)
  const folds = foldAt !== undefined && tags.length > foldAt
  const shown = folds && !expanded ? tags.slice(0, foldAt) : tags
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <p className="lbl">{TAG_TYPE_LABEL[type]}</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.25rem),1fr))] items-start gap-x-4 gap-y-3">
        {shown.map((t) => (
          <TagOrigins key={t.tag.id} tag={t} />
        ))}
      </div>
      {folds && !expanded && (
        <button
          type="button"
          className="focus-inset inline-flex min-h-8 w-fit items-center gap-1 rounded-[var(--ds-radius-s)] border-0 bg-transparent p-0 text-[length:var(--fs-13)] font-bold text-[var(--ds-color-accent)] hover:underline"
          onClick={() => setExpanded(true)}
        >
          Show all {tags.length}
          <DirGlyph name="chev" className="size-4" />
        </button>
      )}
    </div>
  )
}

/**
 * One shared observer for every specialties line: a line cuts to its "+N"
 * short form exactly when the full list overflows (the mock-up's own rule),
 * whatever the names' lengths. Each line's full span is measured once after
 * mount; without a ResizeObserver (jsdom) the fixed-width query below stays
 * in charge and no line is ever cut by script.
 */
let splObserver: ResizeObserver | null = null
const splNatural = new WeakMap<Element, number>()
/** A row's box (the name cell) -> its line, so a box resize re-decides it. */
const splOfBox = new WeakMap<Element, HTMLElement>()

/**
 * The natural width of the full list's TEXT (a Range over `.full`, not the
 * block's scrollWidth, which is the box width on a wide line and 0 while the
 * fixed-width fallback hides `.full`). `data-live` is set first so the
 * fallback no longer hides it. Kept only when > 0: a hidden or skipped
 * subtree measures 0 and is retried by the next cut.
 */
function measureSplLine(el: HTMLElement) {
  const full = el.querySelector(':scope > .full')
  if (!full) return
  el.setAttribute('data-live', '')
  const range = document.createRange()
  range.selectNodeContents(full)
  const width = Math.ceil(range.getBoundingClientRect?.().width ?? 0)
  if (width > 0) splNatural.set(el, width)
}

function cutSplLine(el: HTMLElement) {
  if (!splNatural.has(el)) measureSplLine(el)
  const natural = splNatural.get(el)
  if (natural === undefined) return
  const box = el.hasAttribute('data-fit') ? el.parentElement : null
  if (box) {
    // A List row's line, on every width: the full name is
    // never cut for it. On the name's own line when the full list fits beside
    // the whole name (data-below off); else a second line under the name, the
    // full list where it fits the box, "Hematology +1" where it does not (the
    // short form's own name takes the ellipsis, the count stays). The line is
    // never emptied. The box and the name do not depend on this mode, so the
    // choice cannot flip-flop.
    const name = box.querySelector<HTMLElement>(':scope > .cr-c-name')
    const gap = Number.parseFloat(getComputedStyle(box).columnGap) || 0
    const below = !!name && name.offsetWidth + gap + natural > box.clientWidth
    el.toggleAttribute('data-below', below)
    el.toggleAttribute('data-cut', below && natural > box.clientWidth)
    fitShortName(el)
    return
  }
  el.toggleAttribute('data-cut', natural > el.clientWidth)
  fitShortName(el)
}

/** The short form's name is cut at the last whole word that fits
 *  ("Physical Medicine… +1"), never mid-word. */
function fitShortName(el: HTMLElement) {
  if (!el.hasAttribute('data-cut')) return
  const name = el.querySelector<HTMLElement>(':scope > .short > .short-name')
  if (name) fitWholeWords(name)
}

function sharedSplObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null
  splObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) cutSplLine(splOfBox.get(entry.target) ?? (entry.target as HTMLElement))
  })
  return splObserver
}

/**
 * Several specialties on one line (the design's `.spl`): the full "Hematology · Oncology" and, `aria-hidden`, the
 * short "Hematology +1" the line swaps in where the full list does not fit.
 * The `title` names every specialty, marking the main one.
 */
export function SpecialtyLine({
  list,
  className = '',
  rowLine = false,
}: {
  list: SpecialtyName[]
  className?: string
  /** A List row's line: beside the name when the full list fits there, else
   *  on a second line under it (never cutting the name). */
  rowLine?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [live, setLive] = useState(false)
  const ordered = [...list].sort((a, b) => Number(b.main) - Number(a.main))
  const mark = showsMain(ordered)
  const title = ordered.map((s) => (mark && s.main ? `${s.name} (main)` : s.name)).join(', ')
  useEffect(() => {
    const el = ref.current
    const ro = sharedSplObserver()
    if (!el || !ro) return
    let gone = false
    measureSplLine(el)
    setLive(true)
    cutSplLine(el)
    ro.observe(el)
    // A row's line is decided by the name cell, not its own width.
    const box = el.hasAttribute('data-fit') ? el.parentElement : null
    const name = box?.querySelector('.cr-c-name') ?? null
    if (box) {
      splOfBox.set(box, el)
      ro.observe(box)
    }
    if (name) {
      splOfBox.set(name, el)
      ro.observe(name)
    }
    // Web fonts change the text's width: measure once more when they are in.
    void document.fonts?.ready.then(() => {
      if (gone) return
      measureSplLine(el)
      cutSplLine(el)
    })
    return () => {
      gone = true
      ro.unobserve(el)
      if (box) ro.unobserve(box)
      if (name) ro.unobserve(name)
    }
  }, [])
  return (
    <span ref={ref} data-live={live || undefined} data-fit={rowLine || undefined} className={className ? `spl ${className}` : 'spl'} title={title}>
      <span className="full">{namesLine(ordered)}</span>
      {/* The short form cuts the NAME, never the count: the name span takes
          the ellipsis while the +N pill stands outside it. */}
      <span className="short" aria-hidden="true">
        <span className="short-name"><WholeWords text={ordered[0].name} /></span>
        {ordered.length >= 2 && (
          <span className="plus1" aria-hidden="true">+{ordered.length - 1}</span>
        )}
      </span>
    </span>
  )
}

/**
 * One chip per specialty name, main first. A record
 * whose list is empty reads `empty` ("No specialty recorded" on a practice);
 * a record with no list at all is the caller's to draw.
 */
export function SpecialtyChips({ list, empty }: { list: SpecialtyName[]; empty?: string }) {
  const ordered = [...list].sort((a, b) => Number(b.main) - Number(a.main))
  if (ordered.length === 0) return empty ? <span className="chip">{empty}</span> : null
  return (
    <>
      {ordered.map((s, i) => (
        <span key={`${s.name}-${i}`} className="chip">{s.name}</span>
      ))}
    </>
  )
}

/** People as faces: each a link to their record, the specialty under the
 *  name. `total` beyond the list reads "and N more" (a list arrives capped). */
export function PeopleList({ people, total, label }: { people: PersonRef[]; total: number; label: string }) {
  const more = total - people.length
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2" aria-label={label}>
        {people.map((p) => (
          <li key={p.id}>
            <PersonLink person={p} />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
          and <span className="tabular-nums">{more}</span> more
        </p>
      )}
    </div>
  )
}

function PersonLink({ person }: { person: PersonRef }) {
  const { name, credentials } = splitDisplay(person)
  return (
    <div className="relative flex min-h-12 items-center gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] py-2 pr-3 pl-2 transition-[border-color] duration-[var(--ds-motion-fast)] hover:border-[var(--ds-color-accent)]">
      <span className="avatar size-8 text-[length:var(--fs-12)]" aria-hidden="true">
        {initials(name)}
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)] min-w-0">
        <Link
          to={`/directory/person/${person.id}`}
          className="text-[length:var(--fs-14)] leading-[1.3] font-bold text-[var(--ds-color-ink)] [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:text-[var(--ds-color-accent-strong)] hover:no-underline"
        >
          {credentials && name !== person.display.trim() ? (
            <>
              {name}
              <span className="text-[length:var(--fs-13)] font-medium text-[var(--ds-color-muted)]">, {credentials}</span>
            </>
          ) : (
            person.display
          )}
        </Link>
        {person.specialties !== undefined
          ? specialtyList(person).length > 0 && (
            <SpecialtyLine
              list={specialtyList(person)}
              className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]"
            />
          )
          : person.specialty && (
            <span className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{person.specialty}</span>
          )}
      </span>
    </div>
  )
}

/** "tel:+18555550179" from "1-855-555-0179"; "" when there are no digits. */
function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return ''
  return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`
}

/** The dotted leader from a name to its number (the standard's `.lead`): 28
 *  at the least, lifted 4 to sit on the text's baseline, drawn in green from
 *  the left while the line is under the pointer (a transform only). The line
 *  carrying it is a `group`. */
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

/** One extra line from `contact_lines` ("Scheduling 555-…"), as the standard's
 *  ledger line: the label, a dotted leader and the numbers, tabular. The
 *  phone dials on a tap. A line with no label is the numbers alone. */
export function ContactRow({ label, phone, fax }: { label: string; phone: string; fax: string }) {
  const href = phone ? telHref(phone) : ''
  const shownPhone = phoneText(phone)
  return (
    <li className="group flex min-h-8 items-baseline gap-2.5 text-[length:var(--fs-14)]">
      {label && <span className="min-w-0 flex-[0_1_auto] font-semibold text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">{label}</span>}
      {label && (phone || fax) && <Leader />}
      <span className="flex min-w-0 flex-[0_1_auto] flex-wrap items-baseline gap-x-3 gap-y-0.5">
        {phone && (href ? (
          <a href={href} className="font-bold text-[var(--ds-color-ink)] tabular-nums hover:no-underline">{shownPhone}</a>
        ) : (
          <span className="font-bold tabular-nums">{shownPhone}</span>
        ))}
        {fax && <span className="text-[var(--ds-color-muted)] tabular-nums">Fax {phoneText(fax)}</span>}
      </span>
    </li>
  )
}

/** The record's last-checked line, at the head: the empty outline (never a
 *  seal: these dates name no verifier) and the words. A group's or a place's
 *  is the oldest site, as the search's group band says it. */
export function CheckedLine({ children }: { children: ReactNode }) {
  return (
    <p className="vstamp mt-2 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]" data-record-checked>
      <Seal kind="off" />
      <span className="vstamp__words">{children}</span>
    </p>
  )
}
