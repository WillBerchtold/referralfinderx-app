import { cloneElement, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactElement, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon, { type IconName } from './Icon'
import { OPT, OPT_HOVER, POP_ENTER, POP_SURFACE } from './controlStyles'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Whether the entries below are in a menu. A pop-over that is a menu says so
 * (`true`) and its entries are `menuitem`s; one that is a dialog holding a
 * form, a switch or a list of choices says `false`, and an entry in it, or one
 * drawn with no pop-over around it (a step of a form), stays a plain button --
 * a `menuitem` with no `menu` above it is a fault.
 */
const MenuContext = createContext(false)

/** The entries arrow keys move between. */
const ENTRIES = '[role="menuitem"]:not(:disabled),[role="menuitemcheckbox"]:not(:disabled),[role="menuitemradio"]:not(:disabled)'

interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName
  /** A right-aligned count in tabular figures (`.mi .end`). */
  count?: ReactNode
  /** The declined ink; place below a <MenuRule />. */
  destructive?: boolean
}

/**
 * One entry in a pop-over menu: `.mi` (overlays.css `.opt`) --
 * 40 tall, 16 across, the 15 size in full ink, the 17 glyph in the muted ink,
 * the surface step on hover with the content nudged 3. A destructive entry
 * wears the declined ink, glyph and word, below a <MenuRule />. Every
 * overflow menu in the app is this row, so there is one overlay language.
 * `role="menuitem"` inside a menu (see <Popover menu>; `menuitemradio` when it
 * carries `aria-pressed`); a pass-through `role`
 * wins, and inside a pop-over that is a dialog, or in no pop-over, it is a
 * plain button.
 */
