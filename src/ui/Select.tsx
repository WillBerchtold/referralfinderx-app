import {
  Children, Fragment, isValidElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type ChangeEvent, type CSSProperties, type KeyboardEvent, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { OPT, OPT_ACTIVE, OPT_SELECTED, POP_ENTER, POP_SURFACE } from './controlStyles'
import { anchorRect, popColumn } from './popAnchor'

type Size = 'sm' | 'md'

/**
 * A boxed select: the value and its chevron sit in the field box (the design
 * standard's form cell, `.input` in controls.css), and the list that opens is
 * the same overlay list SearchSelect drops.
 *
 * **Why this is not a native `<select>` any more.** It was, deliberately, for
 * the typeahead and screen-reader semantics that come free with one. What does
 * not come free is the popup: it is drawn by the browser, and the only styling
 * it accepts is a background and a text colour on the options. Everything that
 * makes a list ours -- the overlay stock, the quiet border, the paper edge, the
 * inset rule on the active row, the quick wash, the checked tick -- is
 * unreachable. Two panels apart, the filters opened one thing and every other
 * dropdown in the application opened another.
 *
 * So the list is ours now, and the parts a native select gave away are
 * reimplemented rather than dropped: typeahead (below), Home/End, the full
 * arrow set, `aria-activedescendant` so a screen reader follows the cursor
 * without focus leaving the trigger, and a hidden input carrying `name` for
 * anything that reads the form rather than React state.
 *
 * The API is unchanged on purpose -- `value`, `onChange(e)` reading
 * `e.target.value`, and `<option>` children -- so all nineteen call sites
 * compile untouched and this can be reverted by restoring one file.
 *
 * SearchSelect remains the answer where the list is long enough to need
 * searching; this is the answer where it is short enough to read.
 */

/**
 * Spelled out rather than extending SelectHTMLAttributes.
 *
 * The trigger is a <button> now, so every handler React types against
 * HTMLSelectElement is unassignable to it, and a blanket cast would forward
 * them at the wrong type instead of saying so. This is the set the nineteen
 * call sites actually use; anything new becomes a compile error rather than a
 * prop that silently does nothing.
 *
 * `onChange` keeps its native shape deliberately -- every caller reads
 * `e.target.value`, and changing that would have meant rewriting all of them.
 */
interface Props {
  value?: string | number
  defaultValue?: string | number
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void
  children?: ReactNode
  disabled?: boolean
  required?: boolean
  name?: string
  id?: string
  title?: string
  className?: string
  invalid?: boolean
  size?: Size
  /**
   * The intake form's chosen-value mark: a small green tick before the value
   * once something is chosen (anything but the empty option). Off by default,
   * for a select that is one of a row of filters.
   */
  tick?: boolean
  /**
   * The chevron on the right. On by default; the date's Day and Year lists
   * leave it off (the standard draws it on Month only).
   */
  chevron?: boolean
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

interface Opt {
  value: string
  label: string
  disabled?: boolean
  /** The optgroup this sits under, when there is one. */
  group?: string
}

/** The list's own geometry, for placing it before it paints: a 42 row, and
 *  the pop-over's 6 inset top and bottom. */
const ROW_H = 42
const LIST_PAD = 12

/**
 * Reads `<option>` and `<optgroup>` children into a flat list.
 *
 * The children stay the API because every call site already writes them, and
 * because an <option> is the plainest way to say "this is a choice" -- the
 * alternative was an options array prop and nineteen rewrites.
 */
function readOptions(children: ReactNode): Opt[] {
  const out: Opt[] = []
  const walk = (nodes: ReactNode, group?: string) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return
      if (child.type === 'optgroup') {
        const p = child.props as { label?: string; children?: ReactNode }
        walk(p.children, p.label)
        return
      }
      // A fragment is transparent to a native <select>; it has to be here too,
      // or <> <option/> </> (or a helper that returns one) reads as empty.
      if (child.type === Fragment) {
        walk((child.props as { children?: ReactNode }).children, group)
        return
      }
      if (child.type !== 'option') return
      const p = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode }
      const label = Children.toArray(p.children).filter((c) => typeof c === 'string' || typeof c === 'number').join('')
      out.push({ value: String(p.value ?? label), label, disabled: p.disabled, group })
    })
  }
  walk(children)
  return out
}

/** Wall-clock read used only inside event handlers (typeahead debounce), never during render. */
function now() {
  return Date.now()
}

