import { cloneElement, createContext, memo, startTransition, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import Popover from '../ui/Popover'
import ActionRow from '../ui/ActionRow'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import CutValue from '../ui/CutValue'
import PickerSheet from './PickerSheet'
import { PICK_SEARCH, pickListClass, useInSheet } from './pickerSheetContext'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../ui/controlStyles'
import type { FilterClause, SentenceField } from './FilterChips'

/*
 * The search's filters: the design standard's intake form (Referral desk,
 * `.rd-form`). One box, 6 corners and
 * the 1.5 form edge, its cells on hairlines: the name first when the page
 * gives one (`lead`), then each field -- label on top, the value under it,
 * a chevron at the right; a chosen value is bold after a green tick, with a
 * small clear button in the chevron's place. Under the cells, one row of
 * plain outline checkboxes (`toggles`) with Clear all at its end, and the
 * page's actions after it. Every value lives in compact.css (`.ff-*`):
 *   1280 and up   one row of cells (the name, Specialty, Tags, Insurance,
 *                 Town or county, Patient's age; Tags beside Specialty)
 *   under 860     three a row (a 1024 screen)
 *   under 520     two a row; the name, and a chosen value, take the whole
 *                 row, and the checkboxes stack one to a line (a phone)
 * The hover tone is a layer that appears with no transition; nothing but
 * transform and opacity ever moves.
 */

/** The pop-over's width, from shell.css `.pop`. */
export const POP_WIDTH = 'w-[max(100%,18.75rem)] max-w-[min(22.5rem,calc(100vw-2rem))]'

/**
 * The Tags picker's width,
 * for that field only. Capped like every panel at the viewport less 16 each
 * side; `Popover` shifts it left when its segment sits near the right edge,
 * so it keeps inside the viewport on a 390 phone.
 */
export const WIDE_POP_WIDTH = 'w-[22.5rem] max-w-[calc(100vw-2rem)]'

/**
 * On a phone every cell of the form opens its picker as the bottom sheet
 * (`PickerSheet`) instead of the pop-over below the cell. The
 * form says so once (`FiltersSection sheet`); each segment, the page's own
 * ones (the Patient's age) included, reads it here.
 */
const PhoneSheetContext = createContext(false)


interface SegmentProps {
  /** A stable hook for scripts and tests: `data-filter="specialty"`. */
  id: string
  label: string
  icon?: ReactNode
  /** What the segment reads: the value, or "Any". */
  value: string
  /** What the segment shows instead of `value`: a shorter form where the
   *  full one would not fit beside the clear button, or a field's own
   *  `valueNode`. Its name still reads `value`. */
  shown?: ReactNode
  /** True once something is chosen: the value in full ink, the glyph in the accent. */
  set: boolean
  /** `end` for a segment near the right edge (`.pop.right`). */
  align?: 'start' | 'end'
  /** The picker's own content; `close` shuts it. Rendered only while open. */
  children: (close: () => void) => ReactNode
  /**
   * Clears this one filter, as its picker's "Any" or Clear does. With it, a
   * set segment shows a round clear button at its right edge ("Clear
   * Specialty"), so a filter comes off in one click without opening it.
   */
  onClear?: () => void
  /**
   * A wide pop-over (`WIDE_POP_WIDTH`) for this field only. Every panel,
   * wide or not, is kept inside the viewport by Popover's clamp.
   */
  wide?: boolean
  /** In a phone sheet, size the sheet to the picker (a short one: the
   *  Patient's age) rather than the list sheet's fixed height. */
  sheetFit?: boolean
}

/**
 * One segment of the filter bar and the picker it opens. The segment is a
 * button whose name is its label and value ("Specialty, Cardiology"); the
 * picker is the app's pop-over, so Escape, an outside click and focus return
 * behave as every other one does.
 */
export function FilterSegment({ id, label, value, shown, set, align = 'start', children, onClear, wide = false, sheetFit = false }: SegmentProps) {
  const sheet = useContext(PhoneSheetContext)
  const [open, setOpen] = useState(false)
  const segRef = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)
  /* A wide panel (22.5rem) that would run past the filter bar's right edge
     opens to the left instead, its right edge on the segment's: it stays
     inside the bar's box at every desktop width. */
  const [fitAlign, setFitAlign] = useState<'start' | 'end' | null>(null)
  const measureAlign = () => {
    const seg = segRef.current
    const bar = seg?.closest('.ff-cells')
    if (!wide || !seg || !bar) return
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const panel = Math.min(22.5 * rootPx, window.innerWidth - 32)
    const s = seg.getBoundingClientRect()
    const b = bar.getBoundingClientRect()
    // Only when it fits that way round; otherwise Popover's own clamp keeps it on screen.
    setFitAlign(s.left + panel > b.right && s.right - panel >= b.left ? 'end' : 'start')
  }
  const clearable = set && onClear !== undefined
  /* A panel near the right edge running past a 390 screen is kept
     by `Popover`'s own clamp, which holds every ordinary panel 16 in from
     BOTH edges. The segment must not shift the panel too (say, by a negative
     margin measured before Popover's shift has painted): the two add up and
     throw the Tags and Town or county pickers off the LEFT edge on a phone
     (-156 and -40 px at 390). One clamp, in Popover. */
  /* Focus goes to the segment first, so it has somewhere to be when the
     clear button leaves; the clear itself reaches the page as a transition,
     as a pick in the picker does. */
  const clear = () => {
    segRef.current?.focus()
    setOpen(false)
    if (onClear) startTransition(onClear)
  }
  const trigger = (
    <button
      ref={segRef}
      type="button"
      data-seg
      className={`ff-seg focus-inset${clearable ? ' ff-clearable' : ''}`}
      aria-label={`${label}, ${value}`}
      onClick={() => { if (!open) measureAlign(); setOpen((o) => !o) }}
    >
      {/* The label stays visible above the value; one line where there is
          hover to read it whole, wrapping on a phone. `icon` is the
          page's glyph for the field; the intake form draws none. */}
      <span className="ff-l" title={label}>{label}</span>
      <span className="ff-v" title={value}>
        {set && <TickMark />}
        <span className="ff-vt">{shown ?? value}</span>
      </span>
      {!clearable && <ChevronMark />}
    </button>
  )
  return (
    <div
      className="ff-cell"
      data-filter={id}
      data-tour={`filter-${id}`}
      data-set={set || undefined}
      data-open={open || undefined}
    >
      {sheet ? (
        /* A phone: the same button opens the bottom sheet (the wrapper is
           the pop-over's own, so the cell keeps one box). */
        <div className="relative inline-flex">
          {cloneElement(trigger, { 'aria-expanded': open, 'aria-haspopup': 'dialog' })}
          {open && (
            <PickerSheet label={label} onClose={close} returnFocus={segRef} tour={`filter-${id}`} fit={sheetFit}>
              {children(close)}
            </PickerSheet>
          )}
        </div>
      ) : (
        <Popover
          open={open}
          onClose={close}
          align={fitAlign ?? align}
          ariaLabel={label}
          className={wide ? WIDE_POP_WIDTH : POP_WIDTH}
          trigger={trigger}
        >
          {open && children(close)}
        </Popover>
      )}
      {clearable && (
        <button type="button" data-filter-clear className="ff-x focus-inset" aria-label={`Clear ${label}`} onClick={clear}>
          <Icon name="x" size="sm" />
        </button>
      )}
    </div>
  )
}

