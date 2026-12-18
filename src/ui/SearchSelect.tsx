import {
  Fragment,
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'
import Icon from './Icon'
import { OPT, OPT_ACTIVE, OPT_SELECTED, POP_ENTER, POP_SURFACE } from './controlStyles'
import { anchorRect, popColumn } from './popAnchor'

/** The list's own geometry, for placing it before it paints: a 42 row, the
 *  pop-over's 8 inset top and bottom, the "n of m shown" line, and the search
 *  box and the foot of a pick list (`.pop-search`, `.pop-foot`). */
const ROW_H = 42
const LIST_PAD = 16
const NOTE_H = 34
const SEARCH_H = 46
const FOOT_H = 48
/** The second group's heading (`more`): 13 px text with its top and bottom inset. */
const HEAD_H = 30

/* The group head starts where a row's words do: the row's own inset, the
   check column (1rem) and the row's 10 px gap, as PlacePicker's does. */
const HEAD_AFTER_CHECK = 'pl-[calc(var(--ds-space-2)+1rem+10px)]'

/** A choice: its value, and optionally the words it reads as in a list when
 *  those differ from the value ("Waukesha County" for the region value
 *  "Waukesha"). `note` is the look-alike hint (a
 *  second line while the option is active only, read through the input's
 *  `aria-describedby`); `hint` is an always-visible small second line. */
export type ComboOption = string | {
  value: string
  count?: number
  label?: string
  note?: string
  hint?: string
  /**
   * The office's town, shown under its name in a list of offices
   * (`.cl-opt-town`); the row's hover text reads "name · town". Used by the
   * picker of "Another site of…".
   */
  town?: string
  /**
   * Shown even when the query does not name it, in place (a joint
   * name's component rows sit below the joint row whatever was typed).
   */
  pin?: boolean
  /**
   * Short forms and other names that find this choice ("BHP" for Bramblecote
   * Health Plan, "NFHP" for Northfield Health Plan). They are matched when
   * the person types; they are never shown in the list.
   */
  aliases?: string[]
}

interface Props {
  placeholder: string
  options: ComboOption[]
  value: string[]
  onChange: (value: string[]) => void
  multiple?: boolean
  /** Accessible name. Without one the field is announced as "edit, blank". */
  ariaLabel?: string
  /** Points at a visible label element instead of duplicating its text. */
  ariaLabelledBy?: string
  disabled?: boolean
  /**
   * Offers the typed text itself as a choice when it matches nothing. Without
   * it a combobox can only ever return values that already exist, which is
   * wrong anywhere the user is legitimately introducing one. It also makes
   * the field the chip editor (the name is typed straight into the box); a
   * list that only returns what exists is the plain pick list.
   */
  allowCreate?: boolean
  /**
   * With `allowCreate`: decides, per typed text, whether it is offered as a
   * choice (default: always). A list of standard names only offers the typed
   * text when it names something on the standard (a known spelling or a
   * joint), never a new name.
   */
  canCreate?: (query: string) => boolean
  /**
   * Shown after "No matches" in the list: a control for what to do about a
   * name that is not there (the standard lists' "Ask us to add it"). Gets the
   * typed text and a function that clears it and closes the list.
   */
  emptyAction?: (query: string, done: () => void) => ReactNode
  /**
   * Replaces the default picked-value chip (the Main mark and "Make main"
   * button render through this). It turns the field into
   * the chip editor (see `allowCreate`).
   */
  renderChip?: (value: string, index: number) => ReactNode
  /**
   * Shows each choice's office count at the right of its row. On by default.
   * A caller turns it off while a search is on, because a count that could
   * disagree with the list is worse than none (the header carries the live
   * count then).
   */
  showCounts?: boolean
  /** The list's own id, when a stylesheet or another element has to name it. */
  listboxId?: string
  /** Ids of the hint and error lines under the box, read with its name. */
  ariaDescribedBy?: string
  /** The box's value is refused: `aria-invalid` on the chip editor's input. */
  invalid?: boolean
  /** The text in the box, as it is typed (a caller that asks a server for choices). */
  onQueryChange?: (query: string) => void
  /**
   * The caller's answer for the typed text has not come back yet (a server
   * search): the list never says "No matches" for it, and with nothing to
   * list it stays closed (`aria-expanded` false) until the answer arrives.
   */
  pending?: boolean
  /**
   * A second group, after the matching options, under its own heading
   * (for example the standard list's names the clinic has not used,
   * "More from the ReferralFinderX list"). Its rows are the caller's own
   * matches for the typed text (a server search that knows other spellings),
   * so they are never filtered here; a row already among `options` or picked
   * is left out. They show no count. With no rows, no heading.
   */
  more?: { title: string; options: ComboOption[] }
}

/** Caps rendered nodes so a 200-entry catalogue doesn't rebuild 200 rows per keystroke. */
const VISIBLE_LIMIT = 40

function normalize(options: ComboOption[]): Exclude<ComboOption, string>[] {
  return options.map((o) => (typeof o === 'string' ? { value: o } : o))
}

/**
 * Searchable pick list following the ARIA combobox/listbox pattern, drawn as
 * the shared pick list.
 *
 * Closed, the field shows the chosen value in bold ("2 picked: Ashcombe Health, Tarnwell Health
 * Health Plan"; the placeholder, muted, while nothing is picked) and a
 * chevron. Open, the list hangs from the field's left edge, at least the
 * popover's width and as wide as its longest row, with the search box
 * (`.pop-search`) at its top and, for several picks, a foot that says "2
 * picked" beside a Done button (`.pop-foot`). Focus is in the search box; the
 * highlighted option travels via aria-activedescendant, which is what lets a
 * screen reader follow the cursor while the user keeps typing. That also
 * requires the options *not* be focusable -- they are `role="option"` divs,
 * not buttons. They used to be 40 real buttons sitting in the tab sequence, so
 * reaching the next filter meant tabbing through every one of them.
 *
 * With `allowCreate` or `renderChip` the field is the chip editor instead
 * (specialties, towns, subspecialties: a new name is typed straight into the
 * box, and Main and Make main sit on the chips): the picked values are chips
 * and the typing happens in the field. A list that can only return what
 * exists is the pick list.
 */
export default function SearchSelect({
  placeholder,
  options,
  value,
  onChange,
  multiple = true,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  allowCreate = false,
  canCreate,
  emptyAction,
  renderChip,
  showCounts = true,
  listboxId: listboxIdProp,
  ariaDescribedBy,
  invalid = false,
  onQueryChange,
  pending = false,
  more,
}: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const reportQuery = useRef(onQueryChange)
  useEffect(() => { reportQuery.current = onQueryChange })
  useEffect(() => { reportQuery.current?.(query) }, [query])
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const listboxId = listboxIdProp ?? `${baseId}-listbox`
  const [pinned, setPinned] = useState<CSSProperties>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  /** The chip editor types in the field (a new name can be made there); the
   *  pick list, which can only return what exists, searches inside its list. */
  const editor = renderChip !== undefined || allowCreate

  useEffect(() => {
    if (!open) return
    const closeIfOutside = (e: MouseEvent) => {
      const t = e.target as Node
      // The list is portalled, so it is outside the root and has to be asked
      // separately -- without this a click on an option would close the list
      // before it could select.
      if (rootRef.current?.contains(t) || listRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', closeIfOutside)
    return () => document.removeEventListener('mousedown', closeIfOutside)
  }, [open])

  const all = useMemo(() => normalize(options), [options])

  /** Closes the list; the pick list hands focus back to its field. */
  const closeList = (refocus = true) => {
    setOpen(false)
    if (!editor) {
      setQuery('')
      if (refocus) triggerRef.current?.focus()
    }
  }

  const { shown, matchCount } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pool = q
      ? all.filter((o) =>
          o.pin ||
          (o.label ?? o.value).toLowerCase().includes(q) ||
          (o.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false))
      : all
    return { shown: pool.slice(0, VISIBLE_LIMIT), matchCount: pool.length }
  }, [all, query])

  const hidden = matchCount - shown.length

  /** The typed text, when it is worth offering as a new value. */
  const creatable = useMemo(() => {
    if (!allowCreate) return null
    const q = query.trim()
    if (!q) return null
    if (canCreate && !canCreate(q)) return null
    // Nothing to create if it already exists, or is already picked.
    const exists = all.some((o) => o.value.toLowerCase() === q.toLowerCase())
    if (exists || value.some((v) => v.toLowerCase() === q.toLowerCase())) return null
    return q
  }, [allowCreate, canCreate, query, all, value])

  /** The second group's rows: none already listed, picked or offered as the typed text. */
  const extra = useMemo(() => {
    if (!more || more.options.length === 0) return []
    const taken = new Set([...all.map((o) => o.value), ...value, ...(creatable ? [creatable] : [])].map((v) => v.toLowerCase()))
    return normalize(more.options).filter((o) => {
      const k = o.value.toLowerCase()
      if (taken.has(k)) return false
      taken.add(k)
      return true
    })
  }, [more, all, value, creatable])

  // The create row sits at index 0 when present, so the keyboard cursor has to
  // count it as a real option rather than treating index 0 as shown[0]. The
  // second group's rows follow the first group's in the same order.
  const lead = creatable ? 1 : 0
  const rowCount = lead + shown.length + extra.length
  const rowAt = (i: number): Exclude<ComboOption, string> | null | undefined => {
    if (creatable && i === 0) return null
    const j = i - lead
    return j < shown.length ? shown[j] : extra[j - shown.length]
  }
  const optionAt = (i: number) => (creatable && i === 0 ? creatable : rowAt(i)?.value)

  // A stale index after filtering would leave the cursor on the wrong option.
  // oxlint-disable-next-line react/set-state-in-effect -- reset the keyboard cursor when the filtered options change so it doesn't point at a stale row
  useEffect(() => setActiveIndex(0), [query])

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  /**
   * The list is portalled to <body> and pinned under the field, as ui/Select's
   * is. Inside its own parent it was at the mercy of whatever stacking context
   * or overflow box a filter bar or an edit form happened to create around it,
   * and once painted behind the sticky chip bar below; a portalled list
   * escapes all of that. `true` on the scroll listener so a
   * scroll in any box between here and the page repositions it. Flips above
   * the field when the room below is not there.
   */
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = anchorRect(editor ? rootRef.current : triggerRef.current)
      if (!r) return
      const below = window.innerHeight - r.bottom
      const chrome = LIST_PAD + NOTE_H + (editor ? 0 : SEARCH_H + (multiple ? FOOT_H : 0))
      const cap = ROW_H * 6 + chrome
      const height = Math.min(cap, rowCount * ROW_H + (extra.length ? HEAD_H : 0) + chrome)
      const flip = below < height + 8 && r.top > below
      setPinned({
        position: 'fixed',
        ...popColumn(r),
        maxHeight: Math.max(ROW_H * 2 + chrome, Math.min(cap, (flip ? r.top : below) - 16)),
        ...(flip ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, rowCount, extra.length, value.length, editor, multiple])

  const select = (opt: string) => {
    if (multiple) {
      onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt])
    } else {
      onChange(value[0] === opt ? [] : [opt])
      setQuery('')
      closeList()
      return
    }
    setQuery('')
    ;(editor ? inputRef : searchRef).current?.focus()
  }

  const remove = (opt: string) => {
    onChange(value.filter((v) => v !== opt))
    inputRef.current?.focus()
  }

  /** Arrow keys, Enter and Escape: the list's keys, on whichever input is focused. */
  const onKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) setOpen(true)
        else setActiveIndex((i) => (rowCount ? (i + 1) % rowCount : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) setOpen(true)
        else setActiveIndex((i) => (rowCount ? (i - 1 + rowCount) % rowCount : 0))
        break
      case 'Home':
        // In the search box Home is the caret's while something is typed.
        if (open && (editor || !query)) { e.preventDefault(); setActiveIndex(0) }
        break
      case 'End':
        if (open && (editor || !query)) { e.preventDefault(); setActiveIndex(Math.max(0, rowCount - 1)) }
        break
      case 'Enter': {
        const picked = optionAt(activeIndex)
        if (open && picked) {
          // Without this it submits whatever form the filter bar sits inside.
          e.preventDefault()
          select(picked)
        }
        break
      }
      case 'Escape':
        if (open) { e.preventDefault(); closeList() }
        break
      case 'Backspace':
        // The chip editor only, where the chips are in view: only when the
        // input is empty, so it never eats a character the user was actually
        // trying to delete.
        if (editor && !query && value.length) remove(value[value.length - 1])
        break
    }
  }

  /** The closed field's keys: open the list, or start a search with the key typed. */
  const onTriggerKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(true)
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      setQuery(e.key)
      setOpen(true)
    }
  }

  /** Keys that belong to the whole open pick list: Escape closes it, and Tab
   *  leaves it from its first or last control back into the page's own order
   *  (the list is portalled to the end of the page, so its Tab order would
   *  otherwise end at the browser's own bar). */
  const onPopKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editor) return
    if (e.key === 'Escape') {
      e.preventDefault()
      closeList()
    } else if (e.key === 'Tab') {
      const stops = listRef.current?.querySelectorAll<HTMLElement>('input, button:not([disabled])')
      if (!stops?.length) return
      if (e.shiftKey && e.target === stops[0]) {
        e.preventDefault()
        closeList()
      } else if (!e.shiftKey && e.target === stops[stops.length - 1]) {
        // Focus goes to the field and the browser's own Tab then moves on from it.
        closeList()
      }
    }
  }

  // Focus goes into the search box when a pick list opens (once per opening,
  // not on each reposition).
  const placed = open && pinned !== undefined
  useEffect(() => {
    if (placed && !editor) searchRef.current?.focus()
  }, [placed, editor])

  const activeId = open && optionAt(activeIndex) ? `${baseId}-opt-${activeIndex}` : undefined

  /**
   * The option the keyboard cursor is on (null for the create row): its
   * look-alike note, when it has one, is read through the input's
   * `aria-describedby` — focus stays on the input (`aria-activedescendant`),
   * and the note itself is `aria-hidden` so it stays out of the option's
   * accessible name.
   */
  const activeOption = rowAt(activeIndex) ?? null
  const activeNoteId = open && activeOption?.note ? `${baseId}-note-${activeIndex}` : undefined

  /** Underlines the matched substring -- never a highlighter. */
  const marked = (label: string) => {
    const q = query.trim()
    if (!q) return label
    const at = label.toLowerCase().indexOf(q.toLowerCase())
    if (at < 0) return label
    return (
      <>
        {label.slice(0, at)}
        <span className="underline decoration-[var(--ds-color-accent)] decoration-2 underline-offset-2">
          {label.slice(at, at + q.length)}
        </span>
        {label.slice(at + q.length)}
      </>
    )
  }

  /** One option row; `i` is its place in the keyboard order across both groups. */
  const drawRow = (opt: Exclude<ComboOption, string>, i: number, withCount: boolean) => {
    const isSelected = value.includes(opt.value)
    const text = opt.label ?? opt.value
    return (
      <div
        key={opt.value}
        id={`${baseId}-opt-${i}`}
        role="option"
        aria-selected={isSelected}
        data-active={i === activeIndex}
        // The whole name, for a row the screen cut short.
        title={opt.town ? `${text} · ${opt.town}` : text}
        onClick={() => select(opt.value)}
        onMouseEnter={() => setActiveIndex(i)}
        className={`${OPT} cursor-pointer justify-between transition-colors duration-[var(--ds-motion-fast)]
                    ${isSelected ? OPT_SELECTED : i === activeIndex ? OPT_ACTIVE : ''}
                    ${isSelected ? 'font-bold' : ''}`}
      >
        <span className="flex min-w-0 items-start gap-2.5">
          {/* A multi-pick shows the shared check box on every
              row (it ticks green, never fills); a single pick keeps
              the green tick, reserved whether or not it is chosen
              so labels don't shift sideways as the choice changes.
              The mark stays on the first line of a name that wraps. */}
          {multiple ? (
            <span className="chk-mark mt-px" data-on={isSelected} aria-hidden="true">
              <Icon name="check" size="sm" px={13} className="!stroke-3" />
            </span>
          ) : (
            <span className={`shrink-0 text-[var(--ds-color-accent)] ${isSelected ? '' : 'invisible'}`}>
              <Icon name="check" size="md" className="![stroke-width:2.4]" />
            </span>
          )}
          {opt.hint || opt.town || (i === activeIndex && opt.note) ? (
            <span className="opt-text flex-1">
              <span className="block">{marked(text)}</span>
              {opt.town && <span className="cl-opt-town">{opt.town}</span>}
              {opt.hint && (
                <span className="ohint block text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">
                  {opt.hint}
                </span>
              )}
              {i === activeIndex && opt.note && (
                <span
                  id={`${baseId}-note-${i}`}
                  aria-hidden="true"
                  className="onote block text-[length:var(--fs-12)] text-[var(--ds-color-muted)]"
                >
                  {opt.note}
                </span>
              )}
            </span>
          ) : (
            <span className="opt-text">{marked(text)}</span>
          )}
        </span>
        {withCount && opt.count !== undefined && (
          <span className="num shrink-0 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
            {opt.count.toLocaleString()}
          </span>
        )}
      </div>
    )
  }

  /** The closed field's value: "2 picked: Ashcombe Health,
   *  Tarnwell Health Plan"; one pick of a single-pick list is just its name. */
  const nameOf = (v: string) => all.find((o) => o.value === v)?.label ?? v
  const summary = value.length === 0
    ? null
    : multiple
      ? `${value.length} picked: ${value.map(nameOf).join(', ')}`
      : nameOf(value[0])

  /* Whether the list has anything to show: rows, the create row, the "No
     matches" line for an answered text, or the pick list's own search box.
     The chip editor with an empty box and nothing listed draws no pop and
     says it is collapsed: a screen reader never hears of a list that is not
     there. */
  const hasList = Boolean(shown.length > 0 || extra.length > 0 || creatable || (query.trim() && !pending) || !editor)
  const listOpen = open && pinned && hasList
  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  return (
    <div className="sel-wrap" ref={rootRef}>
      {editor ? (
        /*
          The chip editor: the shared `.input` drawn around a row that
          wraps (`.input-multi`): picked values sit in it as the caller's chips,
          and the real <input> takes whatever width is left. The input's own
          ring would double up inside the box, so it is switched off and the
          box takes the focus -- the green edge and ring, from focus-within --
          or the field would focus invisibly.
        */
        <div
          className={`input input-multi ${disabled ? 'opacity-45 pointer-events-none' : ''}`}
          onClick={() => { setOpen(true); inputRef.current?.focus() }}
        >
          {value.map((v, index) => renderChip ? (
            <Fragment key={v}>{renderChip(v, index)}</Fragment>
          ) : (
            /* The shared `.chip.accent`, the trailing inset tightened for
               the remove button exactly as Chip does it. */
            <span key={v} className="chip accent max-w-full pr-1.5">
              {/* The whole value on hover: a long one is cut with an ellipsis. */}
              <span className="min-w-0 truncate" title={v}>{v}</span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); remove(v) }}
                className="hit-24 inline-flex shrink-0 items-center justify-center rounded-[var(--ds-radius-pill)] p-0.5
                  transition-colors hover:bg-[var(--ds-color-surface-2)] hover:text-[var(--ds-color-ink)]"
                aria-label={`Remove ${v}`}
              >
                <Icon name="x" size="sm" />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={value.length ? '' : placeholder}
            disabled={disabled}
            className="input-pick"
            role="combobox"
            aria-expanded={open && hasList}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={[ariaDescribedBy, activeNoteId].filter(Boolean).join(' ') || undefined}
            aria-invalid={invalid || undefined}
          />
        </div>
      ) : (
        <>
          {/*
            The pick list's closed field: the chosen value in bold on one line
            (cut with an ellipsis, the whole of it in the title and for a
            screen reader, which reads the button's content), a chevron, and
            the list is opened by a press, Enter, Space, an arrow or a typed
            letter. Focus is not opened by arriving: the field is one stop in
            the tab order, as a select is.
          */}
          <button
            ref={triggerRef}
            type="button"
            disabled={disabled}
            className="input input-chev input-trig"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            data-empty={summary === null ? true : undefined}
            title={summary ?? undefined}
            onClick={() => (open ? closeList(false) : setOpen(true))}
            onKeyDown={onTriggerKeyDown}
          >
            <span className={`pv ${summary === null ? 'none' : ''}`}>{summary ?? placeholder}</span>
          </button>
          <span className={`sel-chev ${open ? 'open' : ''}`}>
            <Icon name="chevron-down" size="md" />
          </span>
        </>
      )}

      {listOpen && createPortal(
        /* The option list pairs name and count at opposite ends of the row,
           in the same overlay panel as the field's own listbox: floating,
           z-[60] so it clears every drawer (z-50). A column: the search box
           and the foot stay put and only the rows scroll. */
        <div
          ref={listRef}
          style={pinned}
          data-overlay-portal=""
          className={`${POP_SURFACE} ${POP_ENTER} pick-pop z-[60] flex flex-col`}
          // The chip editor keeps focus in its input so aria-activedescendant
          // stays authoritative; the pick list does it on its rows (below),
          // so its search box and Done button can take a press.
          onMouseDown={editor ? keepFocus : undefined}
          onKeyDown={onPopKeyDown}
        >
          {!editor && (
            <label className="pop-search">
              <Icon name="search" size="md" />
              <input
                ref={searchRef}
                type="text"
                role="searchbox"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Search"
                autoComplete="off"
                aria-label={ariaLabel ? `Search ${ariaLabel}` : 'Search'}
                aria-controls={listboxId}
                aria-activedescendant={activeId}
                aria-describedby={activeNoteId}
              />
            </label>
          )}
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto" onMouseDown={keepFocus}>
          <div id={listboxId} role="listbox" aria-multiselectable={multiple || undefined} aria-label={ariaLabel} aria-busy={pending || undefined}>
            {creatable && (
              <div
                id={`${baseId}-opt-0`}
                role="option"
                aria-selected={false}
                data-active={activeIndex === 0}
                onClick={() => select(creatable)}
                onMouseEnter={() => setActiveIndex(0)}
                className={`${OPT} cursor-pointer transition-colors duration-[var(--ds-motion-fast)]
                  ${activeIndex === 0 ? OPT_ACTIVE : ''}`}
              >
                <span className="shrink-0 text-[var(--ds-color-accent)]"><Icon name="plus" size="md" /></span>
                <span className="opt-text flex-1 text-[var(--ds-color-ink)]">
                  Use “<span className="font-medium">{creatable}</span>”
                </span>
                <span className="lbl shrink-0">New</span>
              </div>
            )}
            {shown.length === 0 && extra.length === 0 && !creatable && !pending && (
              <p className="pop-empty">
                No matches for “{query}”.
                {/* oxlint-disable-next-line react/refs -- `done` is only called from the action's own click, never while drawing */}
                {emptyAction && query.trim() && emptyAction(query.trim(), () => { setQuery(''); closeList() })}
              </p>
            )}
            {/* With the second group drawn, the clinic's rows sit in a group of their own (no heading, no layout), so
                a screen reader hears the move from one group to the next; without it the rows sit as they always have. */}
            {extra.length > 0 && shown.length > 0 ? (
              <div role="group" aria-label="Your list">
                {shown.map((opt, si) => drawRow(opt, lead + si, showCounts))}
              </div>
            ) : (
              shown.map((opt, si) => drawRow(opt, lead + si, showCounts))
            )}
            {extra.length > 0 && more && (
              <div role="group" aria-labelledby={`${baseId}-more-h`}>
                {/* PlacePicker's group head: muted, 13 px, semibold. */}
                <div
                  id={`${baseId}-more-h`}
                  role="presentation"
                  className={`${multiple ? HEAD_AFTER_CHECK : 'pl-[var(--ds-space-2)]'} pr-[var(--ds-space-2)] pt-2 pb-1 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]`}
                >
                  {more.title}
                </div>
                {/* No count: a "0" would read as "no offices". */}
                {extra.map((opt, ei) => drawRow(opt, lead + shown.length + ei, false))}
              </div>
            )}
          </div>

          {/*
            This list used to be sliced to 40 with no indication. In a directory
            whose central question is "does this office take plan X", a plan
            that exists but isn't rendered reads as a plan that doesn't exist.
          */}
          {hidden > 0 && (
            <p
              role="status"
              className="mt-1 border-t border-[var(--ds-color-line)] px-4 pt-2 pb-1.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]"
            >
              {/* Under the second group the count is of the clinic's own rows only, and says so. */}
              {shown.length} of {matchCount.toLocaleString()} {extra.length > 0 ? 'of your names ' : ''}shown — keep typing to narrow.
            </p>
          )}
          </div>
          {!editor && multiple && (
            <div className="pop-foot">
              <span aria-live="polite">{value.length} picked</span>
              <Button variant="primary" size="sm" onClick={() => closeList()}>Done</Button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}
