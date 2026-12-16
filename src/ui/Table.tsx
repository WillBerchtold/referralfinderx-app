import { useLayoutEffect, useRef } from 'react'
import type {
  HTMLAttributes,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  RefObject,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react'
import CutValue from './CutValue'
import Icon from './Icon'

type Align = 'left' | 'right'

const ALIGN: Record<Align, string> = {
  left: 'text-left',
  right: 'text-right',
}

interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /**
   * Required, and hidden with `sr-only`. A table is the one landmark a screen
   * reader user lands inside with no idea what it holds; all four tables in the
   * app today announce nothing but "table, 9 columns".
   */
  caption: string
  containerClassName?: string
}

/**
 * Under 760 wide -- measured on the table's own box, so a table in a drawer or
 * a narrow column turns too -- every table becomes a list of cards: one card
 * per row (an index card: a corner of 6, the surface fill inside
 * the strong line, 12 in), and inside it one line per cell,
 * the column's name on the left and the value on the right. The first cell is
 * the card's title and carries no name. Sortable columns stay as a wrapping
 * row of sort buttons above the cards; the other headers go, because every
 * card now names its own values. A table with no sortable column loses its
 * whole header row, which would otherwise stay as an empty strip. Empty and
 * decorative cells drop out.
 *
 * All of it is class-driven from here, so every table in the app gets it
 * without its page changing; the column names come from the header cells
 * (see useCellLabels). No width floor and no scroll box of its own at any
 * width: nothing here scrolls sideways.
 */
const AS_CARDS =
  '@max-[47.5rem]:block ' +
  '@max-[47.5rem]:[&>thead]:static @max-[47.5rem]:[&>thead]:block ' +
  '@max-[47.5rem]:[&>thead>tr]:flex @max-[47.5rem]:[&>thead>tr]:flex-wrap @max-[47.5rem]:[&>thead>tr]:gap-2 ' +
  '@max-[47.5rem]:[&>thead>tr>th]:block @max-[47.5rem]:[&>thead>tr>th]:!w-auto @max-[47.5rem]:[&>thead>tr>th]:border-0 ' +
  '@max-[47.5rem]:[&>thead>tr>th]:bg-transparent @max-[47.5rem]:[&>thead>tr>th]:pb-2.5 ' +
  '@max-[47.5rem]:[&>thead>tr>th:not([aria-sort])]:hidden ' +
  '@max-[47.5rem]:[&>thead:not(:has(th[aria-sort]))]:!hidden ' +
  '@max-[47.5rem]:[&>tbody]:grid @max-[47.5rem]:[&>tbody]:gap-2 ' +
  '@max-[47.5rem]:[&>tbody>tr]:grid @max-[47.5rem]:[&>tbody>tr]:h-auto @max-[47.5rem]:[&>tbody>tr]:gap-1 ' +
  '@max-[47.5rem]:[&>tbody>tr]:rounded-[var(--ds-radius-m)] @max-[47.5rem]:[&>tbody>tr]:border ' +
  '@max-[47.5rem]:[&>tbody>tr]:border-[var(--ds-color-line-2)] @max-[47.5rem]:[&>tbody>tr]:bg-[var(--ds-color-surface)] ' +
  '@max-[47.5rem]:[&>tbody>tr]:p-3 ' +
  '@max-[47.5rem]:[&>tbody>tr[aria-selected=true]]:bg-[var(--ds-color-accent-soft)] ' +
  '@max-[47.5rem]:[&>tbody>tr[aria-selected=true]]:border-[color-mix(in_srgb,var(--ds-color-accent)_45%,transparent)] ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:flex @max-[47.5rem]:[&>tbody>tr>td]:min-w-0 @max-[47.5rem]:[&>tbody>tr>td]:items-baseline ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:justify-between @max-[47.5rem]:[&>tbody>tr>td]:gap-3 ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:border-0 @max-[47.5rem]:[&>tbody>tr>td]:p-0 ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:overflow-visible @max-[47.5rem]:[&>tbody>tr>td]:whitespace-normal ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:break-words @max-[47.5rem]:[&>tbody>tr>td]:text-right ' +
  '@max-[47.5rem]:[&>tbody>tr>td:empty]:hidden @max-[47.5rem]:[&>tbody>tr>td[aria-hidden=true]]:hidden ' +
  '@max-[47.5rem]:[&>tbody>tr>td[data-label]]:before:content-[attr(data-label)] ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:before:shrink-0 @max-[47.5rem]:[&>tbody>tr>td]:before:text-left ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:before:text-[length:var(--fs-12)] @max-[47.5rem]:[&>tbody>tr>td]:before:font-semibold ' +
  '@max-[47.5rem]:[&>tbody>tr>td]:before:text-[var(--ds-color-muted)] ' +
  '@max-[47.5rem]:[&>tbody>tr>td:first-child]:text-left @max-[47.5rem]:[&>tbody>tr>td:first-child]:font-bold ' +
  '@max-[47.5rem]:[&>tbody>tr>td:first-child]:text-[length:var(--fs-15)] ' +
  '@max-[47.5rem]:[&>tbody>tr>td:first-child]:before:hidden'

