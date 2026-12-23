import { Fragment, memo, useCallback, useId, useMemo, useRef, useSyncExternalStore } from 'react'
import type { ColumnDef } from '../../../lib/columns'
import type { ColumnKey } from '../../../lib/columns'
import { officeOfRow, type CompactOffice } from '../../../lib/compactResults'
import type { Office } from '../../../lib/types'
import { useToast } from '../../../ui/Toast'
import type { OfficeSelection } from '../EveryOfficeList'
import SectionHeader from '../SectionHeader'
import { agesRepeatSection, sectionRuns, type AgeSection, type SectionPlace } from '../sections'
import OfficeCard from './OfficeCard'
import OfficeDetails from './OfficeDetails'
import OfficeRow from './OfficeRow'
import { ColumnHeader, StagedFace } from './faceParts'
import { stageSize, useStagedCount } from './staging'
import { extraColumnsOf } from './officeDetailsData'
import { useResort } from './resort'
import {
  OthersFoldContext, RecordCacheContext, defaultRecordLoaders, useOpenState, useRecordCache, type RecordLoaders,
} from './listState'

export interface CompactOfficesProps {
  offices: Office[]
  /** = `SearchLayout` (lib/uiPrefs). */
  layout: 'cards' | 'list'
  selectedColumns: ColumnKey[]
  activeInsurances: string[]
  searched: string
  /** Search's selection store: the docked record's office gets `selected`. */
  selection: OfficeSelection
  sectionOf?: (o: Office) => AgeSection | null
  /** The whole list's sections, where these offices are one page of it: a heading then says its place and count there. */
  sections?: ReadonlyMap<string, SectionPlace>
  recordLoaders?: RecordLoaders
}

const noSection = (): AgeSection | null => null

/** One face, subscribed to the selection store on its own, so docking a
 *  record re-renders the two faces whose state flips and nothing else. Its
 *  open block is made here, on the first open, from props that do not move
 *  when another office opens -- so opening one office re-renders one face. */
const Face = memo(function Face({
  office, layout, open, built, onToggle, onCopy, selection, matchedIds, searched, plans, extraColumns,
}: {
  office: CompactOffice
  layout: 'cards' | 'list'
  open: boolean
  built: boolean
  onToggle: (id: number) => void
  onCopy: (label: 'Phone' | 'Fax', value: string) => void
  selection: OfficeSelection
  matchedIds: ReadonlySet<number>
  searched: string
  plans: string[]
  extraColumns: readonly ColumnDef[]
}) {
  const selected = useSyncExternalStore(selection.subscribe, () => selection.get() === office.id)
  // Built on the first open and kept (closed = hidden), so a second open
  // neither reads nor rebuilds.
  const details = useMemo(
    () => (built
      ? <OfficeDetails office={office} matchedIds={matchedIds} searched={searched} plans={plans} extraColumns={extraColumns} />
      : null),
    [built, office, matchedIds, searched, plans, extraColumns],
  )
  const Look = layout === 'cards' ? OfficeCard : OfficeRow
  return <Look office={office} open={open} onToggle={onToggle} onCopy={onCopy} details={details} selected={selected} plans={plans} />
})

/**
 * Every office, compact: one row (List) or card (Cards)
 * per office of this page, in the order it is given -- no bands; each says
 * its town then its group. An office opens in place like By group's: its
 * record is read on the first open, and its building's after that when it has
 * one, both kept for the page. The office name is a link to its record, which
 * Search's link capture docks beside the list. Sort and Columns stay in
 * `EveryOfficeTools`; with an age searched, or a plan picked, each section
 * keeps its header and its own container.
 */
const officeIds = (list: Office[]) => list.map((o) => o.id)