/** The chosen value's green tick (`.tick`). */
function TickMark() {
  return (
    <span className="ff-tick" aria-hidden="true">
      <svg className="ico" viewBox="0 0 24 24" focusable="false"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    </span>
  )
}

/** A cell's chevron (`.dd`): its picker opens below it. */
function ChevronMark() {
  return (
    <svg className="ico ff-dd" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
    </svg>
  )
}

/** The check a picker row carries; hidden, not removed, when unchosen, so
 *  every row's text starts at the same edge. */
export function OptCheck({ on }: { on: boolean }) {
  return (
    <svg
      className={`ico !size-4 ![stroke-width:2.4] shrink-0 text-[var(--accent)] ${on ? '' : 'invisible'}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

/** Rows drawn at once. A catalogue of 200 specialties would otherwise build
 *  200 rows in the click's frame; typing narrows the rest. Exported: the Tags
 *  picker draws its rows the same way. */
export const VISIBLE_LIMIT = 50
/** Rows drawn per frame while a picker opens, after the opening frame: the
 *  rest follow ten a frame, so opening a picker never costs a long frame.
 *  Exported with `VISIBLE_LIMIT`. */
export const ROWS_PER_FRAME = 10
/** Rows the opening frame draws: the pop-over list's visible height (its
 *  20rem cap over 40-tall rows), the "Any" row among them. The rows under
 *  the fold follow at ROWS_PER_FRAME a frame. Ten option rows plus "Any"
 *  would draw three rows nobody can see in the click's own frame, the
 *  heaviest of the open. */
export const ROWS_IN_VIEW = 8

interface PickerProps {
  field: SentenceField
  close: () => void
}

/**
 * A segment's picker: the `.pop-search` box, then one `.opt` row per
 * choice with its check, then (with a hint) the `.clear-row`. A one-value
 * field closes on a pick; a several-value field stays open for the next.
 */
function FieldPicker({ field, close }: PickerProps) {
  const inSheet = useInSheet()
  const hintBase = useId()
  const [query, setQuery] = useState('')
  const [drawn, setDrawn] = useState(field.any ? ROWS_IN_VIEW - 1 : ROWS_IN_VIEW)
  const multiple = field.operators.some((o) => o.multiple)
  /* A one-pick field in a phone sheet runs its rows from the sheet's 16 inset,
     with no empty check slot before them. */
  const flat = inSheet && !multiple
  const all = useMemo(
    () => field.options.map((o) => (typeof o === 'string' ? { value: o } : o)),
    [field.options],
  )
  const meantBy = field.meant
  const { shown, hidden } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pool = q ? all.filter((o) => (o.label ?? o.value).toLowerCase().includes(q)) : all
    // What the words mean under another name follows: "counselor", "diabetes", "BCBS".
    const meant = q && meantBy ? meantBy(q).flatMap(({ value, why }) => {
      const option = all.find((o) => o.value === value)
      if (!option || pool.includes(option)) return []
      return [why ? { ...option, hint: option.hint ? `${why}. ${option.hint}` : why } : option]
    }) : []
    const found = [...pool, ...meant]
    return { shown: found.slice(0, VISIBLE_LIMIT), hidden: Math.max(0, found.length - VISIBLE_LIMIT) }
  }, [all, query, meantBy])
  /* Settled once every shown row is drawn: a short list (the 16 of By group)
     stops after its second frame instead of redrawing the picker three more
     times on the way to 50. */
  const settled = drawn >= shown.length
  useEffect(() => {
    if (settled) return undefined
    const id = requestAnimationFrame(() => setDrawn((n) => n + ROWS_PER_FRAME))
    return () => cancelAnimationFrame(id)
  }, [drawn, settled])
  const chosen = new Set(field.values)

  /* A choice that closes the picker: the picker shuts in the click's own
     frame, and the new value reaches the page as a transition, so the search
     it starts renders in slices. Applied at once, the whole Search page
     re-renders inside the click (29 ms in development) and the picker's
     close drops a frame. onChange is still called before this returns. */
  const choose = (values: string[]) => {
    close()
    startTransition(() => field.onChange(values))
  }

  const pick = (value: string) => {
    if (!multiple) {
      choose(chosen.has(value) ? [] : [value])
      return
    }
    field.onChange(chosen.has(value) ? field.values.filter((v) => v !== value) : [...field.values, value])
  }

  /* One callback for every row, the same from frame to frame, so a row
     already drawn is not drawn again (`PickRow` is memoized): each batch
     of ROWS_PER_FRAME costs its own rows only, not every row above it. */
  const pickRef = useRef(pick)
  useLayoutEffect(() => {
    pickRef.current = pick
  })
  const onPick = useCallback((value: string) => pickRef.current(value), [])

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && shown[0]) {
      e.preventDefault()
      pick(shown[0].value)
    }
  }

  return (
    <>
      <div className={PICK_SEARCH}>
        <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
          placeholder={field.placeholder}
          aria-label={field.placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent outline-none focus-visible:!outline-none"
        />
      </div>
      <div role="group" aria-label={field.label} className={pickListClass(inSheet)}>
        {field.any && !query.trim() && (
          <button
            type="button"
            aria-pressed={field.values.length === 0}
            onClick={() => choose([])}
            className={`${OPT} ${OPT_HOVER} ${field.values.length === 0 ? OPT_SELECTED : ''}`}
          >
            {!flat && <OptCheck on={field.values.length === 0} />}
            {field.any}
          </button>
        )}
        {shown.slice(0, drawn).map((o, i) => (
          <PickRow
            key={o.value}
            option={o}
            on={chosen.has(o.value)}
            flat={flat}
            inSheet={inSheet}
            hintId={o.hint ? `${hintBase}-h${i}` : undefined}
            onPick={onPick}
          />
        ))}
        {shown.length === 0 && (
          <p className="px-3 py-2.5 text-[length:var(--fs-14)] text-[var(--muted)]">Nothing matches “{query.trim()}”.</p>
        )}
        {settled && hidden > 0 && (
          <p className="px-3 py-2 text-[length:var(--fs-12)] text-[var(--muted)]">
            Type to see <span className="num">{hidden.toLocaleString()}</span> more.
          </p>
        )}
      </div>
      {field.hint && !(inSheet && !multiple) && (
        /* An ActionRow (containment): a long hint wraps; Clear stays at the
           right, under it when the panel is too narrow for both. A phone
           sheet draws no foot for a one-pick field (its rows and Close say
           it all), and a several-pick sheet
           shows Clear only once something is picked, never a dead button. */
        <ActionRow
          className="mt-1 border-t border-[var(--line)] pt-2 pr-2 pb-0.5 pl-3"
          textBasis="8rem"
          actions={inSheet && field.values.length === 0 ? undefined : (
            <Button
              variant="ghost"
              aria-label={`Clear ${field.label}`}
              disabled={field.values.length === 0}
              onClick={() => choose([])}
            >
              Clear
            </Button>
          )}
        >
          <span className="hint">{field.hint}</span>
        </ActionRow>
      )}
    </>
  )
}

interface PickRowProps {
  option: { value: string; label?: string; hint?: string; count?: number }
  on: boolean
  /** A one-pick phone sheet: no check slot; the chosen row ends in its tick. */
  flat: boolean
  inSheet: boolean
  hintId?: string
  onPick: (value: string) => void
}

/** One row of a picker's list (memoized: see `onPick` in `FieldPicker`). */
const PickRow = memo(function PickRow({ option: o, on, flat, inSheet, hintId, onPick }: PickRowProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-describedby={hintId}
      onClick={() => onPick(o.value)}
      className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''}`}
    >
      {!flat && <OptCheck on={on} />}
      {/* An option's quiet second line (`hint`, such as "Usually referred
          by a specialist (...)"):
          on every row that has one, not only the highlighted one, muted
          and small, read as the option's description (not its name). */}
      {o.hint ? (
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 [overflow-wrap:anywhere]" title={o.label ?? o.value}>{o.label ?? o.value}</span>
          <span id={hintId} aria-hidden="true" className="block text-[length:var(--fs-12)] font-normal text-[var(--ds-color-muted)]" data-option-hint="">
            {o.hint}
          </span>
        </span>
      ) : (
        // A long name (an insurer and its line, "Bramblecote Health Plan of Wisconsin — Medicaid") wraps to a
        // second line, so its end (the line) is never cut off.
        <span className="min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere]" title={o.label ?? o.value}>{o.label ?? o.value}</span>
      )}
      {o.count !== undefined && (
        inSheet ? (
          /* The sheet's rows: "12 offices" at the row's end, what picking
             the row returns. */
          <span className="ff-pcount num">
            {o.count.toLocaleString()} {o.count === 1 ? 'office' : 'offices'}
          </span>
        ) : (
          <span className="num ml-auto shrink-0 text-[length:var(--fs-12)] text-[var(--muted)]">
            {o.count.toLocaleString()}
          </span>
        )
      )}
      {/* A one-pick sheet has no check column: the chosen row is
          bold and carries its tick at the end. */}
      {flat && on && <OptCheck on />}
    </button>
  )
})