export default function Select({
  invalid = false,
  size = 'md',
  tick = false,
  chevron = true,
  className = '',
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  name,
  id,
  required,
  title,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
}: Props) {
  const options = useMemo(() => readOptions(children), [children])

  // Uncontrolled support, so a caller that only sets defaultValue still works.
  // With neither, a native select shows its first option; so does this.
  const [internal, setInternal] = useState(() =>
    defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ''))
  const controlled = value !== undefined
  const current = controlled ? String(value) : internal

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [pinned, setPinned] = useState<CSSProperties>()

  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const listboxId = `${baseId}-listbox`

  const selectedIndex = options.findIndex((o) => o.value === current)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

  /* Opening lands the cursor on what is already chosen, not on the first row --
     arrowing from a value you can see is the whole point of the pattern. */
  const openList = () => {
    if (disabled) return
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }

  const emit = (next: string) => {
    if (!controlled) setInternal(next)
    onChange?.({
      target: { value: next, name },
      currentTarget: { value: next, name },
      // The fields a native select's change event gives its handler; callers read `target.value`.
    } as unknown as ChangeEvent<HTMLSelectElement>)
  }

  const choose = (i: number) => {
    const opt = options[i]
    if (!opt || opt.disabled) return
    emit(opt.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  /** Next selectable row in a direction, skipping disabled ones. */
  const step = (from: number, delta: number) => {
    for (let i = from + delta; i >= 0 && i < options.length; i += delta) {
      if (!options[i].disabled) return i
    }
    return from
  }

  /**
   * Typeahead. A native select jumps to the first option starting with what you
   * type, and keeps a short buffer so "no" reaches Northfield rather than
   * stopping at N. Losing that on a status list of five would be a downgrade,
   * so it is rebuilt here.
   */
  const typed = useRef({ buffer: '', at: 0 })
  const typeahead = (char: string) => {
    const at = now()
    typed.current.buffer = at - typed.current.at > 700 ? char : typed.current.buffer + char
    typed.current.at = at
    const q = typed.current.buffer.toLowerCase()
    const from = typed.current.buffer.length === 1 ? activeIndex + 1 : activeIndex
    const order = [...options.slice(from), ...options.slice(0, from)]
    const hit = order.find((o) => !o.disabled && o.label.toLowerCase().startsWith(q))
    if (!hit) return
    const i = options.indexOf(hit)
    if (open) setActiveIndex(i)
    else choose(i)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) openList()
        else setActiveIndex((i) => step(i, 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) openList()
        else setActiveIndex((i) => step(i, -1))
        break
      case 'Home':
        if (open) { e.preventDefault(); setActiveIndex(step(-1, 1)) }
        break
      case 'End':
        if (open) { e.preventDefault(); setActiveIndex(step(options.length, -1)) }
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (open) choose(activeIndex)
        else openList()
        break
      case 'Escape':
        if (open) { e.preventDefault(); setOpen(false) }
        break
      case 'Tab':
        // Tab commits nothing and moves on, as a native select does.
        if (open) setOpen(false)
        break
      default:
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          typeahead(e.key)
        }
    }
  }

  /**
   * The list is portalled and pinned, always.
   *
   * Not a convenience: these sit inside `overflow-y-auto` boxes -- the
   * insurance grid on a provider record is `max-h-64 overflow-y-auto` with one
   * select per plan -- where an absolutely positioned list is clipped to the
   * scrolled box. `true` on the scroll listener so a scroll in that box reaches
   * this too. Flips above the trigger when the room below is not there.
   */
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = anchorRect(triggerRef.current)
      if (!r) return
      const below = window.innerHeight - r.bottom
      const height = Math.min(ROW_H * 6 + LIST_PAD, options.length * ROW_H + LIST_PAD)
      const flip = below < height + 8 && r.top > below
      // The standard's `.pop`: from the field's left edge, at least the
      // popover width and as wide as its longest option (a filter chip's
      // trigger is a word wide, and a list held to that width cut every option
      // to its first letter: Tickets' State and Kind), never past the screen.
      setPinned({
        position: 'fixed',
        ...popColumn(r),
        maxHeight: Math.max(ROW_H * 2 + LIST_PAD, (flip ? r.top : below) - 16),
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
  }, [open, options.length])

  // Close on a click that lands outside both the trigger and the list.
  useEffect(() => {
    if (!open) return
    const closeIfOutside = (e: MouseEvent) => {
      const t = e.target as Node
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', closeIfOutside)
    return () => document.removeEventListener('mousedown', closeIfOutside)
  }, [open])

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const list = open && pinned && createPortal(
    /* The pop-over list (shell.css `.pop` and `.opt`), the same one
       SearchSelect drops: the solid glass, 6 in, 42 rows with the accent
       tick. It scrolls only while it is open, which the one-scrollbar rule
       allows a picker list.
       z-[60] rather than z-40: the list is portaled to body, and every drawer
       (record card, help pop-out, add-office, bulk edit) is z-50. At z-40 the
       card opened behind the drawer, so the trigger appeared to have no
       options. Tutorial is z-[60] and idle-timeout is z-[70]; a dropdown does
       not need to outrank those. */
    <div
      ref={listRef}
      style={pinned}
      data-overlay-portal=""
      className={`${POP_SURFACE} ${POP_ENTER} z-[60] overflow-y-auto`}
      // Keeps focus on the trigger so aria-activedescendant stays authoritative.
      onMouseDown={(e) => e.preventDefault()}
    >
      <div id={listboxId} role="listbox" aria-label={ariaLabel}>
        {options.map((opt, i) => {
          const isSelected = opt.value === current
          const isActive = i === activeIndex
          const groupStarts = opt.group && options[i - 1]?.group !== opt.group
          return (
            <div key={`${opt.group ?? ''}-${opt.value}-${i}`}>
              {groupStarts && <p className="lbl px-3 pt-2.5 pb-1.5">{opt.group}</p>}
              <div
                id={`${baseId}-opt-${i}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={opt.disabled || undefined}
                data-active={isActive}
                onClick={() => choose(i)}
                onMouseEnter={() => !opt.disabled && setActiveIndex(i)}
                className={`${OPT} transition-colors duration-[var(--ds-motion-fast)]
                  ${opt.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}
                  ${isSelected ? OPT_SELECTED : isActive ? OPT_ACTIVE : ''}
                  ${isSelected ? 'font-bold' : ''}`}
              >
                {/* Reserved whether or not it is ticked, so labels don't shift
                    sideways as the choice changes (the spec's `.ico.off`). */}
                <span className={`shrink-0 text-[var(--ds-color-accent)] ${isSelected ? '' : 'invisible'}`}>
                  <Icon name="check" size="md" className="![stroke-width:2.4]" />
                </span>
                <span className="truncate">{opt.label}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>,
    document.body,
  )

  const triggerProps = {
    id,
    onClick: () => (open ? setOpen(false) : openList()),
    onKeyDown,
    role: 'combobox',
    'aria-expanded': open,
    'aria-controls': open ? listboxId : undefined,
    'aria-activedescendant': open ? `${baseId}-opt-${activeIndex}` : undefined,
    'aria-invalid': invalid || undefined,
    'data-empty': selected === undefined || selected.value === '' ? true : undefined,
    'aria-required': required || undefined,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledBy,
    'aria-describedby': ariaDescribedBy,
    title,
  }
  const triggerClass = `input ${chevron ? 'input-chev' : ''} ${size === 'sm' ? 'input-sm' : ''} appearance-none ${className}`
  const ticked = tick && selected !== undefined && selected.value !== ''
  const triggerLabel = (
    <span className="flex min-w-0 items-center gap-2">
      {ticked && (
        <span className="tick" aria-hidden="true"><Icon name="check" size="sm" className="!size-3 !stroke-[3.2]" /></span>
      )}
      <span className="block min-w-0 truncate" title={selected?.label}>{selected?.label ?? ' '}</span>
    </span>
  )

  return (
    <span className="sel-wrap">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        {...triggerProps}
        className={triggerClass}
      >
        {triggerLabel}
      </button>
      {/* Nothing in the app submits a form the browser serialises, but a named
          control that vanishes from the DOM is a trap for whatever does it
          first. */}
      {name && <input type="hidden" name={name} value={current} />}
      {/* pointer-events-none so clicking the chevron still opens the list. */}
      {chevron && (
        <span className={`sel-chev ${size === 'sm' ? 'sm' : ''} ${open ? 'open' : ''}`}>
          <Icon name="chevron-down" size={size === 'sm' ? 'sm' : 'md'} />
        </span>
      )}
      {list}
    </span>
  )
}
