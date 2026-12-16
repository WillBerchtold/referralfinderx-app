import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { OPT, OPT_ACTIVE, OPT_HOVER, OPT_SELECTED } from '../ui/controlStyles'
import Button from '../ui/Button'
import { OptCheck } from './FiltersSection'
import { PICK_SEARCH, pickListClass, useInSheet } from './pickerSheetContext'
import { groupPlaces, placeLabels, placeWord, type PlaceRow } from '../lib/places'
import type { PlaceKind, PlaceOption } from '../lib/types'

/**
 * The one "Town or county" picker -- Search's location filter, and the
 * office form and bulk edit (`multiple={false}`). A combobox with name search over one listbox grouped
 * Areas / Counties / Towns, a town's other names indented under it
 * ("Whiteaker (Eugene)"). Short forms find their names ("Mt" finds Mount). Picks
 * show as chips above the list; Backspace in the empty box takes the last
 * one off. Focus stays in the box: the keyboard cursor travels by
 * `aria-activedescendant` (the Tags picker's pattern). It draws only its
 * content; the caller's pop-over or phone sheet holds it.
 */

export interface PlacePickerProps {
  /** `GET /catalog/places` options (`api.listPlaces().options`). */
  options: readonly PlaceOption[]
  /** The chosen ids (legacy text values show as chips by their text). */
  value: readonly string[]
  onChange: (value: string[]) => void
  /** Pick several (Search; default) or one (a form: the pick replaces it). */
  multiple?: boolean
  /** The listbox's accessible name. */
  label?: string
  /** The search box's placeholder and accessible name. */
  placeholder?: string
  /** The kinds offered; a form passes ['town', 'place']. All by default. */
  kinds?: readonly PlaceKind[]
  /** Counts that replace the options' own (Search's filter-counts, by id). */
  counts?: ReadonlyMap<string, number> | null
  /** Draw the counts (default true). */
  showCounts?: boolean
  /** Called after a pick in single mode (a pop-over closes on it). */
  onPicked?: () => void
  /** The foot's hint beside Clear; none draws no foot. */
  hint?: string
  /** Focus the box when drawn. */
  autoFocus?: boolean
}

/** At most this many chosen chips draw; the rest fold into "+N more". */
const CHOSEN_LIMIT = 8

/* A row's words never move on hover or under the keyboard cursor: the
   shared 3 px nudge is off here, so a town's name stays on its group head's
   line and a place one step in. The tone still shows. */
const NO_NUDGE = '[&>*]:![translate:none]'

/* The group head starts where a row's words do: the row's own inset, the
   check column (1rem) and the row's 10 px gap (overlays.css `.opt`). */
const HEAD_AFTER_CHECK = 'pl-[calc(var(--ds-space-2)+1rem+10px)]'

const CHIP_STYLE = { '--k': 'var(--ds-color-line-2)' } as CSSProperties