/** Up to two values in full; a longer list shows the first plus a count. */
function shownValues(values: string[]): string {
  if (values.length <= 2) return values.join(', ')
  return `${values[0]} +${values.length - 1}`
}

/** A field as a segment: its label, its value (or "Any"), its picker. */
const FieldSegment = memo(function FieldSegment({ field, align, onClear }: {
  field: SentenceField
  align?: 'start' | 'end'
  /** The page's own clear for this field; without one, the same as "Any". */
  onClear?: () => void
}) {
  /* A choice reads the same in the segment as in its picker ("Waukesha
     County" for the region value "Waukesha"). */
  const labels = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of field.options) if (typeof o !== 'string' && o.label) m.set(o.value, o.label)
    return m
  }, [field.options])
  // A field with its own short form (`valueNode`, the Tags value)
  // still names every value in the segment's accessible name.
  const names = field.values.map((v) => labels.get(v) ?? v)
  const value = field.values.length
    ? (field.valueNode ? names.join(', ') : shownValues(names))
    : (field.any ?? 'Any')
  return (
    <FilterSegment
      id={field.key}
      label={field.label}
      icon={field.icon}
      value={value}
      shown={field.valueNode ?? (field.wholeWord && names.length ? <CutValue text={value} /> : undefined)}
      set={field.values.length > 0}
      align={align}
      onClear={onClear ?? (() => field.onChange([]))}
      wide={field.wide}
    >
      {(close) => (field.picker ? field.picker(close) : <FieldPicker field={field} close={close} />)}
    </FilterSegment>
  )
})

