import { Fragment, memo, useCallback, useContext, useDeferredValue, useId, useMemo, useRef, type JSX, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { directoryApiLoaders } from '../../../lib/api'
import type { ColumnDef } from '../../../lib/columns'
import {
  groupBandCounts, groupLessRuns, officeRowsOf, pageRunCount, type CompactOffice, type ResultBlock,
} from '../../../lib/compactResults'
import {
  matchedOffices, phoneText, placeBuilding, placeTitle, whyListed,
  type DirectoryEntry, type DirectoryLoaders, type PlaceNode,
} from '../../../lib/directory'
import type { SearchLayout } from '../../../lib/uiPrefs'
import type { Office, OfficeFilters } from '../../../lib/types'
import { useOfficeFacts } from '../../../lib/useOfficeFacts'
import { ToastContext } from '../../../ui/toastContext'
import { SuggestGate } from '../../SuggestNodeChange'
import { SectionContext, TreeContext, type TreeContextValue } from '../../directory/treeContext'
import SectionHeader from '../SectionHeader'
import { agesRepeatSection, groupSections, type AgeSection } from '../sections'
import GroupBand from './GroupBand'
import OfficeCard from './OfficeCard'
import OfficeDetails from './OfficeDetails'
import OfficeRow from './OfficeRow'
import { ColumnHeader, StagedFace } from './faceParts'
import { boxLimits, stageSize, useStagedCount } from './staging'
import { useResort } from './resort'
import {
  OthersFoldContext, RecordCacheContext, defaultRecordLoaders, useOpenState, useRecordCache, type RecordLoaders,
} from './listState'

export interface CompactGroupsProps {
  entries: DirectoryEntry[]
  searched: string
  layout: SearchLayout
  /** The facts join's filters, cache scope, loaders, age sections. */
  filters?: OfficeFilters
  cacheScope?: string
  loaders?: DirectoryLoaders
  recordLoaders?: RecordLoaders           // default defaultRecordLoaders
  sectionOf?: (o: Office) => AgeSection | null
  /** Search: serverTotal > this page's entries; "On their own" then says "on this page". */
  paged?: boolean
  className?: string
}

type OnCopy = (label: 'Phone' | 'Fax', value: string) => Promise<boolean>

const NO_IDS: ReadonlySet<number> = new Set()
/** By group shows no picked columns in the details block (only Every office does). */
const NO_COLUMNS: readonly ColumnDef[] = []
/* The muted lines under a group's offices: a place matched only by a label
   (no office of its own in this search) and the practice-wide matches.
   Token utilities only; they sit outside the design's row/card boxes. */
const MUTED = 'grid gap-1 text-[length:var(--fs-13)] text-[var(--muted)]'
const INSET: Record<SearchLayout, string> = {
  // List: under the name column (the 0.625 row padding + 1.25 chevron + 0.75 gap).
  list: 'px-3.5 py-2 pl-[2.625rem]',
  // Cards: in line with the office grid's rail (0.8125 + 0.8125 + 0.125 border).
  cards: 'mt-2 pl-7',
}

/** "Menomonee Falls · Rivenmoor Medical Offices: Offered at this place; no
 *  specific office listed. · Riverside …, Office A 262-555-0101 · Fax …" --
 *  a place the search matched by a label, with the phones of its offices. */
function LabelPlaceLine({ place, searched }: { place: PlaceNode; searched: string }) {
  const title = placeTitle(place)
  const building = placeBuilding(place)
  const context = place.offices.filter((o) => o.context)
  return (
    <li data-label-place={place.id}>
      <b className="font-semibold text-[var(--ink)]">{building && building !== title ? `${title} · ${building}` : title}</b>
      {place.match && <>: {whyListed(place.match, searched)}</>}
      {context.map((o) => (
        <span key={o.id} className="tabular-nums">
          {' · '}
          {o.practice?.name || o.name}
          {/* A number never breaks at its hyphens. */}
          {o.phone && <>{' '}<span className="whitespace-nowrap">{phoneText(o.phone)}</span></>}
          {o.fax && <>{' · Fax '}<span className="whitespace-nowrap">{phoneText(o.fax)}</span></>}
        </span>
      ))}
      {place.context_total > 0 && (
        <>
          {' · '}
          <Link className="focus-inset" to={`/directory/place/${place.id}`}>Show all {place.context_total}</Link>
        </>
      )}
    </li>
  )
}

interface BoxProps {
  block: ResultBlock
  layout: SearchLayout
  folded: boolean
  open: ReadonlySet<number>
  built: ReadonlySet<number>
  onFold: (key: string) => void
  onToggle: (id: number) => void
  onCopy: OnCopy
  /** The age section this box sits under (null with no age searched). */
  section: AgeSection | null
  paged: boolean
  baseId: string
  /** Staging: how many of this box's faces are drawn (the rest wait as placeholders). */
  limit: number
}

/** One office's face in a group's box, with its open block once built. Memo:
 *  its props are the office, two booleans and stable values, so opening or
 *  closing one office re-renders only that face (and its block's element is
 *  made again only when its own inputs change). */
const BoxFace = memo(function BoxFace({
  Face, office, open, built, matchedIds, searched, plans, onToggle, onCopy,
}: {
  Face: typeof OfficeCard
  office: CompactOffice
  open: boolean
  built: boolean
  matchedIds: ReadonlySet<number>
  searched: string
  plans: string[]
  onToggle: (id: number) => void
  onCopy: OnCopy
}) {
  // Built on first open and kept (the face keeps it mounted, closed = hidden).
  const details = useMemo(
    () => (built
      ? <OfficeDetails office={office} matchedIds={matchedIds} searched={searched} plans={plans} extraColumns={NO_COLUMNS} />
      : null),
    [built, office, matchedIds, searched, plans],
  )
  return <Face office={office} open={open} onToggle={onToggle} onCopy={onCopy} details={details} plans={plans} />
})

/**
 * One group's box (or one run of offices with no group): the band first,
 * then only that group's offices -- so the sticky band stops at its own
 * group's last office and the next band never paints over it.
 * Groups start open; a shut body is `hidden`.
 */
const GroupBox = memo(function GroupBox({
  block, layout, folded, open, built, onFold, onToggle, onCopy, section, paged, baseId, limit,
}: BoxProps) {
  const tree = useContext(TreeContext)
  const { facts, searched, plans, sectionOf } = tree
  const entry = block.kind === 'group' ? block.entry : null
  const group = entry?.group ?? null
  const headingId = `${baseId}-${block.key}-h`
  const bodyId = `${baseId}-${block.key}-b`

  const rows = useMemo<CompactOffice[]>(() => {
    const agesRepeat = section
      ? (joined: Office) => agesRepeatSection(joined, sectionOf ? sectionOf(joined) : null, section)
      : undefined
    const entries = block.kind === 'group' ? [block.entry] : block.entries
    return entries.flatMap((e) => officeRowsOf(e, { facts, agesRepeat }))
  }, [block, facts, section, sectionOf])
  const counts = useMemo(
    () => (block.kind === 'group' ? groupBandCounts(block.entry) : pageRunCount(block.entries)),
    [block],
  )
  // The offices that are their own rows/cards in each building (never under "others").
  const matchedByPlace = useMemo(() => {
    const byPlace = new Map<number, ReadonlySet<number>>()
    for (const p of entry?.places ?? []) byPlace.set(p.id, new Set(matchedOffices(p.offices).map((o) => o.id)))
    return byPlace
  }, [entry])
  const labelPlaces = useMemo(
    () => (entry?.places ?? []).filter((p) => matchedOffices(p.offices).length === 0),
    [entry],
  )
  const practiceMatches = entry?.practice_matches ?? []
  const Face = layout === 'cards' ? OfficeCard : OfficeRow
  const inset = INSET[layout]
  const fold = useCallback(() => onFold(block.key), [onFold, block.key])

  return (
    <div
      className={layout === 'cards' ? 'cr-grp cr-grpb min-w-0' : 'cr-grp'}
      data-group={group ? group.id : undefined}
      data-tour={group ? 'group-card' : undefined}
      data-open={folded ? undefined : ''}
    >
      <GroupBand
        entry={entry}
        counts={counts}
        paged={paged}
        folded={folded}
        onFold={fold}
        headingId={headingId}
        bodyId={bodyId}
      />
      <div id={bodyId} data-group-body={folded ? 'shut' : 'open'} hidden={folded}>
        {group?.match && (
          <p className={`${inset} text-[length:var(--fs-13)] text-[var(--muted)]`}>
            {whyListed(group.match, searched)}
            {group.context_total > 0 && (
              <>
                {' '}
                <Link className="focus-inset" to={`/directory/group/${group.id}`}>Show all {group.context_total}</Link>
              </>
            )}
          </p>
        )}
        {rows.length > 0 && (
          <div className={layout === 'cards' ? 'cr-cgrid' : 'cr-rows'} role="list" aria-labelledby={headingId}>
            {rows.map((office, i) => (i >= limit && !open.has(office.id) ? <StagedFace key={office.id} layout={layout} /> : (
              <BoxFace
                key={office.id}
                Face={Face}
                office={office}
                open={open.has(office.id)}
                built={built.has(office.id)}
                matchedIds={office.place ? matchedByPlace.get(office.place.id) ?? NO_IDS : NO_IDS}
                searched={searched}
                plans={plans}
                onToggle={onToggle}
                onCopy={onCopy}
              />
            )))}
          </div>
        )}
        {labelPlaces.length > 0 && (
          <ul className={`${MUTED} ${inset}`} data-label-places>
            {labelPlaces.map((p) => <LabelPlaceLine key={p.id} place={p} searched={searched} />)}
          </ul>
        )}
        {practiceMatches.length > 0 && (
          <ul className={`${MUTED} ${inset}`} data-practice-matches>
            {practiceMatches.map((m) => (
              <li key={m.id}>
                <b className="font-semibold text-[var(--ink)]">{m.name}</b>
                {m.match && <>: {whyListed(m.match, searched)}</>}
                {m.context_total > 0 && ` ${m.context_total} of its offices.`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
})

/**
 * "By group" in the compact look: each group as a sticky
 * band over its own offices -- rows (List) or small cards (Cards) -- and each
 * run of offices with no group under an "On their own" band. Keeps the
 * one facts join, tree context, Suggest gate and age sections.
 * Reads nothing else on load: no group, place, person or
 * office record until a person opens that office; what is read is
 * kept for the page. The open offices, folded groups and the records live
 * here, so switching Cards/List (only the `layout` prop) keeps them.
 */
/** Every office a page of entries draws, in order. */
const entryOfficeIds = (list: DirectoryEntry[]) =>
  list.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]).map((o) => o.id)

export default function CompactGroups({
  entries: page, searched, layout, filters, cacheScope = '', loaders = directoryApiLoaders,
  recordLoaders = defaultRecordLoaders, sectionOf, paged = false, className = '',
}: CompactGroupsProps): JSX.Element {
  const baseId = useId()
  // A new answer re-sorts in (resort.ts) -- the groups
  // drawn are the page's, a beat behind while the leaving offices slide out.
  const rootRef = useRef<HTMLDivElement>(null)
  const entries = useResort(page, entryOfficeIds, rootRef)
  const factsWanted = Boolean(filters) && entries.length > 0
  // The facts (insurance, Spanish, the place) land in a second read; the
  // rows take them in a background render, in slices, never as one long
  // frame redrawing every row at once (a 23 ms frame after a pick's results
  // arrive).
  const facts = useDeferredValue(useOfficeFacts(filters, factsWanted, cacheScope))
  const factsPending = factsWanted && facts === null
  const plans = filters?.insurances
  const tree = useMemo<TreeContextValue>(
    () => ({ searched, facts, factsPending, plans: plans ?? [], loaders, sectionOf }),
    [searched, facts, factsPending, plans, loaders, sectionOf],
  )
  const sections = useMemo(() => groupSections(entries, facts, sectionOf), [entries, facts, sectionOf])
  const { open, built, folded, othersOpen, toggle, toggleFold, toggleOthers } = useOpenState(entries)
  const othersFold = useMemo(() => ({ othersOpen, toggleOthers }), [othersOpen, toggleOthers])
  const cache = useRecordCache(recordLoaders, entries)
  // The boxes of each section, made once per page (and facts/age join): a
  // block keeps its identity across an open, a fold or a Cards/List switch,
  // so each GroupBox's memo holds and its rows are not made again.
  const blocksBySection = useMemo(() => sections.map((run) => groupLessRuns(run.rows)), [sections])
  // A long page (or a Cards/List switch) is drawn in stages, one per
  // frame, box by box in page order (a box's weight = its band's office count).
  const weights = useMemo(
    () => blocksBySection.map((blocks) => blocks.map((b) => (b.kind === 'group' ? groupBandCounts(b.entry) : pageRunCount(b.entries)).offices)),
    [blocksBySection],
  )
  const stageKey = useMemo(() => ({ layout, blocksBySection }), [layout, blocksBySection])
  const drawn = useStagedCount(weights.flat().reduce((a, b) => a + b, 0), stageKey, ...stageSize(layout))
  const limits = boxLimits(weights.flat(), drawn)

  const toastApi = useContext(ToastContext)
  const onCopy = useCallback<OnCopy>((label, value) => {
    const done = () => { toastApi?.toast({ intent: 'positive', title: `${label} copied` }); return true }
    const fail = () => { toastApi?.toast({ intent: 'negative', title: 'Couldn’t copy', body: 'Copying needs a secure connection.' }); return false }
    try {
      return navigator.clipboard.writeText(value).then(done, fail)
    } catch {
      return Promise.resolve(fail())
    }
  }, [toastApi])

  const container = (blocks: ResultBlock[], section: AgeSection | null, first: number): ReactNode => {
    const boxes = blocks.map((block, b) => (
      <GroupBox
        key={block.key}
        block={block}
        layout={layout}
        folded={folded.has(block.key)}
        open={open}
        built={built}
        onFold={toggleFold}
        onToggle={toggle}
        onCopy={onCopy}
        section={section}
        paged={paged}
        baseId={baseId}
        limit={limits[first + b]}
      />
    ))
    return layout === 'list' ? (
      <div className="panel cr-a cr-res">
        <div className="cr-tbl" data-plans={plans?.length ? '' : undefined}>
          <ColumnHeader people />
          {boxes}
        </div>
      </div>
    ) : (
      <div className="cr-b cr-res">{boxes}</div>
    )
  }

  return (
    <TreeContext.Provider value={tree}>
      {/* Who may suggest a change, read once for the whole list. */}
      <SuggestGate>
        <RecordCacheContext.Provider value={cache}>
          <OthersFoldContext.Provider value={othersFold}>
            <div ref={rootRef} className={`min-w-0 ${className}`} data-by-group>
              {sections.map((run, r) => {
                // This section's first box in the page-wide order of `limits`.
                const first = blocksBySection.slice(0, r).reduce((n, blocks) => n + blocks.length, 0)
                if (!run.section) return <Fragment key="plain">{container(blocksBySection[r], null, first)}</Fragment>
                const id = `${baseId}-s${r}`
                return (
                  <section key={run.section.key} aria-labelledby={id} className="grid gap-3.5">
                    <SectionHeader
                      section={run.section}
                      count={run.rows.length}
                      noun={['result', 'results']}
                      index={r + 1}
                      total={sections.length}
                      id={id}
                    />
                    <SectionContext.Provider value={run.section}>
                      {container(blocksBySection[r], run.section, first)}
                    </SectionContext.Provider>
                  </section>
                )
              })}
            </div>
          </OthersFoldContext.Provider>
        </RecordCacheContext.Provider>
      </SuggestGate>
    </TreeContext.Provider>
  )
}
