import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import {
  formerNameText, kindText, type GroupPlaceSummary, type GroupPractice, type GroupRecordData,
} from '../../lib/directory'
import DirGlyph from './DirGlyph'
import { Kicker } from './TreeParts'
import {
  AfterShell, CARD_GRID, CardName, CheckedLine, ContactRow, RECORD_CARD, RecordHead, RecordSection, SiteLink, SpecialtyChips, TagsByType,
} from './RecordParts'
import { specialtyList } from '../../lib/specialtyNames'
import { splitStreet } from './splitStreet'
import { oldestWords } from '../search/compact/rowFacts'

/** The group's oldest office check, once the route sends it: a date, `null`
 *  when an office was never verified, absent while the route does not send
 *  it. Not the group's own `verified_at` column, which can be fresher than
 *  its stalest office (backend, held). */
export type GroupRecordWithOldest = GroupRecordData & { oldest_office_verified_at?: string | null }

interface Props {
  data: GroupRecordWithOldest
  className?: string
  /** Buttons at the right of the group's name ("Suggest a change for
   *  these offices"). Nothing renders there without it. */
  actions?: ReactNode
  /** The same, at the foot of each practice's card. */
  practiceActions?: (practice: GroupPractice) => ReactNode
}

/* Whether a chip's words need more than one line: their one-line width
   against the room the chip's row leaves them. Read on one line (the words'
   classes swapped for a nowrap one for the length of the read, never
   painted), so the chip's two-line shape cannot feed back into the answer
   and a wider window brings the one-line pill back. A pill that holds two
   lines reads as a lumpy capsule, as on the Suggest button
   (SuggestNodeChange). */
function useTextWraps(ref: RefObject<HTMLSpanElement | null>, text: string): boolean {
  const [wraps, setWraps] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    const chip = el?.parentElement
    const row = chip?.parentElement
    if (!el || !chip || !row) return
    const measure = () => {
      // Everything in the chip but its words: padding, border, glyph, gap.
      const frame = chip.offsetWidth - el.offsetWidth
      const shape = el.className
      el.className = 'min-w-0 whitespace-nowrap'
      const need = el.scrollWidth
      el.className = shape
      const room = row.clientWidth - frame
      setWraps(need > 0 && room > 0 && need > room + 0.5)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The row for the window, the words for a text-size change.
    const ro = new ResizeObserver(measure)
    ro.observe(row)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, text])
  return wraps
}

/* A former name, with its "(until Oct 2024)" date kept whole, so neither
   "2024)" nor "Oct 2024)" ever sits alone on a line. When
   it fits one line it is a pill. When it does not (360, or 390 with 125 %
   text) the chip takes the card radius and a little room above and below,
   as the Suggest button and the reload notice do, rather than a two-line
   capsule; and the date takes its own line under the name, so
   the chip is only as wide as its wider line instead of spanning the row
   with a wide empty end. */