interface Props {
  fields: SentenceField[]
  /** The form's first cell, before the fields (Search's name box). */
  lead?: ReactNode
  /** More cells after the fields (the Patient's age). */
  extra?: ReactNode
  /** Fields drawn after `extra` (none on Search, where Tags sits beside
   *  Specialty). */
  trailing?: SentenceField[]
  /** Every criterion in force: Clear all shows while there is one, and a
   *  field's clear button calls the clause of the same key. */
  clauses?: FilterClause[]
  onClearAll?: () => void
  /** The yes/no checkboxes, at the start of the row under the cells. */
  toggles?: ReactNode
  /** At the end of that row, after Clear all. */
  actions?: ReactNode
  /** A sentence for screen readers, said politely as it changes. */
  status?: string
  /**
   * A phone with a search on: the form folds to one line --
   * "Filters N" and what is set, each after its tick -- so the first results
   * show on the first screen. The name box folds with the rest, except
   * while it holds a name (`foldKeepsLead`), so typing never loses its box.
   * "Filters" opens the whole form again,
   * and closes it. Drawn only where the form is two cells a row
   * (compact.css, container `ff`); a wider form never folds. The tour sees
   * the whole form.
   */
  fold?: boolean
  /** What is set, as the fold's line says it ("Cardiology", "Taking new patients"). */
  foldSummary?: string[]
  /** Keep the first cell (the name box) in the folded form: it holds a name. */
  foldKeepsLead?: boolean
  /** A phone: every cell opens its picker as the bottom sheet (`PickerSheet`). */
  sheet?: boolean
  /**
   * On a phone with a search on: what is set, each as a chip with its own remove button ("Cardiology ×",
   * "Taking new patients ×"), drawn in the fold's line before "Filters N".
   * Without it the line shows `foldSummary` as plain badges.
   */
  foldChips?: FoldChip[]
  /**
   * A phone (with `sheet`): the page's own buttons for the form's tool row
   * -- Recent and Saved before a search (beside "More filters"), and with Save this search, Sort and Columns once the
   * folded form is opened. The row shows wherever the form does.
   */
  tools?: ReactNode
}