/** The desktop frame: the page's ground inside the strong line, a corner of 6.
 *  It goes when the rows become cards of their own. */
const FRAME =
  'rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-sheet)] ' +
  '@max-[47.5rem]:rounded-none @max-[47.5rem]:border-0 @max-[47.5rem]:bg-transparent'

/**
 * Names every body cell after its column, as `data-label`, so the card layout
 * can print "Town  Madison" with no change to any page. Read from the header
 * row after each render, and again whenever rows are added or replaced (a
 * MutationObserver, batched to one pass per frame), counting colSpan so a
 * cell lands under the right header. A cell spanning columns gets no name.
 * The attribute is not one React owns, so React never overwrites it.
 */
function useCellLabels(table: RefObject<HTMLTableElement | null>) {
  useLayoutEffect(() => {
    const el = table.current
    if (!el) return
    let frame = 0
    const label = () => {
      frame = 0
      const head = el.tHead?.rows[0]
      const names: string[] = []
      if (head) {
        for (const cell of Array.from(head.cells)) {
          const name = (cell.textContent ?? '').trim()
          for (let i = 0; i < Math.max(1, cell.colSpan); i++) names.push(name)
        }
      }
      for (const body of Array.from(el.tBodies)) {
        for (const row of Array.from(body.rows)) {
          let col = 0
          for (const cell of Array.from(row.cells)) {
            const name = cell.colSpan > 1 ? '' : names[col] ?? ''
            if (name) {
              if (cell.getAttribute('data-label') !== name) cell.setAttribute('data-label', name)
            } else if (cell.hasAttribute('data-label')) {
              cell.removeAttribute('data-label')
            }
            col += Math.max(1, cell.colSpan)
          }
        }
      }
    }
    label()
    if (typeof MutationObserver === 'undefined') return
    const watch = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(label)
    })
    watch.observe(el, { childList: true, subtree: true, characterData: true })
    return () => {
      watch.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [table])
}

/**
 * `border-separate` rather than the usual `border-collapse`: a collapsed table
 * hands its cell borders to the table itself, so the borders of a `position:
 * sticky` header scroll away from the header. Every rule below therefore lives
 * on a cell, not on the row or row-group.
 *
 * The frame draws the edge and nothing else -- no overflow of its own, so the
 * sticky header sticks against `main`, which is the app's only scroll
 * container. A table boxed in a scroll region of its own gives the page two
 * scrollbars and a header that holds still against the wrong edge.
 *
 * `table-fixed` because these columns are declared, not discovered: the widths
 * come from the header cells (TH's `width`), and the one column left unsized
 * takes whatever the others leave, ending long values in an ellipsis. There is
 * no width floor: where a table would be crushed it has already become cards.
 */
export function Table({ caption, className = '', containerClassName = '', children, ...props }: TableProps) {
  const ref = useRef<HTMLTableElement>(null)
  useCellLabels(ref)
  return (
    <div className={`@container ${containerClassName}`}>
      <div className={FRAME}>
        <table
          ref={ref}
          className={`w-full table-fixed border-separate border-spacing-0 ${AS_CARDS} ${className}`}
          {...props}
        >
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </div>
  )
}

export function THead({ className = '', children, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    /* One rule under the header, in the strong line (the ledger
       head), drawn on the cells so it stays with them when the sticky header
       floats over scrolled rows; the outer header cells follow the frame's
       corners (the frame's 6, less its 1 edge). */
    <thead
      className={
        'sticky top-0 z-[1] ' +
        '[&>tr>th]:border-b [&>tr>th]:border-b-[var(--ds-color-line-2)] ' +
        '[&>tr>th:first-child]:rounded-tl-[calc(var(--ds-radius-m)-1px)] [&>tr>th:last-child]:rounded-tr-[calc(var(--ds-radius-m)-1px)] ' +
        className
      }
      {...props}
    >
      {children}
    </thead>
  )
}

