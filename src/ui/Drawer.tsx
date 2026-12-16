import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'
import { useMediaQuery } from '../lib/useMediaQuery'
import { notePanelWidth } from './drawerRoom'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Open non-modal cards, oldest first. Two can stack -- the help pop-out over
 * the record card -- and a document-level Escape must close only the top one,
 * or a single keypress would sweep both away.
 */
const escStack: symbol[] = []

/**
 * Below this (44rem) the panel stops being a panel and becomes the page: a
 * 540 panel on a phone leaves a sliver of unreachable list down one edge,
 * which reads as a broken layout rather than as context. Asked in JS rather
 * than written as a `sm:` class because the `width` prop is an inline style,
 * and no class can outrank one.
 */
const SHEET_BELOW = '(min-width: 44rem)'

/**
 * How many drawers are open. While any is, the root carries
 * `data-drawer-open`, and the standing notice (ui/Toast's dock, in the page
 * column under the bell) keeps its place but is not drawn: it would sit under
 * the drawer, one edge showing past it. It comes
 * back when the last drawer closes.
 */
let openDrawers = 0


function markDrawerOpen(): () => void {
  openDrawers += 1
  document.documentElement.setAttribute('data-drawer-open', '')
  return () => {
    openDrawers = Math.max(0, openDrawers - 1)
    if (openDrawers === 0) document.documentElement.removeAttribute('data-drawer-open')
  }
}

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  /**
   * A status pill beside the title -- the record's verification mark. Kept out
   * of the accessible name on purpose: `aria-labelledby` points at the heading
   * alone, so the dialog announces the provider rather than the provider and
   * the word "Verified".
   */
  badge?: ReactNode
  /** One muted line under the title: what this record is, and where. */
  subtitle?: ReactNode
  /** Defaults to the panel width, 540, and never more than 90vw, so it never covers a narrow viewport whole. */
  width?: string
  /**
   * The record card is not modal: it enters behind one hairline
   * with no scrim, the ledger behind stays readable and its rows stay
   * clickable -- Esc or the close button hand focus back to the source row.
   * Composition drawers (bulk edit) stay modal: they dim, trap Tab and lock
   * the page, because half-finished edits should not race a changing list.
   */
  modal?: boolean
}