/** One chip of the phone's folded line: what it says, and how it comes off. */
export interface FoldChip {
  key: string
  label: string
  onRemove: () => void
}

/**
 * The intake form: its cells, then the checkbox row under them. Search puts
 * it in its finder with the name box as the first cell; the gallery shows it
 * on its own. The Filters group holds the cells only, so a screen reader
 * hears the questions first and the checkboxes as their own group.
 */
export default function FiltersSection({ fields, lead, extra, trailing = [], clauses = [], onClearAll, toggles, actions, status, fold = false, foldSummary = [], foldKeepsLead = false, sheet = false, foldChips, tools }: Props) {
  const [unfolded, setUnfolded] = useState(false)
  const folded = fold && !unfolded
  /* A phone before a search:
     the name box and Specialty, then "More filters" -- the other cells and
     the third checkbox wait behind it (compact.css) -- beside the page's
     Recent and Saved, then two checkboxes. */
  const [more, setMore] = useState(false)
  const start = sheet && !fold
  const chips: FoldChip[] = foldChips ?? foldSummary.map((v) => ({ key: v, label: v, onRemove: () => {} }))
  const foldCount = chips.length
  const cellsId = useId()
  const cellsRef = useRef<HTMLDivElement>(null)
  const foldRef = useRef<HTMLButtonElement>(null)
  /* A pick that folds the form (a phone's first criterion) hides the cell
     that had focus; focus moves to "Filters", which opens them again,
     instead of falling to the page's start. */
  useEffect(() => {
    if (!folded) return
    const active = document.activeElement
    // Only a cell the fold hid (the name box stays while it holds a name).
    const hidden = active instanceof HTMLElement && typeof active.checkVisibility === 'function' && !active.checkVisibility()
    if (hidden && cellsRef.current?.contains(active)) foldRef.current?.focus({ preventScroll: true })
  }, [folded])
  /* A chip's remove that ends the search (the last criterion) takes the
     fold away, and with it the "Filters" button focus was parked on, so focus
     would fall to the page's root. The chip
     count before the remove is kept; once the chips have changed (the remove
     has landed) and the fold is no longer drawn, focus goes to the Specialty
     cell, where the next choice starts. While the fold stays, "Filters"
     keeps it as before. */
  const chipsBeforeRemove = useRef<number | null>(null)
  useEffect(() => {
    const before = chipsBeforeRemove.current
    if (before === null || before === foldCount) return
    chipsBeforeRemove.current = null
    if (fold) return
    // Focus is lost when it sits on the document, or on a container around
    // the whole form (the app's root), not on a control.
    const active = document.activeElement
    const lost = !active || !active.isConnected || active === document.body || Boolean(cellsRef.current && active.contains(cellsRef.current))
    if (!lost) return
    const cell = cellsRef.current?.querySelector<HTMLElement>('[data-filter="specialty"] [data-seg]')
      ?? cellsRef.current?.querySelector<HTMLElement>('input')
    cell?.focus({ preventScroll: true })
  }, [fold, foldCount])
  const count = fields.length + trailing.length + (extra ? 1 : 0)
  const removers = new Map(clauses.map((c) => [c.key, c.onRemove]))
  const cells = count + (lead ? 1 : 0)
  // The last cell's picker opens to the left, where the form ends.
  const alignOf = (i: number) => (i === count - 1 ? 'end' : 'start')
  return (
    <PhoneSheetContext.Provider value={sheet}>
    <div
      className="ff-form"
      data-cells={cells}
      data-folded={folded || undefined}
      data-keep-lead={(folded && foldKeepsLead && lead) ? '' : undefined}
      data-phone={sheet || undefined}
      data-start={start || undefined}
      data-more={(start && more) || undefined}
    >
      <div ref={cellsRef} role="group" aria-label="Filters" className="ff-cells" id={cellsId}>
        {lead}
        {fields.map((f, i) => (
          <FieldSegment key={f.key} field={f} align={alignOf(i)} onClear={removers.get(f.key)} />
        ))}
        {extra}
        {trailing.map((f, i) => (
          <FieldSegment key={f.key} field={f} align={alignOf(fields.length + (extra ? 1 : 0) + i)} onClear={removers.get(f.key)} />
        ))}
      </div>

      {fold && (
        /* The folded line (a phone with results): each value that is
           set, then "Filters N" last. With `foldChips` each value is a 44
           chip with its own remove button; otherwise a plain badge. */
        <div className="ff-fold">
          {folded && chips.map((c) => (
            foldChips ? (
              <span key={c.key} className="ff-set ff-chipx" title={c.label}>
                <TickMark />
                <span className="ff-set-t">{c.label}</span>
                <button
                  type="button"
                  className="ff-chipx-x focus-inset"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => {
                    // Focus waits on "Filters" (it stays while anything is
                    // set) instead of falling to the page's start.
                    foldRef.current?.focus({ preventScroll: true })
                    chipsBeforeRemove.current = foldCount
                    startTransition(c.onRemove)
                  }}
                >
                  <Icon name="x" size="sm" />
                </button>
              </span>
            ) : (
              <span key={c.key} className="ff-set" title={c.label}>
                <TickMark />
                <span className="ff-set-t">{c.label}</span>
              </span>
            )
          ))}
          <button
            ref={foldRef}
            type="button"
            className="btn btn-secondary ff-fold-b focus-inset"
            aria-expanded={!folded}
            aria-controls={cellsId}
            onClick={() => setUnfolded((u) => !u)}
          >
            <Icon name="sliders" size="md" />
            Filters <b className="num">{foldCount}</b>
          </button>
        </div>
      )}

      {sheet && (start || tools) && (
        /* The phone's tool row. Before a search: "More filters" (it opens
           the other cells and the last checkbox) and the page's Recent and
           Saved. With a search on it shows only while the form is open:
           Recent, Saved, Save this search, Sort and Columns. */
        <div className="ff-more">
          {start && (
            <button
              type="button"
              className="btn btn-secondary ff-more-b focus-inset"
              aria-expanded={more}
              aria-controls={cellsId}
              onClick={() => setMore((m) => !m)}
            >
              <Icon name="sliders" size="md" />
              {more ? 'Fewer filters' : 'More filters'}
            </button>
          )}
          {tools}
        </div>
      )}

      {(toggles || actions || onClearAll) && (
        <div className="ff-checks" data-tour="filter-chips">
          {toggles}
          {((onClearAll && clauses.length > 0) || actions) && (
            <span className="ff-acts">
              {onClearAll && clauses.length > 0 && (
                <button type="button" className="btn btn-text ff-clear" onClick={onClearAll}>Clear all</button>
              )}
              {actions}
            </span>
          )}
        </div>
      )}

      {status !== undefined && <span className="sr-only" role="status" aria-live="polite">{status}</span>}
    </div>
    </PhoneSheetContext.Provider>
  )
}
