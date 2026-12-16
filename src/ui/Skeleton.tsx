/* Loading is blank ledger lines (the standard's `.ghostrow`, in
   src/styles/lists.css): rows ruled on hairlines with nothing written on them
   yet. Each slot keeps the height the real row will have, so nothing moves
   when the data arrives. The only movement is a slow breathe of opacity -- no
   shimmer band sweeping across. Reduced motion stops it (base.css), and the
   lines stand still. */

interface Props {
  width?: number | string
  height?: number | string
  className?: string
  /** Render a stack of ledger rows instead of one line, for a list or a block of text. */
  rows?: number
  /** The height of one ledger row: the height the real row will have. Defaults to
   *  the standard's ghost row, `--ds-size-row` (40). */
  rowHeight?: number | string
  /**
   * False for a small in-line placeholder that fills in beside content
   * already shown (an answer still being read): it does not mark the page
   * as loading (`data-skeleton`, which the tour waits on).
   */
  pageLoad?: boolean
}

/** A number is a count of rem sixteenths -- a pixel at the default zoom -- so
 *  a numeric size scales with the zoom setting like every other length. */
const len = (value: number | string) => (typeof value === 'number' ? `${value / 16}rem` : value)

/** How long the line on each row runs, in turn, so the rows read as different
 *  names rather than one repeated bar. Fixed, so it never shifts between renders. */
const NAME_WIDTHS = ['46%', '34%', '54%', '28%', '40%']

/**
 * Placeholders are hidden from assistive tech: a screen reader gets nothing
 * useful from "loading shape", and the region it fills should announce its real
 * content once that arrives.
 */
export default function Skeleton({
  width = '100%',
  height = '1rem',
  className = '',
  rows,
  rowHeight = 'var(--ds-size-row)',
  pageLoad = true,
}: Props) {
  if (rows && rows > 1) {
    return (
      <div aria-hidden="true" className={`skel-rows ${className}`} style={{ width: len(width) }}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skel-row" style={{ height: len(rowHeight) }} data-skeleton={pageLoad ? '' : undefined}>
            <div className="skel-grid">
              <i className="skel-mark" />
              <span className="skel-name">
                <i className="skel-line" style={{ width: NAME_WIDTHS[i % NAME_WIDTHS.length] }} />
                <span className="skel-lead" />
              </span>
              <i className="skel-line skel-end" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div aria-hidden="true" className={className}>
      <div className="skel" style={{ width: len(width), height: len(height) }} data-skeleton={pageLoad ? '' : undefined} />
    </div>
  )
}