export default function PlacePicker({
  options, value, onChange, multiple = true, label = 'Town or county', placeholder = 'Type a town or county',
  kinds, counts = null, showCounts = true, onPicked, hint, autoFocus = false,
}: PlacePickerProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [listMax, setListMax] = useState<number | undefined>(undefined)
  const baseId = useId()
  const listboxId = `${baseId}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const footRef = useRef<HTMLDivElement>(null)
  const inSheet = useInSheet()

  const labels = useMemo(() => placeLabels(options), [options])
  const { groups, hidden } = useMemo(() => groupPlaces(options, query, { kinds, labels }), [options, query, kinds, labels])
  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups])
  /** Each row's place in the flat keyboard order (ids are unique). */
  const rowIndex = useMemo(() => new Map(rows.map((r, i) => [r.option.id, i])), [rows])
  const chosen = useMemo(() => new Set(value), [value])

  // A stale cursor after filtering would sit on the wrong option.
  // oxlint-disable-next-line react/set-state-in-effect -- reset the keyboard cursor when the list changes
  useEffect(() => setActiveIndex(0), [query])
  const cursor = rows.length ? Math.min(activeIndex, rows.length - 1) : -1
  const optionId = (i: number) => `${baseId}-o${i}`

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [cursor])

  /* The whole panel fits the viewport: the list is the one scroller, capped
     at what is left between its top and the foot (the Tags picker's rule). */
  useLayoutEffect(() => {
    if (inSheet) return undefined
    const fit = () => {
      const top = listRef.current?.getBoundingClientRect().top
      if (top == null) return
      const footH = footRef.current?.getBoundingClientRect().height ?? 0
      const bar = window.innerWidth <= 760 ? document.querySelector('.tabbar') : null
      const bottom = bar ? bar.getBoundingClientRect().top : window.innerHeight
      setListMax(Math.max(120, Math.min(320, bottom - top - footH - 16)))
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [value.length, inSheet])

  const countOf = (o: PlaceOption) => counts?.get(o.id) ?? o.count

  const toggle = (o: PlaceOption) => {
    if (!multiple) {
      onChange(chosen.has(o.id) ? [] : [o.id])
      onPicked?.()
      return
    }
    onChange(chosen.has(o.id) ? value.filter((v) => v !== o.id) : [...value, o.id])
  }
  const remove = (v: string) => onChange(value.filter((x) => x !== v))

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (rows.length) setActiveIndex((cursor + 1) % rows.length)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (rows.length) setActiveIndex((cursor - 1 + rows.length) % rows.length)
        break
      case 'Home':
        if (rows.length) { e.preventDefault(); setActiveIndex(0) }
        break
      case 'End':
        if (rows.length) { e.preventDefault(); setActiveIndex(rows.length - 1) }
        break
      case 'Enter': {
        const row = rows[cursor]
        // Without this it submits whatever form the picker sits inside.
        e.preventDefault()
        if (row) toggle(row.option)
        break
      }
      case 'Escape':
        // The typed text goes first; an empty box lets the pop-over close.
        if (query) {
          e.preventDefault()
          e.stopPropagation()
          setQuery('')
        }
        break
      case 'Backspace':
        if (multiple && !query && value.length) {
          e.preventDefault()
          remove(value[value.length - 1])
        }
        break
    }
  }

  const empty = rows.length === 0
  const drawRow = (row: PlaceRow) => {
    const i = rowIndex.get(row.option.id) ?? -1
    const o = row.option
    const on = chosen.has(o.id)
    const n = countOf(o)
    const counted = showCounts && Number.isFinite(n)
    return (
      <div
        key={o.id}
        id={optionId(i)}
        role="option"
        aria-selected={on}
        aria-label={counted ? `${row.label}, ${n.toLocaleString()} ${n === 1 ? 'office' : 'offices'}` : row.label}
        data-active={i === cursor}
        data-label={row.label}
        data-depth={row.depth}
        onClick={() => toggle(o)}
        onMouseEnter={() => setActiveIndex(i)}
        className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''} ${i === cursor ? OPT_ACTIVE : ''} ${NO_NUDGE} cursor-pointer`}
      >
        {multiple && <OptCheck on={on} />}
        {/* One step in: the check column's width and its gap. */}
        {row.depth === 1 && <span aria-hidden="true" className="w-4 shrink-0" />}
        {/* A long name wraps rather than being cut. */}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" title={row.label}>{row.label}</span>
        {counted && (
          inSheet ? (
            <span className="ff-pcount num" aria-hidden="true">
              {n.toLocaleString()} {n === 1 ? 'office' : 'offices'}
            </span>
          ) : (
            <span className="num ml-auto shrink-0 text-[length:var(--fs-12)] text-[var(--muted)]" aria-hidden="true">
              {n.toLocaleString()}
            </span>
          )
        )}
        {!multiple && on && <OptCheck on />}
      </div>
    )
  }

  return (
    <>
      <div className={PICK_SEARCH}>
        <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent outline-none focus-visible:!outline-none"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={cursor >= 0 ? optionId(cursor) : undefined}
        />
      </div>
      {multiple && value.length > 0 && (
        <div className="chosen" role="group" aria-label="Chosen">
          {value.slice(0, CHOSEN_LIMIT).map((v) => {
            const word = placeWord(v, labels)
            return (
              <span key={v} className="tag" style={CHIP_STYLE} title={word}>
                <span className="t">{word}</span>
                <button type="button" className="rm" aria-label={`Remove ${word}`} onClick={() => remove(v)}>
                  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="m6 6 12 12M18 6 6 18" />
                  </svg>
                </button>
              </span>
            )
          })}
          {value.length > CHOSEN_LIMIT && (
            <span className="tag more"><span className="t">+{value.length - CHOSEN_LIMIT} more</span></span>
          )}
        </div>
      )}
      <div
        ref={listRef}
        style={listMax !== undefined && !inSheet ? { maxHeight: listMax } : undefined}
        className={pickListClass(inSheet)}
        // Keeps focus in the box so aria-activedescendant stays the cursor.
        onMouseDown={(e) => e.preventDefault()}
      >
        <div id={listboxId} role="listbox" aria-label={label} aria-multiselectable={multiple || undefined}>
          {groups.map((g) => {
            const headId = `${baseId}-g-${g.kind}`
            return (
              <div key={g.kind} role="group" aria-labelledby={headId}>
                {/* Not `.pop-h`: a phone sheet hides that head, and these name the groups. */}
                <div id={headId} role="presentation" className={`${multiple ? HEAD_AFTER_CHECK : 'pl-[var(--ds-space-2)]'} pr-[var(--ds-space-2)] pt-2 pb-1 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]`}>
                  {g.title}
                </div>
                {g.rows.map(drawRow)}
              </div>
            )
          })}
        </div>
        {empty && (
          <p role="status" className="px-3 py-2.5 text-[length:var(--fs-14)] text-[var(--muted)]">
            {query.trim() ? `Nothing matches “${query.trim()}”.` : 'No towns or counties yet.'}
          </p>
        )}
        {hidden > 0 && (
          <p className="px-3 py-2 text-[length:var(--fs-12)] text-[var(--muted)]">
            Type to see <span className="num">{hidden.toLocaleString()}</span> more.
          </p>
        )}
      </div>
      {multiple && hint !== undefined && (
        <div
          ref={footRef}
          className="mt-1 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2 pr-2 pb-0.5 pl-3"
        >
          <span className="hint">{hint}</span>
          <Button variant="ghost" aria-label={`Clear ${label}`} disabled={value.length === 0} onClick={() => onChange([])}>
            Clear
          </Button>
        </div>
      )}
    </>
  )
}