function FormerNameChip({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const wraps = useTextWraps(ref, text)
  const cut = text.lastIndexOf(' (until ')
  return (
    <span className={`chip accent whitespace-normal${wraps ? ' py-1.5' : ''}`} data-wraps={wraps || undefined}>
      <DirGlyph name="history" className="flex-none" />
      <span ref={ref} className={wraps ? 'min-w-0 [&>[data-date]]:block' : 'min-w-0 [text-wrap:balance]'}>
        {cut > 0 ? (
          <>{text.slice(0, cut)}{' '}<span className="whitespace-nowrap" data-date>{text.slice(cut + 1)}</span></>
        ) : text}
      </span>
    </span>
  )
}

/** Beyond 20 in a type the list folds to "Show all {n}". */
const FOLD_AT = 20

function Count({ n, one, many }: { n: number; one: string; many: string }) {
  return (
    <>
      <b className="font-bold text-[var(--ds-color-ink)] tabular-nums">{n}</b> {n === 1 ? one : many}
    </>
  )
}

/** A practice card is a column, so its action sits at the foot (mt-auto)
 *  however tall the row's tallest card is. */
const PRACTICE_CARD = RECORD_CARD.replace('grid grid-cols-[minmax(0,1fr)] content-start', 'flex flex-col')

/** Practice cards in one row stretch to the row's height. */
const PRACTICE_GRID = CARD_GRID.replace('items-start', 'items-stretch')

function PracticeCard({ practice, actions }: { practice: GroupPractice; actions?: ReactNode }) {
  return (
    <li className={PRACTICE_CARD} data-practice={practice.id}>
      <Kicker glyph="practice">Practice</Kicker>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <CardName>{practice.name}</CardName>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          {practice.specialties !== undefined
            ? <SpecialtyChips list={specialtyList(practice)} empty="No specialty recorded" />
            : <span className="chip">{practice.specialty || 'No specialty recorded'}</span>}
          <span className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            <Count n={practice.office_count} one="office" many="offices" />
          </span>
        </div>
      </div>
      {practice.contact_lines.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {practice.contact_lines.map((c, i) => (
            <ContactRow key={i} label={c.label} phone={c.phone} fax={c.fax} />
          ))}
        </ul>
      )}
      {practice.website && <SiteLink url={practice.website} />}
      {/* The search place card's actions row: a hairline, then the pill. */}
      {actions && <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--ds-color-line)] pt-3">{actions}</div>}
    </li>
  )
}

/** One place under its town: the name links to its record, the address
 *  muted under it; the whole card is the link's target. A place with no
 *  building name takes its street as the name and the rest of its address
 *  as the muted line, so every card reads name-then-address. The office
 *  count is a small muted line under the address, never a column beside the
 *  name, so a long name gets the card's full width (beside "126 offices", a
 *  48-letter name runs to 4 lines). */
function PlaceLinkCard({ place }: { place: GroupPlaceSummary }) {
  const named = place.name.trim()
  const { street: firstLine, rest } = splitStreet(place.address_line)
  const name = named || firstLine
  const street = named ? place.address_line.trim() : rest
  return (
    /* Top-aligned: the cards in a row stretch to one
       height, and every name starts at the same y with the pin beside it,
       whatever the card's line count. */
    <li
      className="group/place relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] py-3 pr-3 pl-3 transition-[border-color] duration-[var(--ds-motion-fast)] hover:border-[var(--ds-color-accent)]"
      data-place={place.id}
    >
      <span className="panel-tile self-start" aria-hidden="true">
        <DirGlyph name="pin" className="size-4" />
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-0.5">
        <Link
          to={`/directory/place/${place.id}`}
          className="text-[length:var(--fs-15)] leading-[1.3] font-bold text-[var(--ds-color-ink)] [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:no-underline group-hover/place:text-[var(--ds-color-accent-strong)]"
        >
          {name}
        </Link>
        {street && street !== name && (
          <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">{street}</span>
        )}
        <span className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]" data-place-count>
          <Count n={place.office_count} one="office" many="offices" />
        </span>
      </span>
    </li>
  )
}

/**
 * A group's record: its head (kind, former names, website), its
 * practices, its places by town, and what is offered across the group.
 * Takes `GET /directory/groups/{id}` data as a prop; the page or the panel
 * reads it. Each section is left out when it has nothing to show.
 */
