import Button from './Button'
import Select from './Select'

interface Props {
  offset: number
  pageSize: number
  total: number
  onOffsetChange: (offset: number) => void
  pageSizeOptions?: readonly number[]
  onPageSizeChange?: (pageSize: number) => void
  className?: string
  /**
   * What is being counted, in the plural, said after the total: "1-25 of 68
   * offices". The standard says the range in words. Omitted, the range ends at
   * the total, as it always has.
   */
  noun?: string
  /**
   * Draws page numbers between Previous and Next (1 2 3 ... 9, the page you
   * are on filled with ink). Off by default: most lists here page with the two
   * buttons alone.
   */
  numbered?: boolean
}

/** The page numbers to draw: the first, the last, and the pages beside the current
 *  one, with a gap (null) where numbers are left out. Never more than seven slots. */
function pageSlots(current: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const slots: (number | null)[] = [1]
  const from = Math.max(2, Math.min(current - 1, pages - 4))
  const to = Math.min(pages - 1, Math.max(current + 1, 5))
  if (from > 2) slots.push(null)
  for (let p = from; p <= to; p++) slots.push(p)
  if (to < pages - 1) slots.push(null)
  slots.push(pages)
  return slots
}

/**
 * The standard's pager (`.pager`): the range said in words with its figures in
 * full ink, Previous as an arrow with its label, Next with its word, and the
 * page numbers when asked for. Rows per page, when offered, sits at the other
 * end. The range is announced politely: paging swaps the rows in place with no
 * other announcement, so it is the only thing that tells a screen reader it
 * worked.
 */
export default function Pagination({
  offset,
  pageSize,
  total,
  onOffsetChange,
  pageSizeOptions,
  onPageSizeChange,
  className = '',
  noun,
  numbered = false,
}: Props) {
  const start = total === 0 ? 0 : Math.min(offset + 1, total)
  const end = Math.min(offset + pageSize, total)
  const atStart = offset <= 0
  const atEnd = offset + pageSize >= total
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(pages, Math.floor(Math.max(0, offset) / pageSize) + 1)

  return (
    <div className={`pager ${className}`}>
      {pageSizeOptions && onPageSizeChange ? (
        <label className="flex items-center gap-2 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-muted)]">
          Rows
          {/* Was the app's last raw <select>: it opened the browser's popup
              while every other dropdown opened the index card. */}
          <Select
            size="sm"
            className="num w-22"
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value))
              // A larger page can leave the current offset past the last row.
              onOffsetChange(0)
            }}
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </label>
      ) : null}

      {/* No empty leading span to push the controls right: with nothing before
          it (no Rows list, or nothing to page through) the controls take the
          right edge themselves, and an empty box adds no gap or wrapped line. */}
      <div className="pg-ctl ml-auto">
        <p aria-live="polite" className="of">
          {total === 0 ? (
            /* Never just "No results": the range in words, as for any other
               total ("0 offices"). */
            <>
              <b>0</b> {noun ?? 'results'}
            </>
          ) : (
            <>
              <b>
                {start.toLocaleString()}&ndash;{end.toLocaleString()}
              </b>{' '}
              of <b>{total.toLocaleString()}</b>
              {noun ? ` ${noun}` : ''}
            </>
          )}
        </p>
        <Button
          size="sm"
          iconOnly
          icon="chevron-left"
          aria-label="Previous page"
          disabled={atStart}
          onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
        />
        {numbered && pages > 1 && (
          <span className="nums">
            {pageSlots(current, pages).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} className="pg-n gap" aria-hidden="true">
                  &hellip;
                </span>
              ) : (
                <Button
                  key={p}
                  size="sm"
                  variant="ghost"
                  className="pg-n"
                  aria-label={`Page ${p}`}
                  aria-current={p === current ? 'page' : undefined}
                  onClick={() => onOffsetChange((p - 1) * pageSize)}
                >
                  {p.toLocaleString()}
                </Button>
              ),
            )}
          </span>
        )}
        <Button
          size="sm"
          iconEnd="chevron-right"
          aria-label="Next page"
          disabled={atEnd}
          onClick={() => onOffsetChange(offset + pageSize)}
        >
          Next
        </Button>
      </div>
    </div>
  )
}