export default function CompactOffices({
  offices: page, layout, selectedColumns, activeInsurances, searched, selection, sectionOf, sections,
  recordLoaders = defaultRecordLoaders,
}: CompactOfficesProps) {
  const baseId = useId()
  // A new answer re-sorts in (resort.ts) -- the offices
  // drawn are the page's, a beat behind while the leaving ones slide out.
  const rootRef = useRef<HTMLDivElement>(null)
  const offices = useResort(page, officeIds, rootRef)
  const { toast } = useToast()
  const cache = useRecordCache(recordLoaders, offices)
  const { open, built, othersOpen, toggle, toggleOthers } = useOpenState(offices)
  const othersFold = useMemo(() => ({ othersOpen, toggleOthers }), [othersOpen, toggleOthers])

  const onCopy = useCallback((label: 'Phone' | 'Fax', value: string): Promise<boolean> => {
    const done = () => { toast({ intent: 'positive', title: `${label} copied` }); return true }
    const fail = () => { toast({ intent: 'negative', title: 'Couldn’t copy', body: 'Copying needs a secure connection.' }); return false }
    try {
      return navigator.clipboard.writeText(value).then(done, fail)
    } catch {
      return Promise.resolve(fail())
    }
  }, [toast])

  const extraColumns = useMemo(() => extraColumnsOf(selectedColumns, activeInsurances), [selectedColumns, activeInsurances])
  const matchedIds = useMemo(() => new Set(offices.map((o) => o.id)), [offices])

  /* Built once per page (and age query): opening an office changes only the
     open set, which reaches the faces as a boolean. */
  const runs = useMemo(() => sectionRuns(offices, sectionOf ?? noSection).map((run) => ({
    section: run.section,
    rows: run.rows.map((o) => officeOfRow(o, { agesRepeat: agesRepeatSection(o, run.section, run.section) })),
  })), [offices, sectionOf])

  // A long page (or a Cards/List switch) is drawn in stages, one per frame.
  const stageKey = useMemo(() => ({ layout, offices }), [layout, offices])
  const drawn = useStagedCount(offices.length, stageKey, ...stageSize(layout))
  const starts: number[] = []
  let at = 0
  for (const run of runs) {
    starts.push(at)
    at += run.rows.length
  }

  const list = (rows: CompactOffice[], start: number) => {
    const faces = rows.map((o, i) => (start + i >= drawn && !open.has(o.id) ? <StagedFace key={o.id} layout={layout} /> : (
      <Face
        key={o.id}
        office={o}
        layout={layout}
        open={open.has(o.id)}
        built={built.has(o.id)}
        onToggle={toggle}
        onCopy={onCopy}
        selection={selection}
        matchedIds={matchedIds}
        searched={searched}
        plans={activeInsurances}
        extraColumns={extraColumns}
      />
    )))
    // No group above these offices, so no group rail and no indent:
    // utilities over the port's `.cr-cgrid` border/indent and
    // `.cr-rows` inset rail -- compact.css sits in the components layer, so
    // they win; every other port style stays.
    return layout === 'cards' ? (
      <div className="cr-b cr-res">
        <div className="cr-cgrid ml-0 border-l-0 pl-0" role="list" aria-label="Offices matching the search">{faces}</div>
      </div>
    ) : (
      <div className="panel cr-a cr-res">
        <div className="cr-tbl" data-plans={activeInsurances.length ? '' : undefined}>
          <ColumnHeader people={false} />
          <div className="cr-rows shadow-none" role="list" aria-label="Offices matching the search">{faces}</div>
        </div>
      </div>
    )
  }

  return (
    <RecordCacheContext.Provider value={cache}>
      <OthersFoldContext.Provider value={othersFold}>
        <div ref={rootRef} className="min-w-0" data-every-office>
          {runs.map((run, r) => {
            // Read, not drawn: without it the names (h3) would come straight
            // after the page's h1, skipping a heading level.
            if (!run.section) {
              return (
                <Fragment key={`plain-${r}`}>
                  <h2 className="sr-only">Offices matching the search</h2>
                  {list(run.rows, starts[r])}
                </Fragment>
              )
            }
            const id = `${baseId}-s${r}`
            const whole = sections?.get(run.section.key)
            return (
              <section key={`${run.section.key}-${r}`} aria-labelledby={id} className="grid gap-3.5">
                <SectionHeader
                  section={run.section}
                  count={whole?.count ?? run.rows.length}
                  noun={['office', 'offices']}
                  index={whole?.index ?? r + 1}
                  total={whole ? sections!.size : runs.length}
                  first={r === 0}
                  id={id}
                />
                {list(run.rows, starts[r])}
              </section>
            )
          })}
        </div>
      </OthersFoldContext.Provider>
    </RecordCacheContext.Provider>
  )
}
