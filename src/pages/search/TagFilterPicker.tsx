import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { api } from '../../lib/api'
import { TAG_KIND_CLASS, TAG_TYPE_LABEL, type SearchTagOption, type TagPick, type TagType } from '../../lib/directory'
import { crossTypeHint, emptyTitle, filterByType, pickFromOption, pickKey } from '../../lib/searchTags'
import { noteByValue } from '../../lib/vocabularyHints'
import { fitWholeWords } from '../../lib/wholeWords'
import WholeWords from '../../ui/WholeWords'
import { OPT, OPT_ACTIVE, OPT_HOVER, OPT_SELECTED } from '../../ui/controlStyles'
import Button from '../../ui/Button'
import { OptCheck, ROWS_PER_FRAME, VISIBLE_LIMIT } from '../../components/FiltersSection'
import { PICK_SEARCH, pickListClass, useInSheet } from '../../components/pickerSheetContext'

/**
 * The Tags picker's own content — the search box, the type row, the chosen chips, the
 * option list, the Clear foot. It renders inside the segment's own popover,
 * so only the option list scrolls. Narrowing by type is local, from the one
 * `listSearchTags()` fetch; picks of other types stay chosen and counting.
 *
 * Look-alike notes come from `suggestVocabulary('tag', q)`: a note
 * shows under the active option only, `aria-hidden` inside it, while the
 * focused search input carries `aria-describedby` at it. Focus never leaves
 * the input: the keyboard cursor travels via `aria-activedescendant`, the
 * `SearchSelect` pattern (`src/ui/SearchSelect.tsx`).
 */

/** The type row, in the mock-up's order. */
const TYPE_ROW: readonly (TagType | 'all')[] = ['all', 'subspecialty', 'procedure', 'condition', 'test', 'service']

const TYPE_BUTTON_LABEL: Record<TagType | 'all', string> = {
  all: 'All',
  subspecialty: TAG_TYPE_LABEL.subspecialty,
  procedure: TAG_TYPE_LABEL.procedure,
  condition: TAG_TYPE_LABEL.condition,
  test: TAG_TYPE_LABEL.test,
  service: TAG_TYPE_LABEL.service,
}

/** At most this many chosen chips draw; the rest fold into "+N more". */
const CHOSEN_LIMIT = 6

/**
 * The server refuses a 21st tag ("Pick at most 20 tags."), so the
 * picker stops at 20 with a plain line instead of sending a pick that fails.
 */
const MAX_PICKS = 20

export interface TagFilterPickerProps {
  options: SearchTagOption[]
  picks: TagPick[]
  onChange: (picks: TagPick[]) => void
  /**
   * The counts show only on the empty directory.
   * While any criterion is on, Search passes false: a count that is not the
   * current search's could disagree with the list (default true).
   */
  showCounts?: boolean
}

/** Underlines the matched part of a name, as the mock-up shows (`<u>Allerg</u>y`). */
function markedName(name: string, query: string): ReactNode {
  const needle = query.trim()
  if (!needle) return name
  const at = name.toLowerCase().indexOf(needle.toLowerCase())
  if (at < 0) return name
  return (
    <>
      {name.slice(0, at)}
      <u>{name.slice(at, at + needle.length)}</u>
      {name.slice(at + needle.length)}
    </>
  )
}