export default function Drawer({
  open, onClose, title, children, footer, badge, subtitle, width, modal = true,
}: Props) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const roomForPanel = useMediaQuery(SHEET_BELOW)
  useEffect(() => (open ? markDrawerOpen() : undefined), [open])

  // The panel's width for the toast (ui/drawerRoom), kept while it is open
  // as a panel; a sheet takes the whole screen and notes nothing. Read in
  // the observer's report, after layout, so opening never forces one.
  const [panelId] = useState(() => Symbol('drawer'))
  useEffect(() => {
    const el = panelRef.current
    if (!open || !roomForPanel || !el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => notePanelWidth(panelId, el.offsetWidth))
    ro.observe(el)
    return () => {
      ro.disconnect()
      notePanelWidth(panelId, null)
    }
  }, [open, roomForPanel, panelId])

  // Callers pass inline arrows; depending on onClose directly would re-run
  // the escape effect every parent render.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const restore = document.activeElement as HTMLElement | null
    // Refs are assigned before effects run, so this is the same node the
    // cleanup would have read -- captured here to satisfy exhaustive-deps.
    const panel = panelRef.current
    // Focus starts on the heading, not the close button: a
    // ring on Close the moment a drawer opens reads as "about to close". The
    // heading takes focus without a ring (tabIndex -1, no outline), a screen
    // reader reads the title first, and the next Tab reaches Close, then the
    // body -- keyboard users still start inside the drawer.
    document.getElementById(titleId)?.focus({ preventScroll: true })

    // Only the modal drawer forbids the page behind it to scroll; the record
    // card deliberately leaves the results usable.
    const previousOverflow = document.body.style.overflow
    if (modal) document.body.style.overflow = 'hidden'

    return () => {
      if (modal) document.body.style.overflow = previousOverflow
      // Only pull focus back if it is still inside the drawer (or was dropped
      // on <body> when the panel unmounted). Restoring unconditionally fights
      // the initial focus whenever this effect re-runs without the drawer
      // actually closing -- StrictMode's mount/cleanup/mount being the case
      // that surfaced it -- and it would also yank focus away from wherever
      // the user had since clicked.
      const active = document.activeElement
      const stillInside = panel?.contains(active) ?? false
      if (stillInside || active === document.body || active === null) restore?.focus()
    }
  }, [open, titleId, modal])

  // The non-modal card still closes on Escape wherever focus is -- pressing
  // it with the cursor in the results list is the common path back. Only the
  // top card of a stack answers, so Escape peels one layer at a time.
  useEffect(() => {
    if (!open || modal) return
    const token = Symbol('drawer')
    escStack.push(token)
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (escStack[escStack.length - 1] !== token) return
      onCloseRef.current()
    }
    document.addEventListener('keydown', onEscape)
    return () => {
      const at = escStack.indexOf(token)
      if (at !== -1) escStack.splice(at, 1)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open, modal])

  if (!open) return null

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (!modal || e.key !== 'Tab') return

    // aria-modal hides the rest of the page from a screen reader but does
    // nothing to Tab, so the modal cycle has to be enforced here. The record
    // card skips this: Tab is allowed back out into the ledger.
    const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
    if (!nodes || nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    // The heading holds focus on open but is not in the Tab order, so
    // Shift+Tab from it wraps to the last control as it would from the first.
    const onHeading = document.activeElement === document.getElementById(titleId)
    if (e.shiftKey && (document.activeElement === first || onHeading)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /* The panel (overlays.css `.drawer`): the opaque surface on the
     screen's edge with the float shadow, 540 wide. It comes in 24 from the
     right as it fades up over --ds-motion-slow (the card pull, from
     @starting-style -- opacity and a transform, nothing measured), and the
     reduced-motion rule in base.css drops both. As a full-screen sheet on a
     phone it has no edge line. The body scrolls only while the drawer is open,
     which the one-scrollbar rule allows a drawer. */
  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={modal || undefined}
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      style={roomForPanel ? { width: width ?? 'min(var(--ds-size-panel), 90vw)' } : undefined}
      className={
        'drawer absolute inset-y-0 right-0 flex flex-col overflow-hidden ' +
        (roomForPanel ? '' : 'w-full !border-l-0')
      }
    >
      {/* One scroll region holds the header band and the body: the band is
          sticky on the same opaque surface, so the record scrolls beneath it.
          The band ends in the 2 px green rule. */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {/* role none: portaled to <body>, a bare <header> would be a second
            banner landmark beside the shell's top bar; the dialog is the
            landmark. */}
        <header
          role="none"
          className="drawer-head sticky top-0 z-10 flex flex-wrap items-start justify-between gap-3
            px-6 pt-6 pb-4 max-[30rem]:px-[var(--ds-size-gutterPhone)] max-[30rem]:pt-4"
        >
          {/* Basis 0: the title block never sends Close to a line of its own.
              The title's row is as tall as Close (40, 44 as the phone's
              sheet), so a one-line title centers on the X; a longer one
              starts level with it. */}
          <div className="min-w-0 flex-[1_1_0%]">
            <div className="flex min-h-10 flex-wrap items-center gap-2 max-[44rem]:min-h-[var(--ds-size-touch)]">
              <h2
                id={titleId}
                tabIndex={-1}
                className="text-[length:var(--fs-26)] leading-[1.15] tracking-[var(--ds-type-track-title)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere] !outline-none max-[30rem]:text-[length:var(--fs-22)]"
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <p className="mt-1 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{subtitle}</p>
            )}
          </div>
          {/* The panel close (`.pn-head .iconbtn`): the icon
              button, 40 across, with no box -- a transparent edge, the
              surface-2 wash only under the pointer. As the phone's sheet it
              is the 44 touch target. */}
          <Button
            variant="quiet"
            size="md"
            iconOnly
            icon="x"
            aria-label="Close"
            onClick={onClose}
            className="max-[44rem]:!size-[var(--ds-size-touch)]"
          />
        </header>

        <div className="p-6 max-[30rem]:p-[var(--ds-size-gutterPhone)]">{children}</div>
      </div>

      {footer && (
        <footer role="none" className="drawer-foot flex flex-wrap items-center justify-end gap-2 px-6 py-4 max-[30rem]:px-[var(--ds-size-gutterPhone)]">
          {footer}
        </footer>
      )}
    </div>
  )

  return createPortal(
    modal ? (
      <div className="fixed inset-0 z-50">
        {/* The flat wash, no blur -- fading in with the sheet. */}
        <div className="scrim absolute inset-0" onClick={onClose} aria-hidden="true" />
        {panel}
      </div>
    ) : (
      /* No scrim: a zero-width fixed anchor keeps the card viewport-pinned
         while everything around it stays interactive. As a full-screen sheet
         the anchor has to span the viewport instead -- `w-full` is measured
         against it, and a zero-width parent would collapse the sheet. */
      <div
        className={roomForPanel ? 'fixed inset-y-0 right-0 z-50' : 'fixed inset-0 z-50'}
      >
        {panel}
      </div>
    ),
    document.body,
  )
}
