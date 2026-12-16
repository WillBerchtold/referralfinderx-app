import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface ListRowsProps<T> {
  rows: T[]
  keyOf: (row: T) => string | number
  /** The line that names the thing -- the same text the table's name column prints. */
  primary: (row: T) => ReactNode
  /**
   * The name line's whole text, shown on hover where the line is cut with
   * "..." (a name may stay one line with "..." only when the full text shows
   * on hover, and in the record on a phone).
   * Defaults to `primary`'s own text when that is a plain string or number;
   * pass it when `primary` is a node (a link around the name).
   */
  primaryTitle?: (row: T) => string | undefined
  /** One muted line beneath it, truncated. */
  secondary?: (row: T) => ReactNode
  /** `secondary`'s whole text on hover; defaults as `primaryTitle` does. */
  secondaryTitle?: (row: T) => string | undefined
  /** A second muted line -- who and when, where the table had those columns. */
  tertiary?: (row: T) => ReactNode
  /** `tertiary`'s whole text on hover; defaults as `primaryTitle` does. */
  tertiaryTitle?: (row: T) => string | undefined
  /** A StatusPill (compact) -- printed on the status line beneath the text. */
  status?: (row: T) => ReactNode
  /** Mono text at the right of the name line -- a date, a code, a count. */
  meta?: (row: T) => ReactNode
  /** Buttons for the row. A row with actions is a plain block, never a button (nothing interactive may nest). */
  actions?: (row: T) => ReactNode
  /** Makes the row one button; exclusive with `actions`. */
  onSelect?: (row: T) => void
  /**
   * Makes the row one link; exclusive with `onSelect` and `actions`.
   *
   * A row that opens a place rather than performing an action is a link, and
   * the difference is not pedantry: a link can be middle-clicked, copied and
   * sent to a colleague, and read by the browser's own history. Guides and
   * Job Aids is the case -- a chapter is a destination people share.
   * Undefined for a row with nowhere to go, which then reads as a plain block:
   * absent, never dead.
   */
  to?: (row: T) => string | undefined
  selectedKey?: string | number
  /** Content under the row, outside its button (Search's sites of an opened practice). */
  expanded?: (row: T) => ReactNode
  /** Whether a selectable row is currently opened (aria-expanded); undefined for rows that cannot open. */
  isExpanded?: (row: T) => boolean | undefined
  /** Names the list -- the caption the table carried. */
  ariaLabel: string
  /**
   * Classes for one row's own box, outside the button -- the slot conditional
   * emphasis goes in. Guides and Job Aids draws a hairline accent rule on the
   * leading edge of a row this edition changed, and the word beside it carries
   * the same meaning, so nothing rests on the color alone.
   *
   * Emphasis only: a row that says something different from its neighbors
   * says it here. Never spacing, never a second selection state -- the hover
   * surface is the only selection this species has.
   */
  rowClassName?: (row: T) => string
  className?: string
}

/** A line's own text, when it is plain text: the hover title it defaults to. */
function plainText(node: ReactNode): string | undefined {
  return typeof node === 'string' || typeof node === 'number' ? String(node) : undefined
}

/**
 * The narrow-width list every table page can fall back to: a name line, one
 * or two muted lines, a status, a tabular figure at the right, optional
 * actions or an expanded block -- hairline-divided rows that select as a whole
 * and read left to right. The name is the spec's office row name (search
 * `.orow .o-name`: 15 at 700); the lines under it are the app's byline role
 * and the figure its meta role (index.css: 12, muted, tabular).
 *
 * Rows are at least 44 tall by construction (two lines plus padding). A row
 * you can open takes the second surface on hover; the chosen row keeps the
 * accent's wash and a 3 green edge, exactly as the table's chosen row does.
 */
export default function ListRows<T>({
  rows, keyOf, primary, primaryTitle, secondary, secondaryTitle, tertiary, tertiaryTitle, status, meta, actions, onSelect, to,
  selectedKey, expanded, isExpanded, ariaLabel, rowClassName, className = '',
}: ListRowsProps<T>) {
  /* One set of classes for the selectable row, whether it is a button or a
     link: the two species must be indistinguishable to look at, or a list
     would read as two kinds of row. */
  const rowBox = (selected: boolean) =>
    'focus-inset block w-full rounded-[var(--ds-radius-m)] px-2.5 py-2.5 text-left ' +
    (selected
      ? 'bg-[var(--ds-color-accent-soft)] shadow-[inset_3px_0_0_var(--ds-color-accent)]'
      : 'hover:bg-[var(--ds-color-surface-2)]')
  return (
    <div role="list" aria-label={ariaLabel} className={`divide-y divide-[var(--ds-color-line)] ${className}`}>
      {rows.map((row) => {
        const key = keyOf(row)
        const selected = key === selectedKey
        const href = to?.(row)
        const name = primary(row)
        const second = secondary?.(row)
        const third = tertiary?.(row)
        // The meta figure only when the row has one: an empty span still
        // takes the row's gap.
        const metaValue = meta?.(row)
        const hasMeta = metaValue !== undefined && metaValue !== null && metaValue !== false && metaValue !== ''
        /* Each line stays one line, cut with "..." inside the row, and says
           its whole text on hover (title); a screen reader reads every word
           regardless. The actions wrap among themselves and never leave the
           row. */
        const body = (
          <>
            <div className="flex items-baseline gap-3">
              <span
                className="min-w-0 flex-1 truncate text-[length:var(--fs-15)] leading-[1.3] font-bold text-[var(--ds-color-ink)]"
                title={primaryTitle?.(row) ?? plainText(name)}
              >
                {name}
              </span>
              {hasMeta && <span className="meta shrink-0">{metaValue}</span>}
            </div>
            {secondary && <p className="byline mt-0.5 truncate" title={secondaryTitle?.(row) ?? plainText(second)}>{second}</p>}
            {tertiary && <p className="byline truncate" title={tertiaryTitle?.(row) ?? plainText(third)}>{third}</p>}
            {(status || actions) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {status && status(row)}
                {actions && <span className="ml-auto flex max-w-full min-w-0 flex-wrap items-center gap-2">{actions(row)}</span>}
              </div>
            )}
          </>
        )
        return (
          <div role="listitem" key={key} className={rowClassName?.(row)}>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(row)}
                aria-current={selected || undefined}
                aria-expanded={isExpanded?.(row)}
                className={rowBox(selected)}
              >
                {body}
              </button>
            ) : href ? (
              <Link to={href} aria-current={selected || undefined} className={rowBox(selected)}>
                {body}
              </Link>
            ) : (
              <div className="px-2.5 py-2.5">{body}</div>
            )}
            {expanded && expanded(row)}
          </div>
        )
      })}
    </div>
  )
}