export function MenuItem({
  icon,
  count,
  destructive = false,
  className = '',
  children,
  ...props
}: MenuItemProps) {
  const inMenu = useContext(MenuContext)
  /* An entry that is on or off (`aria-pressed`, the chosen sort) is a
     `menuitemradio` in a menu, which says it with `aria-checked`. */
  const pressed = props['aria-pressed']
  const radio = inMenu && pressed !== undefined
  return (
    <button
      type="button"
      role={radio ? 'menuitemradio' : inMenu ? 'menuitem' : undefined}
      data-menu-entry=""
      className={
        `${OPT} ${OPT_HOVER} cursor-pointer ` +
        'disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent ' +
        (destructive ? '!text-[var(--ds-color-no)] ' : '') +
        className
      }
      {...props}
      {...(radio ? { 'aria-pressed': undefined, 'aria-checked': pressed } : null)}
    >
      {icon && (
        /* Colour on the wrapper: `.icon { color: inherit }` is unlayered. */
        <span className={`shrink-0 ${destructive ? '' : 'text-[var(--ds-color-muted)]'}`}>
          <Icon name={icon} size="md" px={17} />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-left">{children}</span>
      {count !== undefined && (
        <span className="num ml-auto shrink-0 whitespace-nowrap text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
          {count}
        </span>
      )}
    </button>
  )
}

/** The rule destructive entries sit below (a menu's separator). */
export function MenuRule() {
  return <div className="opt-rule" role="separator" />
}

interface Props {
  open: boolean
  onClose: () => void
  /** Cloned so the trigger advertises the popover it owns. */
  trigger: ReactElement<{ 'aria-expanded'?: boolean; 'aria-haspopup'?: 'dialog' | 'menu' }>
  children: ReactNode
  /** `end` right-aligns the panel to the trigger, for triggers near the edge. */
  align?: 'start' | 'end'
  /**
   * Which side of the trigger the panel opens on: `bottom` (the default), or
   * `top` for a trigger at the foot of a box -- the record's More actions,
   * in the record's foot, where a panel opening down would run past the
   * screen's bottom edge.
   */
  side?: 'bottom' | 'top'
  ariaLabel?: string
  /**
   * The small head over the entries (`.pop-h`, "This office"):
   * the 13 size in the muted ink. It also names the panel when there is no
   * `ariaLabel`.
   */
  heading?: ReactNode
  /**
   * Whether the panel is a menu: `role="menu"`, the trigger says `menu`, and
   * Up and Down (Home and End) move between the entries. Left out, it is a
   * menu when everything in it that can be pressed is a <MenuItem> (the
   * overflow menu); a panel with a form, a switch or a segmented control is a
   * dialog. Say `false` to keep a list of <MenuItem>s a dialog.
   */
  menu?: boolean
  className?: string
  /**
   * Render the panel into <body>, pinned to the trigger.
   *
   * For a trigger inside a box that clips -- Choose Columns lives in the
   * results table's sticky header row, whose cells are `overflow-hidden` so a
   * long column name ends in an ellipsis rather than in the next column. An
   * absolutely positioned panel would be clipped there too. Off by default: an
   * ordinary popover positions itself against its trigger and has nothing to
   * escape.
   */
  portal?: boolean
}

/**
 * The nearest box around the element that clips sideways (its overflow-x set
 * to anything but visible), short of <body>; null when only the screen does.
 */
function clipBox(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (getComputedStyle(node).overflowX !== 'visible') return node
  }
  return null
}

export default function Popover({
  open,
  onClose,
  trigger,
  children,
  align = 'start',
  side = 'bottom',
  ariaLabel,
  heading,
  menu,
  className = '',
  portal = false,
}: Props) {
  const headId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState<CSSProperties>()

  /**
   * Pin a portalled panel under its trigger, and keep it there while the page
   * or any scroll container beneath it moves -- `true` on the listener so a
   * scroll inside the table reaches this too. Layout effect so it is placed
   * before the browser paints rather than jumping into position after.
   */
  useLayoutEffect(() => {
    if (!open || !portal) return
    const place = () => {
      const r = rootRef.current?.getBoundingClientRect()
      if (!r) return
      const edge = side === 'top' ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }
      setPinned(
        align === 'end'
          ? { position: 'fixed', ...edge, right: Math.max(16, window.innerWidth - r.right) }
          : { position: 'fixed', ...edge, left: Math.max(16, Math.min(r.left, window.innerWidth - 16)) },
      )
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, portal, align, side])

  /**
   * Keep an ordinary (not portalled) panel on the screen: a 16 gutter each
   * side, as `max-w-[calc(100vw-2rem)]` already keeps its width. A trigger
   * near the left edge with an `end` panel, or near the right with a `start`
   * one, would otherwise open the panel off-screen -- the office "More
   * actions" menu at x = -183 on a 375 phone. The shift is
   * worked out from the trigger and the panel's width alone, so it never
   * feeds back on itself. Nothing moves while the panel fits.
   *
   * Inside a box that clips sideways the panel also keeps 8 in from that
   * box's edges: in the search drawer the record's actions row wraps, the
   * "How do I…?" link lands alone at the drawer's left, and its `end` list
   * would run past the drawer's left edge, cutting every title down to its
   * last few letters. With no such box, only the screen counts.
   *
   * Worked out again whenever the contents change: a pick can lay the page
   * out anew under the open panel (a picked filter takes a row of its own),
   * and the old shift would then push it out of its box.
   */
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    if (!open || portal) return
    const place = () => {
      const panel = panelRef.current
      const root = rootRef.current
      const vw = document.documentElement.clientWidth
      const w = panel?.offsetWidth ?? 0
      if (!panel || !root || !vw || !w) return
      const r = root.getBoundingClientRect()
      const left = align === 'end' ? r.right - w : r.left
      let lo = 16
      let hi = vw - 16
      const clip = clipBox(root)
      if (clip) {
        const box = clip.getBoundingClientRect()
        lo = Math.max(lo, box.left + 8)
        hi = Math.min(hi, box.right - 8)
      }
      // A panel wider than the room keeps its left edge at the room's left.
      const wanted = Math.max(lo, Math.min(left, hi - w))
      setShift(Math.round(wanted - left))
    }
    place()
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      setShift(0)
    }
  }, [open, portal, align, children])

  /* A menu, said or found: with `menu` left out, a panel whose pressable
     things are all menu entries is one. Read from the panel before its first
     paint, so the roles are on it when it appears (an entry says so with
     `data-menu-entry`, as its own role is only there once the menu is). */
  const [found, setFound] = useState(false)
  useLayoutEffect(() => {
    if (!open || menu !== undefined) return
    const panel = panelRef.current
    if (!panel) return
    const all = panel.querySelectorAll(FOCUSABLE)
    setFound(all.length > 0 && panel.querySelectorAll('[data-menu-entry]:not(:disabled)').length === all.length)
  }, [open, menu, children, pinned])
  const isMenu = menu ?? found

  // Callers pass an inline arrow for onClose; depending on it directly would
  // tear down and re-run this effect on every parent render, throwing focus
  // back to the first field mid-interaction.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  /**
   * Escape closes this popover and goes no further. `isDefaultPrevented()` is
   * true when a Select/SearchSelect inside just used Escape to close its own
   * list -- that press closes the list only, and `stopPropagation()` keeps it
   * from reaching the document, where a non-modal record `Drawer` behind this
   * popover would otherwise peel too. Only while open: the root wraps the
   * trigger, and a closed popover's trigger must let Escape through to
   * whatever is behind it.
   */
  const onEscapeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && open && !e.isDefaultPrevented()) {
      e.stopPropagation()
      onCloseRef.current()
    }
  }

  /* A menu's keys: Down and Up go to the next and the previous entry and wrap
     round the ends, Home and End go to the first and the last. Anything else
     (Tab, Enter, Space, Escape) does what it does anywhere. */
  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    onEscapeKeyDown(e)
    if (!isMenu || e.defaultPrevented) return
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const entries = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(ENTRIES) ?? [])
    if (entries.length === 0) return
    const at = entries.indexOf(document.activeElement as HTMLElement)
    const to =
      e.key === 'Home' ? 0
      : e.key === 'End' ? entries.length - 1
      : e.key === 'ArrowDown' ? (at + 1) % entries.length
      : (at <= 0 ? entries.length - 1 : at - 1)
    e.preventDefault()
    entries[to].focus()
  }

  useEffect(() => {
    if (!open) return
    const restore = document.activeElement as HTMLElement | null
    const panel = panelRef.current

    // Opening a panel and leaving focus behind it means a keyboard user tabs
    // through the whole page before reaching what they just opened.
    // Without scrolling: the panel is already placed on screen, and a scroll
    // here would move a record in the search drawer under its own open list,
    // so the list's placement would no longer match its link.
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? panel)?.focus({ preventScroll: true })

    // The root wraps the trigger too, so clicking the trigger to dismiss closes
    // here and does not immediately re-open on the click handler. A portalled
    // panel is not inside the root, so it has to be asked separately -- without
    // this, clicking a checkbox in the panel would dismiss it.
    const closeIfOutside = (e: MouseEvent) => {
      const target = e.target as Node
      // A Select/SearchSelect inside the panel drops its list on <body>, so a
      // click on an option is outside both refs above -- and must not read as
      // a click outside the popover.
      if (target instanceof Element && target.closest('[data-overlay-portal]')) return
      if (rootRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      onCloseRef.current()
    }
    // Fallback for focus outside the popover; the panel's own onKeyDown below
    // handles the ordinary case and stops the press before it reaches here.
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current()
    }
    document.addEventListener('mousedown', closeIfOutside)
    document.addEventListener('keydown', closeOnEscape)

    return () => {
      document.removeEventListener('mousedown', closeIfOutside)
      document.removeEventListener('keydown', closeOnEscape)
      // Focus goes back to the trigger, but only if it is still inside the
      // panel that is closing (or was dropped on <body>) -- if the user has
      // already clicked elsewhere, yanking it back is worse than leaving it.
      const active = document.activeElement
      if (!active || active === document.body || (panel && panel.contains(active))) restore?.focus()
    }
  }, [open])

  /* The pop-over (overlays.css `.pop-surface`): the opaque float
     with its green rule, 8 above and below, opening from its top edge over
     --ds-motion-base (opacity and a transform only), never wider than the
     screen less a 16 gutter each side.
     z-[60] for the same reason Select's list is: a portalled card lands on
     <body>, and every drawer (record card, help pop-out, add-office, bulk
     edit) is z-50. At z-40 a card opened from inside a drawer draws behind
     it and the trigger looks dead.
     Tutorial is z-[60] and idle-timeout z-[70]; a card need not outrank
     those. Harmless for the non-portalled case, which stacks inside its own
     parent. */
  const CARD = `${POP_SURFACE} ${POP_ENTER} z-[60] max-w-[calc(100vw-2rem)]`

  const panelNode = open && (
    <div
      ref={panelRef}
      role={isMenu ? 'menu' : 'dialog'}
      aria-label={ariaLabel}
      aria-labelledby={heading && !ariaLabel ? headId : undefined}
      tabIndex={-1}
      onKeyDown={onMenuKeyDown}
      style={portal ? pinned : shift === 0 ? undefined : align === 'end' ? { right: -shift } : { left: shift }}
      className={
        portal
          ? `${CARD} ${className}`
          : `absolute ${side === 'top' ? 'bottom-full mb-1 origin-bottom' : 'top-full mt-1'} ${CARD} ${align === 'end' ? 'right-0' : 'left-0'} ${className}`
      }
    >
      {heading && <p id={headId} className="pop-h" role="presentation">{heading}</p>}
      <MenuContext.Provider value={isMenu}>{children}</MenuContext.Provider>
    </div>
  )

  return (
    <div ref={rootRef} className="relative inline-flex" onKeyDown={onEscapeKeyDown}>
      {cloneElement(trigger, { 'aria-expanded': open, 'aria-haspopup': isMenu ? 'menu' : 'dialog' })}
      {/* A portalled panel waits for its first measurement, so it never paints
          once at the top-left corner and then jumps to the trigger. */}
      {portal
        ? panelNode && pinned && createPortal(panelNode, document.body)
        : panelNode}
    </div>
  )
}