export default function GroupRecord({ data, className = '', actions, practiceActions }: Props) {
  const formerNames = data.aliases.map(formerNameText).filter(Boolean)

  const placesByTown = new Map<string, GroupRecordData['places']>()
  for (const place of data.places) {
    const bucket = placesByTown.get(place.town) ?? []
    bucket.push(place)
    placesByTown.set(place.town, bucket)
  }
  // Towns with one place each sit as one row of equal cards. A town with
  // several would stretch a lone neighbour to its height, so there the cards
  // are equal within their own town only.
  const everyTownHasOne = [...placesByTown.values()].every((list) => list.length === 1)
  const towns = [...placesByTown.keys()].filter((t) => t.trim())
  // The search's group card names the kind the same way ("Independent practice").
  const kind = kindText(data.kind) || 'Independent'

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${className}`} data-record="group">
      {/* The counts line is part of the head, so on a narrow record the
          action drops below all of it (as on the place record). */}
      <RecordHead glyph="group" kicker="Group" title={data.name} actions={actions}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <span className="chip">{kind}</span>
          {formerNames.map((text) => <FormerNameChip key={text} text={text} />)}
          {data.website && <SiteLink url={data.website} />}
        </div>
        {(data.practices.length > 0 || data.places_total > 0) && (
          /* MetaLine's clip (ReviewQueue): every item carries the same 2rem
             lead -- 14, the 4 dot, 14 -- and the row is pulled 2rem left
             inside a box that clips sideways only, so whichever item starts
             a line hides its lead and a dot never starts a line (no
             "• Sheboygan, …" on a phone). */
          <div className="mt-3 min-w-0 overflow-x-clip">
            <p className="-ml-[2rem] flex flex-wrap items-center gap-y-1 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
              {[
                data.practices.length > 0 && <Count key="practices" n={data.practices.length} one="practice" many="practices" />,
                data.places_total > 0 && <Count key="places" n={data.places_total} one="place" many="places" />,
                towns.length > 0 && towns.join(', '),
              ]
                .filter(Boolean)
                .map((item, i) => (
                  <span key={i} className="inline-flex max-w-full min-w-0 items-center gap-x-3.5 pl-3.5">
                    <span className="size-1 shrink-0 rounded-[var(--ds-radius-s)] bg-[var(--ds-color-line-2)]" aria-hidden="true" />
                    <span className="min-w-0">{item}</span>
                  </span>
                ))}
            </p>
          </div>
        )}
        {/* The oldest office's check, with the empty outline (no verifier is
            named, so never a seal), in the words the search's group band
            uses. The group's own `verified_at` can be fresher than its
            stalest office, so it is never printed; nothing prints until the
            route sends the oldest office date. */}
        {data.oldest_office_verified_at !== undefined && (
          <CheckedLine>{oldestWords({ at: data.oldest_office_verified_at })}</CheckedLine>
        )}
      </RecordHead>

      <AfterShell>
        {data.practices.length > 0 && (
          <RecordSection title="Practices" count={data.practices.length}>
            <ul className={PRACTICE_GRID}>
              {data.practices.map((p) => (
                <PracticeCard key={p.id} practice={p} actions={practiceActions?.(p)} />
              ))}
            </ul>
          </RecordSection>
        )}

        {data.places.length > 0 && (
          <RecordSection
            title="Places"
            count={data.places_total}
            note={data.places.length < data.places_total ? `Showing ${data.places.length} of ${data.places_total}` : undefined}
          >
            {/* auto-fit, as CARD_GRID: the towns share the width however wide
                the record is, never leaving an empty track at 1920. */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18.75rem),1fr))] items-stretch gap-x-3.5 gap-y-4" data-places-grid>
              {[...placesByTown.entries()].map(([town, places]) => (
                <div key={town} className="grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] gap-2">
                  <p className="lbl">{town || 'No town recorded'}</p>
                  <ul className={`grid grid-cols-[minmax(0,1fr)] auto-rows-fr gap-2${everyTownHasOne ? '' : ' content-start'}`}>
                    {places.map((place) => (
                      <PlaceLinkCard key={place.id} place={place} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </RecordSection>
        )}

        {data.tags.length > 0 && (
          <RecordSection title="Offered across this group">
            <TagsByType tags={data.tags} foldAt={FOLD_AT} />
          </RecordSection>
        )}
      </AfterShell>
    </div>
  )
}