export function TBody({ className = '', children, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    /* The last row's rule would sit directly on the container border. */
    <tbody className={`[&>tr:last-child>td]:border-b-0 ${className}`} {...props}>
      {children}
    </tbody>
  )
}

interface THProps extends ThHTMLAttributes<HTMLTableCellElement> {
  /** `right` is for numeric columns, so digits line up with the values below. */
  align?: Align
  /** This column's width in the fixed grid. Left off the one column that is
   *  meant to take whatever the others leave. */
  width?: string
}

/* The ledger head: 13 at 600 in the muted ink, sentence case, on the
   page's ground (opaque, because the header sticks over scrolled rows). */
const HEAD_TEXT = 'text-[length:var(--fs-13)] leading-[1.25] font-semibold'

const TH_BASE =
  `${HEAD_TEXT} text-[var(--ds-color-muted)] h-10 px-[var(--cell-pad-x)] bg-[var(--ds-color-sheet)] ` +
  'whitespace-nowrap overflow-hidden text-ellipsis'

export function TH({ align = 'left', scope = 'col', className = '', width, style, children, ...props }: THProps) {
  return (
    <th
      scope={scope}
      className={`${TH_BASE} ${ALIGN[align]} ${className}`}
      style={width ? { width, ...style } : style}
      {...props}
    >
      {children}
    </th>
  )
}

interface SortableTHProps extends Omit<ThHTMLAttributes<HTMLTableCellElement>, 'onClick'> {
  sorted: 'asc' | 'desc' | false
  onSort: () => void
  align?: Align
  /** See TH's `width` -- the same column, sorted. */
  width?: string
  children: ReactNode
}

/**
 * `aria-sort` is not optional decoration: the chevron is the only sort cue a
 * sighted user gets, and a screen reader never sees it. Without the attribute a
 * sorted column is indistinguishable from an unsorted one.
 */
export function SortableTH({
  sorted,
  onSort,
  align = 'left',
  scope = 'col',
  className = '',
  width,
  style,
  children,
  ...props
}: SortableTHProps) {
  return (
    <th
      scope={scope}
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}
      className={`group p-0 bg-[var(--ds-color-sheet)] whitespace-nowrap overflow-hidden ${className}`}
      style={width ? { width, ...style } : style}
      {...props}
    >
      <button
        type="button"
        onClick={onSort}
        className={
          `${HEAD_TEXT} focus-inset flex w-full items-center gap-1 h-10 px-[var(--cell-pad-x)] rounded-[inherit] ` +
          'hover:bg-[var(--ds-color-surface-2)] ' +
          '@max-[47.5rem]:h-8 @max-[47.5rem]:rounded-[var(--ds-radius-m)] @max-[47.5rem]:border ' +
          '@max-[47.5rem]:border-[var(--ds-color-line-2)] @max-[47.5rem]:px-3 ' +
          /* The sorted column's header prints in full ink. */
          (sorted ? 'text-[var(--ds-color-ink)] ' : 'text-[var(--ds-color-muted)] ') +
          (align === 'right' ? 'justify-end' : 'justify-start')
        }
      >
        <span className="truncate">{children}</span>
        {sorted ? (
          <Icon
            name={sorted === 'asc' ? 'chevron-up' : 'chevron-down'}
            size="sm"
            className="text-[var(--ds-color-ink)]"
          />
        ) : (
          /* Hinted only on approach -- a chevron on every column reads as noise
             and competes with the one that means "this is the sort". */
          <Icon
            name="chevrons-up-down"
            size="sm"
            className="text-[var(--ds-color-muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          />
        )}
      </button>
    </th>
  )
}

interface TRProps extends HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean
  /** Passing this makes the row a real click *and keyboard* target. */
  onSelect?: () => void
  disabled?: boolean
  /**
   * Row height: `directory` (the default) renders `--row-h` exactly as every
   * existing caller already gets it; `queue` renders the shorter
   * `--row-queue` for a list whose rows carry one line rather than a
   * directory row's two.
   */
  rowHeight?: 'directory' | 'queue'
}

const ROW_HEIGHT: Record<'directory' | 'queue', string> = {
  directory: 'h-[var(--row-h)]',
  queue: 'h-[var(--row-queue)]',
}

const TR_BASE =
  '[&>td]:border-b [&>td]:border-b-[var(--ds-color-line)]'

