import { useMemo, useState } from 'react'
import type { OfficeSortKey } from '../../lib/types'
import { visibleColumnDefs, type ColumnDef, type ColumnKey } from '../../lib/columns'
import ColumnPicker from '../../components/ColumnPicker'
import Popover, { MenuItem } from '../../ui/Popover'
import Button from '../../ui/Button'

/**
 * The open record's id, as the page's selection store publishes it (Search's
 * `createSelectionStore`): each face subscribes, so opening a record re-renders
 * the two faces whose state flips and nothing else.
 */
export interface OfficeSelection {
  get: () => number | null
  subscribe: (onChange: () => void) => () => void
}

/** The Sort and Columns controls, which sit in the result line (`.rhead`)
 *  beside the count rather than on a row of their own. */
export interface EveryOfficeToolsProps {
  selectedColumns: ColumnKey[]
  onToggleColumn: (key: ColumnKey) => void
  activeInsurances: string[]
  sortKey: OfficeSortKey
  sortDir: 'asc' | 'desc'
  /** Search's `toggleSort`: a new key sorts ascending, the same key flips. */
  onSort: (key: OfficeSortKey) => void
}

/** The words a sort option reads. The name column sorts by the full name
 *  (group + office, the server's provider_name) while the faces show the
 *  short label, so its option says what the order is.
 *  Only the words: the key and the column's own label stay. */
const SORT_LABEL: Partial<Record<OfficeSortKey, string>> = { provider_name: 'Group, then office' }
const sortLabel = (c: ColumnDef & { sortKey: OfficeSortKey }) => SORT_LABEL[c.sortKey] ?? c.label

/** The sort control: the sortable fields a face shows, as a spec pop-over.
 *  Picking the current one flips its direction, as a header click did. */
function SortMenu({ columns, sortKey, sortDir, onSort }: {
  columns: readonly ColumnDef[]
  sortKey: OfficeSortKey
  sortDir: 'asc' | 'desc'
  onSort: (key: OfficeSortKey) => void
}) {
  const [open, setOpen] = useState(false)
  const options = columns.filter((c): c is ColumnDef & { sortKey: OfficeSortKey } => Boolean(c.sortKey))
  const current = options.find((c) => c.sortKey === sortKey)
  const currentLabel = current ? sortLabel(current) : SORT_LABEL.provider_name!
  if (options.length === 0) return null
  const dirWord = sortDir === 'asc' ? 'ascending' : 'descending'
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="start"
      ariaLabel="Sort offices"
      className="w-[18.75rem]"
      trigger={
        /* The same outlined small button as Columns beside it, so the two
           tools in the result line carry the same weight. */
        <Button
          size="sm"
          variant="secondary"
          iconEnd={sortDir === 'asc' ? 'arrow-up' : 'arrow-down'}
          aria-label={`Sorted by ${currentLabel.toLowerCase()}, ${dirWord}. Change sort`}
          onClick={() => setOpen((o) => !o)}
        >
          {/* A phone keeps the short "Sort" (the button's name still says
              the whole order), so Sort and Columns share one line. */}
          <span>Sort<span className="max-[47.5rem]:hidden">: {currentLabel}</span></span>
        </Button>
      }
    >
      <div className="pop-h">Sort by</div>
      {options.map((c) => {
        const on = c.sortKey === sortKey
        return (
          <MenuItem
            key={c.key}
            aria-pressed={on}
            className={on ? 'bg-[var(--accent-soft)]' : ''}
            count={on ? (sortDir === 'asc' ? 'A to Z ↑' : 'Z to A ↓') : undefined}
            onClick={() => { onSort(c.sortKey); if (!on) setOpen(false) }}
          >
            {sortLabel(c)}
          </MenuItem>
        )
      })}
    </Popover>
  )
}

/**
 * Sort and Columns, for the result line beside the count (the mock has no
 * row of its own for them). On a phone they stay on the count's line when
 * the three fit and wrap only when they don't. There each panel positions
 * against the result line itself (Search's count-and-tools wrapper, which is
 * `relative`) rather than its own button -- Sort's from the line's start,
 * Columns' from its end -- so neither panel can run past the screen's edge.
 */
export function EveryOfficeTools({
  selectedColumns, onToggleColumn, activeInsurances, sortKey, sortDir, onSort,
}: EveryOfficeToolsProps) {
  const columns = useMemo(
    () => visibleColumnDefs(selectedColumns, activeInsurances),
    [selectedColumns, activeInsurances],
  )
  return (
    <div className="flex flex-wrap items-center gap-2 max-[47.5rem]:[&>div]:static" data-every-office-tools data-tour="columns">
      <SortMenu columns={columns} sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
      <ColumnPicker selected={selectedColumns} onToggle={onToggleColumn} activeInsurances={activeInsurances} />
    </div>
  )
}