/** One tag in the live `.tag` chip look, with its type word for hover and screen readers. */
function TagChip({ pick, onRemove, query }: { pick: TagPick; onRemove?: () => void; query?: string }) {
  const kindClass = pick.type === 'any' ? 'k-sub' : TAG_KIND_CLASS[pick.type]
  const typeWord = pick.type === 'any' ? undefined : TAG_TYPE_LABEL[pick.type]
  const typed = typeWord !== undefined
  return (
    <span className={`tag ${kindClass}`} title={typeWord}>
      <span className="shape" aria-hidden="true" />
      {/* The underline is option rows only: chosen chips never pass `query`. */}
      <span className="t">{query === undefined ? pick.name : markedName(pick.name, query)}</span>
      {typed && <span className="sr-only">, {typeWord}</span>}
      {onRemove && (
        <button type="button" className="rm" aria-label={`Remove ${pick.name}`} onClick={onRemove}>
          <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </span>
  )
}

/** The segment's value: the first chosen tag's shape and name, then "+N". */
export function TagSegmentValue({ picks, empty }: { picks: TagPick[]; empty: string }): ReactNode {
  const nameRef = useRef<HTMLSpanElement>(null)
  const firstName = picks[0]?.name
  // A name too long for the segment is cut at the last whole word
  // ("Eating… +1"), never mid-word; the full list stays in the title.
  useLayoutEffect(() => {
    const el = nameRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    fitWholeWords(el)
    const ro = new ResizeObserver(() => fitWholeWords(el))
    ro.observe(el)
    return () => ro.disconnect()
  }, [firstName])
  if (picks.length === 0) return empty
  const first = picks[0]
  // The cut value ("Allergy S… +1") carries every picked name as its
  // title and in its accessible name.
  const all = picks.map((p) => p.name).join(', ')
  return (
    <span className="tvs" title={all}>
      <span
        className={first.type === 'any' ? 'k-sub' : TAG_KIND_CLASS[first.type]}
        style={{ display: 'inline-flex' }}
        aria-hidden="true"
        title={first.type === 'any' ? undefined : TAG_TYPE_LABEL[first.type]}
      >
        <span className="shape" aria-hidden="true" />
      </span>
      <span ref={nameRef} className="tn" aria-hidden="true"><WholeWords text={first.name} /></span>
      {picks.length > 1 && <span className="w" aria-hidden="true">+{picks.length - 1}</span>}
      <span className="sr-only">, {all}</span>
    </span>
  )
}

export default function TagFilterPicker({ options, picks, onChange, showCounts = true }: TagFilterPickerProps) {
  const [query, setQuery] = useState('')
  const [activeType, setActiveType] = useState<TagType | 'all'>('all')
  const [activeIndex, setActiveIndex] = useState(0)
  const [drawn, setDrawn] = useState(ROWS_PER_FRAME)
  const [notes, setNotes] = useState<ReadonlyMap<string, string>>(new Map())
  const [listMax, setListMax] = useState<number | undefined>(undefined)
  const baseId = useId()
  const listboxId = `${baseId}-listbox`
  const noteId = `${baseId}-note`
  const listRef = useRef<HTMLDivElement>(null)
  const footRef = useRef<HTMLDivElement>(null)

  /* Look-alike notes while typing (debounced 200 ms, at least 1 character). */
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      // oxlint-disable-next-line react/set-state-in-effect -- clearing stale notes when the box empties
      setNotes(new Map())
      return undefined
    }
    let live = true
    const t = window.setTimeout(() => {
      api
        .suggestVocabulary('tag', q, 8)
        .then((matches) => {
          if (!live) return
          setNotes(new Map([...noteByValue(matches)].map(([k, v]) => [k.toLowerCase(), v] as const)))
        })
        .catch(() => {})
    }, 200)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [query])

  /**
   * The whole panel (search, type row, chosen chips, list, Clear) fits inside
   * the viewport: the list's max height is what is left between its top and
   * the foot below it, less 16 of air — and less the phone tab bar where one
   * covers the bottom. The list stays the only scroller. Measured when the
   * panel opens (this renders only while open) and whenever the rows above
   * the list change height, and kept in step with a resize or a scroll.
   */
  /* In a phone's bottom sheet the list fills the sheet
     below its other parts instead: no measured cap. */
  const inSheet = useInSheet()
  useLayoutEffect(() => {
    if (inSheet) return undefined
    const fit = () => {
      const top = listRef.current?.getBoundingClientRect().top
      if (top == null) return
      const footH = footRef.current?.getBoundingClientRect().height ?? 0
      // The phone tab bar (shell.css `.tabbar`, at 760 wide and under): the
      // same cut-out ColumnPicker measures for its own list.
      const bar = window.innerWidth <= 760 ? document.querySelector('.tabbar') : null
      const bottom = bar ? bar.getBoundingClientRect().top : window.innerHeight
      // At least three rows (7.5rem), at most the 320 cap.
      setListMax(Math.max(120, Math.min(320, bottom - top - footH - 16)))
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [picks.length, activeType, inSheet])

  const chosen = useMemo(() => new Set(picks.map(pickKey)), [picks])
  const pool = useMemo(() => filterByType(options, activeType, query), [options, activeType, query])
  const shown = useMemo(() => pool.slice(0, VISIBLE_LIMIT), [pool])
  const hidden = pool.length - shown.length
  const hint = useMemo(() => crossTypeHint(options, query, activeType), [options, query, activeType])
  const empty = query.trim() && pool.length === 0

  /* Settled once every shown row is drawn: a short list stops after its second
     frame instead of redrawing the picker three more times on the way to 50
     (the FieldPicker's own rule). */
  const settled = drawn >= shown.length
  useEffect(() => {
    if (settled) return undefined
    const id = requestAnimationFrame(() => setDrawn((n) => n + ROWS_PER_FRAME))
    return () => cancelAnimationFrame(id)
  }, [drawn, settled])
  const rows = shown.slice(0, drawn)

  // A stale cursor after filtering would sit on the wrong option.
  // oxlint-disable-next-line react/set-state-in-effect -- reset the keyboard cursor when the filtered options change so it doesn't point at a stale row
  useEffect(() => setActiveIndex(0), [query, activeType])
  const cursor = shown.length ? Math.min(activeIndex, shown.length - 1) : 0
  const activeOption = shown[cursor]

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const capped = picks.length >= MAX_PICKS
  const toggle = (option: SearchTagOption) => {
    const key = pickKey(pickFromOption(option))
    if (chosen.has(key)) {
      onChange(picks.filter((p) => pickKey(p) !== key))
      return
    }
    if (picks.length >= MAX_PICKS) return
    onChange([...picks, pickFromOption(option)])
  }

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActiveIndex((i) => (shown.length ? (i + 1) % shown.length : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        setActiveIndex((i) => (shown.length ? (i - 1 + shown.length) % shown.length : 0))
        break
      case 'Home':
        if (shown.length) {
          e.preventDefault()
          setActiveIndex(0)
        }
        break
      case 'End':
        if (shown.length) {
          e.preventDefault()
          setActiveIndex(shown.length - 1)
        }
        break
      case 'Enter': {
        const target = shown[cursor] ?? shown[0]
        if (target) {
          // Without this it submits whatever form the filter bar sits inside.
          e.preventDefault()
          toggle(target)
        }
        break
      }
    }
  }

  const activeNote = activeOption ? (notes.get(activeOption.value.toLowerCase()) ?? null) : null
  const activeId = activeOption ? `${baseId}-opt-${cursor}` : undefined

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
          onKeyDown={onInputKey}
          placeholder="Type a tag"
          aria-label="Type a tag"
          aria-describedby={activeNote ? noteId : undefined}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent outline-none focus-visible:!outline-none"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
        />
      </div>
      <div className="tyrow" role="group" aria-label="Tag type">
        {TYPE_ROW.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={activeType === t}
            onClick={() => setActiveType(t)}
            className={t === 'all' ? 'tag more' : `tag ${TAG_KIND_CLASS[t]}`}
          >
            {t !== 'all' && <span className="shape" aria-hidden="true" />}
            <span className="t">{TYPE_BUTTON_LABEL[t]}</span>
          </button>
        ))}
      </div>
      {picks.length > 0 && (
        <div className="chosen" role="group" aria-label="Chosen tags">
          {picks.slice(0, CHOSEN_LIMIT).map((p) => (
            <TagChip key={pickKey(p)} pick={p} onRemove={() => onChange(picks.filter((q) => pickKey(q) !== pickKey(p)))} />
          ))}
          {picks.length > CHOSEN_LIMIT && (
            <span className="tag more">
              <span className="t">+{picks.length - CHOSEN_LIMIT} more</span>
            </span>
          )}
        </div>
      )}
      <div
        ref={listRef}
        role="group"
        aria-label="Tags"
        style={listMax !== undefined && !inSheet ? { maxHeight: listMax } : undefined}
        className={pickListClass(inSheet)}
        // Keeps focus in the input so aria-activedescendant stays authoritative.
        onMouseDown={(e) => e.preventDefault()}
      >
        <div id={listboxId} role="listbox" aria-multiselectable="true">
          {rows.map((o) => {
            const key = pickKey(pickFromOption(o))
            const i = shown.indexOf(o)
            const on = chosen.has(key)
            const note = notes.get(o.value.toLowerCase())
            const showNote = note !== undefined && o === activeOption
            // At the cap an unpicked option cannot be added: it reads as
            // unavailable (the picked ones stay removable).
            const blocked = capped && !on
            return (
              <div
                key={key}
                id={`${baseId}-opt-${i}`}
                role="option"
                aria-selected={on}
                aria-disabled={blocked || undefined}
                data-active={i === cursor}
                onClick={() => toggle(o)}
                onMouseEnter={() => setActiveIndex(i)}
                className={blocked
                  ? `${OPT} tago cursor-not-allowed opacity-45`
                  : `${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''} ${i === cursor ? OPT_ACTIVE : ''} tago cursor-pointer`}
              >
                <OptCheck on={on} />
                <span className="min-w-0 flex-1">
                  <TagChip pick={pickFromOption(o)} query={query} />
                  {showNote && (
                    <span id={noteId} aria-hidden="true" className="onote">
                      {note}
                    </span>
                  )}
                </span>
                <span className="r">
                  {o.type && (
                    <span className="tword" aria-hidden="true">
                      {TAG_TYPE_LABEL[o.type]}
                    </span>
                  )}
                  {showCounts && (
                    <span className="num shrink-0 text-[length:var(--fs-12)] text-[var(--muted)]">
                      {o.count.toLocaleString()}
                    </span>
                  )}
                </span>
              </div>
            )
          })}
        </div>
        {empty && (
          <div className="empty" role="status">
            <span>{emptyTitle(activeType, query)}</span>
            <span>
              {activeType !== 'all' && (
                <>
                  <button
                    type="button"
                    className="font-bold text-[var(--accent)] hover:underline"
                    onClick={() => setActiveType('all')}
                  >
                    Try All types.
                  </button>{' '}
                </>
              )}
              {hint && <span className="muted">{`${hint.name} is a ${hint.type}.`}</span>}
            </span>
          </div>
        )}
        {settled && hidden > 0 && (
          <p className="px-3 py-2 text-[length:var(--fs-12)] text-[var(--muted)]">
            Type to see <span className="num">{hidden.toLocaleString()}</span> more.
          </p>
        )}
      </div>
      <div
        ref={footRef}
        className="mt-1 flex items-center justify-between border-t border-[var(--line)] pt-2 pr-2 pb-0.5 pl-3"
      >
        <span className="hint" role={capped ? 'status' : undefined}>
          {capped ? 'You can pick up to 20 tags.' : 'Tags of every type count together.'}
        </span>
        <Button variant="ghost" aria-label="Clear Tags" disabled={picks.length === 0} onClick={() => onChange([])}>
          Clear
        </Button>
      </div>
    </>
  )
}