/**
 * Every state below is a class, never a `style` -- an inline `style.background`
 * outranks any `:hover` rule, which is the reason the results table currently
 * has no hover feedback at all.
 */
export function TR({
  selected = false,
  onSelect,
  disabled = false,
  rowHeight = 'directory',
  className = '',
  children,
  onClick,
  onKeyDown,
  ...props
}: TRProps) {
  const interactive = Boolean(onSelect) && !disabled

  const handleClick = (e: MouseEvent<HTMLTableRowElement>) => {
    onClick?.(e)
    if (interactive && !e.defaultPrevented) onSelect?.()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTableRowElement>) => {
    onKeyDown?.(e)
    if (!interactive || e.defaultPrevented) return
    if (e.key === 'Enter' || e.key === ' ') {
      // Space on a non-button scrolls the page; the row has to claim it.
      e.preventDefault()
      onSelect?.()
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // Arrowing moves focus between rows; it must never open a record.
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling'
      let el = e.currentTarget[step]
      while (el && !(el instanceof HTMLTableRowElement && el.hasAttribute('tabindex'))) {
        el = el[step]
      }
      el?.focus()
    }
  }

  /* The chosen row takes the accent's wash and a 3 green edge at its start
     (the standard's selected row) and keeps both for as long as its record is
     open; a row you can open takes the second surface on hover. */
  const state = selected
    ? 'bg-[var(--ds-color-accent-soft)] [&>td:first-child]:shadow-[inset_3px_0_0_var(--ds-color-accent)] @max-[47.5rem]:[&>td:first-child]:shadow-none'
    : interactive
      ? 'hover:bg-[var(--ds-color-surface-2)]'
      : ''

  return (
    <tr
      role={onSelect ? 'row' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-selected={onSelect ? selected : undefined}
      aria-disabled={disabled || undefined}
      onClick={interactive ? handleClick : onClick}
      onKeyDown={interactive ? handleKeyDown : onKeyDown}
      className={
        `${TR_BASE} ${ROW_HEIGHT[rowHeight]} ${state} ` +
        (interactive ? 'focus-inset cursor-pointer ' : '') +
        (disabled ? 'opacity-45 ' : '') +
        className
      }
      {...props}
    >
      {children}
    </tr>
  )
}

interface TDProps extends TdHTMLAttributes<HTMLTableCellElement> {
  align?: Align
  /** Tabular figures + right alignment, so columns of digits stay comparable. */
  numeric?: boolean
  /**
   * A comma list given as a string ("Cardiology, Interventional Cardiology,
   * Cardiac Electrophysiology") prints in its clean short form ("Cardiology
   * +2"), cut at a whole word if even that is too wide. The whole list stays
   * on hover and for screen readers. A specialty is never cut
   * mid-word, and never ends in a bare ellipsis.
   */
  list?: boolean
}

/* No vertical padding on a cell, so a directory row is exactly the density's
   row (40, or 36 compact) rather than that plus whatever the cells add. One
   line per cell, clipped with an ellipsis: the town goes first (the
   standard's results rule). The first cell is the name, and the name shows in
   full: it wraps to a second line (the row grows to fit it) and is never
   clipped. As a card, every cell wraps. */
const TD_BASE =
  'px-[var(--cell-pad-x)] py-0 align-middle whitespace-nowrap overflow-hidden text-ellipsis ' +
  'first:whitespace-normal first:overflow-visible first:break-words first:py-1.5 ' +
  'text-[length:var(--font-size-cell)] text-[var(--ds-color-ink)]'

/** "A, B, C" -> "A +2". One or none stays as it is. */
function shortList(text: string): string {
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean)
  return parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : text
}

export function TD({
  align = 'left',
  numeric = false,
  list = false,
  className = '',
  title,
  children,
  ...props
}: TDProps) {
  const text = typeof children === 'string' ? children : undefined
  const asList = list && text !== undefined && shortList(text) !== text
  return (
    <td
      className={`${TD_BASE} ${numeric ? 'numeric text-right' : ALIGN[align]} ${className}`}
      // A cut cell says its whole value on hover.
      title={title ?? text}
      {...props}
    >
      {asList ? (
        <>
          <span className="sr-only">{text}</span>
          <span aria-hidden="true" className="block">
            <CutValue text={shortList(text)} title={title ?? text} />
          </span>
        </>
      ) : (
        children
      )}
    </td>
  )
}

export default Table
