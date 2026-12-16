import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { STATUS_FG, STATUS_ICONS, type MessageIntent } from './statusIntent'
import { ToastContext } from './toastContext'
import { panelRoom, subscribePanelRoom } from './drawerRoom'
import { createFlipGuard } from './noticeFlipGuard'

// Re-exported (rather than updating every call site) because a large number
// of importers -- several under src/pages, out of scope for this change --
// import `useToast` from this file. The hook itself lives in ./toastContext,
// which exports nothing but the hook and its context, satisfying fast
// refresh there; this file still exports Toast/ToastProvider components plus
// this one pass-through, which fast refresh can't cleanly separate further
// without touching those call sites.
// oxlint-disable-next-line react/only-export-components -- pass-through re-export; real definition lives in ./toastContext, kept here so out-of-scope pages/* importers keep working
export { useToast } from './toastContext'

/** The toast hold (`--ds-motion-toastHold`, 2600 ms). The pointer or
 *  the keyboard on a notice holds it, and it starts its time again on leaving. */
const AUTO_DISMISS_MS = 2600
/** How many notices that expire on their own may wait behind the one on screen. */
const MAX_QUEUED = 3

export interface ToastOptions {
  intent: MessageIntent
  title: string
  body?: string
  action?: { label: string; onClick: () => void }
  /**
   * Stay until the user closes this, with no auto-dismiss timer.
   *
   * For toasts that are backed by server state rather than by something that
   * just happened on screen -- a change request decided while the user was
   * elsewhere. Those are the only record of an outcome, and a few seconds is not
   * long enough to notice one that arrives while you are reading a record.
   */
  persistent?: boolean
  /**
   * A stable identity for a toast that can be announced more than once.
   *
   * Without it the notifications poller would stack a fresh copy of every
   * undismissed notification once a minute. A keyed toast that is already on
   * screen is updated in place instead, so the server stays the source of truth
   * for its content without the stack growing.
   */
  dedupeKey?: string
  /**
   * Fired when this toast is closed -- by the user, not by the auto-dismiss
   * timer or by `closeToast`. Where a persistent toast records its dismissal
   * on the server.
   */
  onClose?: () => void
}

interface ToastItem extends ToastOptions {
  id: number
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(0)

  // Read by `dismiss` so it can find the closing toast's handler without
  // reaching into a state updater, which React re-runs in development and would
  // therefore fire `onClose` -- and its dismiss request -- twice.
  const itemsRef = useRef<ToastItem[]>([])
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  const dismiss = useCallback((id: number) => {
    itemsRef.current.find((t) => t.id === id)?.onClose?.()
    setItems((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const closeToast = useCallback((dedupeKey: string) => {
    setItems((prev) => prev.filter((t) => t.dedupeKey !== dedupeKey))
  }, [])

  const toast = useCallback((options: ToastOptions) => {
    setItems((prev) => {
      // A keyed toast is an identity rather than an event: announcing one that
      // is already on screen updates it in place, keeping its position and its
      // id, instead of stacking a duplicate every time the poller runs.
      if (options.dedupeKey) {
        const at = prev.findIndex((t) => t.dedupeKey === options.dedupeKey)
        if (at !== -1) {
          const next = [...prev]
          next[at] = { ...options, id: prev[at].id }
          return next
        }
      }

      const next = [...prev, { ...options, id: nextId.current++ }]
      // Oldest fall off rather than newest being dropped: the message that
      // explains what just happened is the one worth showing. The cap counts
      // only the waiting ones: the notice already on screen (the first that
      // expires on its own, as the provider picks it below) is never pulled
      // out from under the reader mid-display.
      //
      // The cap applies only to toasts that expire on their own. A persistent
      // one is backed by server state the user still has to act on -- silently
      // dropping it would take it off screen while it stayed undismissed on the
      // server, and the next poll would re-add it and drop it again. Whatever
      // enqueues persistent toasts is responsible for how many it asks for.
      const onScreen = prev.find((t) => !t.persistent)?.id
      const keep = new Set(
        next.filter((t) => !t.persistent && t.id !== onScreen).slice(-MAX_QUEUED).map((t) => t.id),
      )
      return next.filter((t) => t.persistent || t.id === onScreen || keep.has(t.id))
    })
  }, [])

  const api = useMemo(() => ({ toast, closeToast }), [toast, closeToast])

  /* One notice at a time: the rest wait in the queue, in
     order. What just happened on screen goes first -- a notice that is not
     persistent is feedback on the user's own action, and must not sit behind
     a standing server notice they have not dealt with yet; the standing ones
     come back when the queue of fresh ones is empty. */
  const fresh = items.find((t) => !t.persistent)
  const standing = items.find((t) => t.persistent)
  const current = fresh ?? standing
  const waiting = items.length - (current ? 1 : 0)

  /* A standing notice from the bell stays until it is dealt with, so it must
     never sit over a control -- and it must not leave every page an empty
     strip above its first line either. It sits at the top of the page, right-
     aligned under the bell, in a holder in `main`: first in it, over the
     page, wherever the page leaves that corner empty (the notice takes no
     room and the page starts at its normal top); where something of the
     page -- a control, a line of text, a panel -- would be under it, right
     under the page's title row, pushing what follows the title down by its
     own height (never the title: every phone, Search at a desk), or at the
     top where no title row is in the flow. Measured, not guessed: pages differ, and so do
     widths. The holder scrolls with the page, so the notice never reaches the
     top bar or its controls. While fresh feedback has the one visible slot
     the standing notice stays mounted but hidden, holding whichever room it
     had, so the page never jumps under the user's cursor. With no `main`
     (sign-in, tests) it falls back to the fixed corner. */
  const [dockEl] = useState(() => {
    const el = document.createElement('div')
    // shrink-0: inside a flex column (the sign-in main) the holder would
    // otherwise shrink to 0 and the notice would sit over the page.
    el.className = 'relative shrink-0'
    // Named, so a page drawn over the shell (the map page) can keep the notice
    // above it and in reach (styles/map.css, map/MapDirectory.tsx).
    el.dataset.noticeHolder = ''
    return el
  })
  // Read at render on purpose: the notice's host is AppShell's `main`, which
  // exists by the time any standing notice arrives from the server.
  const main = standing ? document.querySelector('main') : null
  useLayoutEffect(() => {
    if (!main) return
    main.prepend(dockEl)
    // A decision that keeps reversing itself is held where it is, with room made (ui/noticeFlipGuard).
    const held = createFlipGuard()
    /* The notice sits inside main, on the page column, so main's scrollbar
       moves it exactly as it moves the column. Decide: over the page, or room
       made for it. */
    const apply = () => {
      /* While the guided tour runs the notice is hidden (the dock's
         [data-touring] rule), so it gets no room either: a reserved height
         would leave an empty band between the top bar and the page under the
         dim. The room comes back when the tour ends. */
      /* The column is the current page's own (`.page`): Search takes the
         full width and other pages a narrower column, so a fixed standard width
         would leave the notice 260 and 40 inside their right edges at 1920.
         The holder takes the page box's width; both are centered in main, so
         the right edges are one. */
      const page = [...main.querySelectorAll<HTMLElement>('.page')].find((el) => !dockEl.contains(el))
      const pageW = page ? page.getBoundingClientRect().width : 0
      if (pageW > 0) dockEl.style.setProperty('--notice-col-w', `${Math.round(pageW * 100) / 100}px`)
      else dockEl.style.removeProperty('--notice-col-w')
      /* Where it docks: first, at the very top, over the page, where that
         corner is empty. Where it is not, the room is never made above the
         page's title: the notice docks under the title row (the shell's
         `.page-head`, when it is drawn in the flow) and makes its room
         there, so the title keeps its own top with or without a notice --
         every phone (the notice is the column's full width) and Search at
         1536 and 1920 (Recent, Saved and How do I… end the title row). With
         no title row in the flow (a record; Search on a short desk screen,
         whose title row leaves the screen) the room is made at the top.
         While the tour runs the holder stays where it is. */
      let covers = false
      if (!document.documentElement.hasAttribute('data-touring')) {
        const head = titleRowOf(main)
        let under: HTMLElement | null = null
        if (noticeWouldCover(main, dockEl, null)) {
          if (head) {
            under = head
            covers = noticeWouldCover(main, dockEl, head)
          } else covers = true
        }
        if (held(`${under ? 'title' : 'top'} ${covers ? 'reserved' : 'over'}`, performance.now())) {
          // Held: it stays where it is, with its room made, so nothing moves.
          covers = true
        } else {
          // Moved only when its place changes: a move re-inserts the holder,
          // which would start the notice's entrance again.
          if (under) {
            if (under.nextElementSibling !== dockEl) under.after(dockEl)
          } else if (main.firstElementChild !== dockEl) main.prepend(dockEl)
          dockEl.setAttribute('data-notice-at', under ? 'title' : 'top')
        }
      }
      const room = dockEl.firstElementChild as HTMLElement | null
      if (covers && room) dockEl.style.setProperty('height', `${room.offsetHeight}px`)
      else dockEl.style.removeProperty('height')
      dockEl.setAttribute('data-notice-room', covers ? 'reserved' : 'over')
    }
    apply()
    /* Again whenever the page under it changes: a new page, its data
       arriving, a resize. Once a frame at most. Attributes are not watched,
       so the holder's own height never re-triggers this. */
    let frame = 0
    const later = typeof requestAnimationFrame === 'function'
      ? (fn: () => void) => requestAnimationFrame(fn)
      : (fn: () => void) => window.setTimeout(fn, 16)
    const cancel = typeof cancelAnimationFrame === 'function'
      ? (id: number) => cancelAnimationFrame(id)
      : (id: number) => window.clearTimeout(id)
    const schedule = () => {
      if (!frame) frame = later(() => { frame = 0; apply() })
    }
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    ro?.observe(main)
    // The holder's own move (above) is no change to the page: it is left out,
    // or every move would ask for another read.
    const mo = new MutationObserver((records) => {
      const own = (r: MutationRecord) =>
        r.type === 'childList' && r.target === main &&
        [...r.addedNodes, ...r.removedNodes].every((node) => node === dockEl)
      if (!records.every(own)) schedule()
    })
    mo.observe(main, { childList: true, subtree: true, characterData: true })
    // The tour starting or ending (components/Tutorial.tsx sets the flag).
    const tour = new MutationObserver(schedule)
    tour.observe(document.documentElement, { attributes: true, attributeFilter: ['data-touring'] })
    /* And once a notice's entrance has finished: no mutation marks it. Its
       first entrance only. A move replays the entrance (the holder is
       re-inserted), and a link in the notice ends a color transition on
       hover: neither is a change to the page. Read again on either, the dock
       would re-decide its place on every replay, and where two places each
       judge the other better (Settings at a desk) the notice would move, its
       entrance run again, and the page bounce for as long as the pointer
       stayed on it. */
    const entered = new WeakSet<Element>()
    const onEntered = (e: TransitionEvent) => {
      const notice = e.target instanceof Element ? e.target : null
      if (!notice?.classList.contains('toast') || entered.has(notice)) return
      entered.add(notice)
      schedule()
    }
    dockEl.addEventListener('transitionend', onEntered)
    return () => {
      dockEl.removeEventListener('transitionend', onEntered)
      ro?.disconnect()
      mo.disconnect()
      tour.disconnect()
      if (frame) cancel(frame)
      dockEl.style.removeProperty('height')
      dockEl.style.removeProperty('--notice-col-w')
      dockEl.removeAttribute('data-notice-room')
      dockEl.removeAttribute('data-notice-at')
      dockEl.remove()
    }
  }, [main, dockEl])
  const docked = standing && main ? standing : null
  const floating = current === docked ? null : current
  // Where the floating notice comes down (usePlacement): from under the bar,
  // centered in the page's room. While a record is open beside the list
  // (ui/drawerRoom) that room runs from the side menu's right edge to the
  // panel's left edge, so the notice crosses neither; where that gap cannot
  // hold the notice on one line (1280, 1024) it comes down inside the panel,
  // under the panel's head, as it does on a phone's sheet.
  const regionRef = useRef<HTMLDivElement>(null)
  const place = usePlacement(floating?.id, regionRef)

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Portalled to <body> so a transformed or overflow-clipped ancestor
          anywhere in the page tree can't capture the fixed positioning. The
          region is always mounted: screen readers announce insertions into a
          live region that already exists, not one that appears with them.
          Feedback on what you just did comes down from under the fax header
          line (the plain toast), centered, and is gone in 2.6 seconds.
          `top` is the bottom of the bar, measured (it grows on a phone);
          the clip takes the top edge
          only, so the notice emerges from beneath the bar while its shadow
          stays whole. Nothing here sits over the phone bar any more. */}
      {createPortal(
        <div
          ref={regionRef}
          role="region"
          aria-label="Notifications"
          style={{ top: place.top, left: place.left || undefined, right: place.right || undefined }}
          className={
            // Held while the guided tour runs (components/Tutorial.tsx sets the flag).
            // The 12 a side grows to the notch's inset on a phone held on its
            // side (index.html's viewport-fit=cover; shell.css "safe areas").
            'pointer-events-none fixed inset-x-0 z-[65] flex justify-center ' + (place.inPanel ? 'px-2 ' : 'pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] ') + '[clip-path:inset(0_-100vw_-100vh_-100vw)] [[data-touring]_&]:invisible ' +
            (floating?.persistent ? 'min-[47.5625rem]:justify-end min-[47.5625rem]:px-6' : '')
          }
        >
          {floating && (
            <ToastSlot
              key={floating.id}
              item={floating}
              waiting={waiting}
              onDismiss={dismiss}
            />
          )}
        </div>,
        document.body,
      )}
      {/* The notice: 8 under the top bar, in a holder that is the page
          column itself. While a drawer is open (ui/Drawer marks the root
          `data-drawer-open`) it keeps its place but is not drawn: it would
          sit under the drawer with an edge showing past it. The holder is
          the page column -- the current `.page`'s own width (measured into
          --notice-col-w; min(--page-w, 100%) before a page is there), centered, and
          its side insets (--page-x, 28 at a desk, 16 on a phone) -- so the
          notice's right edge is the column's right edge at every width, the
          edge the search panel, tabs and record cards line up with (a
          full-width holder would put it 258 right of the column at 1920,
          under the bell). The tokens are px, not rem, so at 125 % text the notice
          still lines up with the column. Absolute at the top of its holder: the holder is 0 tall
          where the page's corner is empty, and as tall as the notice where
          it is not -- the same place for the notice either way. */}
      {docked && createPortal(
        <div
          role="region"
          aria-label="Standing notice"
          data-notice-dock=""
          className={
            'pointer-events-none absolute inset-x-0 top-0 mx-auto flex w-[var(--notice-col-w,min(var(--page-w),100%))] justify-end pt-2 px-[var(--page-x)] [[data-touring]_&]:invisible [[data-drawer-open]_&]:invisible ' +
            // Under a title row (data-notice-at, set above) it keeps 12 from
            // the title, the air the page itself keeps under the title row.
            'max-[47.5rem]:px-[var(--page-x-phone)] [[data-notice-at=title]>&]:pt-3'
          }
        >
          <ToastSlot
            key={docked.id}
            item={docked}
            waiting={current === docked ? waiting : 0}
            onDismiss={dismiss}
            // The spec toast's own 480 cap (BASE), held inside the page
            // column's gutters, so the title reads on one line at a desk.
            className={'!max-w-[min(30rem,100%)]' + (current === docked ? '' : ' invisible')}
          />
        </div>,
        dockEl,
      )}
    </ToastContext.Provider>
  )
}

/** The side padding of the notifications region (12, or the notch's inset where that is wider), each side; inside a panel `px-2`. */
const REGION_PAD = 12

interface Placement {
  /** The line the notice comes down from, in screen px. */
  top: number
  /** The region's left and right insets, in px; 0 = the screen edge. */
  left: number
  right: number
  /** Inside the open panel, under its head: the region keeps 8 a side, not 12. */
  inPanel: boolean
}

/**
 * Where a floating notice comes down, read when it arrives and whenever the
 * window, a drawer or the open panels' width changes.
 *
 * - `top` is where the top bar (the fax header line) ends; 0 where there is no bar (sign-in, tests). It
 *   anchors to the app shell's own bar, the element AppShell marks with
 *   `data-shell-bar` (the top bar, and the phone's fax row). It never looks
 *   at a `.topbar` or `.faxline` anywhere else in the document: the component
 *   gallery draws samples of both, and a notice must not hang from a sample.
 * - With a record open as a desk panel (ui/drawerRoom), the region runs from
 *   the side menu's right edge (`aside.rail`) to the panel's left edge, so the
 *   notice centers between the two. Where that gap cannot hold the notice on
 *   one line (its own width plus the region's padding), the region is the
 *   panel itself and the notice comes down under the panel's head: it never
 *   crosses the side menu and never wraps at a desk.
 * - On a phone the drawer is a full-screen sheet (no panel width): the notice
 *   comes down under the sheet's head -- its title, subtitle and green rule
 *   stay whole.
 */
function usePlacement(
  noticeId: number | undefined,
  regionRef: { readonly current: HTMLDivElement | null },
): Placement {
  const [placement, setPlacement] = useState<Placement>({ top: 0, left: 0, right: 0, inPanel: false })
  useLayoutEffect(() => {
    if (noticeId === undefined) return
    const place = () => {
      let low = 0
      for (const bar of document.querySelectorAll('[data-shell-bar]')) {
        low = Math.max(low, bar.getBoundingClientRect().bottom)
      }
      let left = 0
      const right = panelRoom()
      const lastHead = () => {
        const heads = document.querySelectorAll('[role="dialog"] .drawer-head')
        return heads[heads.length - 1]
      }
      if (right > 0) {
        const rail = document.querySelector('aside.rail')
        const railRight = rail ? rail.getBoundingClientRect().right : 0
        const panelLeft = window.innerWidth - right
        if (railRight > 0 && railRight < panelLeft) left = railRight
        if (panelLeft - left < noticeWidth(regionRef.current) + 2 * REGION_PAD) {
          // Inside, the region keeps 8 a side (px-2), so the copy notice
          // still reads on one line in the 560 panel.
          // Too narrow beside the panel: inside it, under its head.
          const head = lastHead()
          if (head) low = Math.max(low, head.getBoundingClientRect().bottom)
          setPlacement({ top: Math.max(0, Math.round(low)), left: Math.round(panelLeft), right: 0, inPanel: true })
          return
        }
      } else if (document.documentElement.hasAttribute('data-drawer-open')) {
        const head = lastHead()
        if (head) low = Math.max(low, head.getBoundingClientRect().bottom)
      }
      setPlacement({ top: Math.max(0, Math.round(low)), left: Math.round(left), right: Math.round(right), inPanel: false })
    }
    place()
    window.addEventListener('resize', place)
    // A drawer opening or closing, or a panel's width changing, while the notice shows.
    const drawers = typeof MutationObserver === 'undefined' ? null : new MutationObserver(place)
    drawers?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-drawer-open'] })
    const unsubscribe = subscribePanelRoom(place)
    return () => {
      window.removeEventListener('resize', place)
      drawers?.disconnect()
      unsubscribe()
    }
  }, [noticeId, regionRef])
  return noticeId === undefined ? { top: 0, left: 0, right: 0, inPanel: false } : placement
}

/**
 * The floating notice's one-line width (its `w-max`, capped by its own
 * 40rem), read with the region's width out of the way: the notice is
 * measured as itself, not as the room it happens to sit in now. 0 when there
 * is none, or no layout (tests).
 */
function noticeWidth(region: HTMLElement | null): number {
  const toast = region?.querySelector<HTMLElement>('.toast')
  if (!toast) return 0
  const { width, flexShrink } = toast.style
  toast.style.width = 'max-content'
  toast.style.flexShrink = '0'
  const w = toast.offsetWidth
  toast.style.width = width
  toast.style.flexShrink = flexShrink
  return w
}

/** Things on a page the standing notice may not sit over. */
const SOLID = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary', 'label', 'img', 'svg', 'canvas', 'video', 'iframe', 'table'])

function seeThrough(colour: string): boolean {
  return colour === '' || colour === 'transparent' || /[,/]\s*0\)$/.test(colour)
}

/**
 * Whether the standing notice, laid over `main` where its holder would stand
 * -- at main's very top (`under` null) or right under the page's title row
 * (`under`, the shell's `.page-head`) -- would sit over anything of the page,
 * or within 12 of it to its left or below (a floating notice needs less air
 * than the 16 under a band: 12 reads as clear at real size): a control, a
 * line of text, or a box that paints (a panel, a card, a rule) -- except a
 * painted box that begins in the 12 under the notice and not beneath it (a
 * record panel's top edge): that needs no room. Positions are read as the
 * page would stand with no room made, wherever the holder is now and
 * whichever way it is: what follows the holder stands its height higher.
 * Only the branches that reach the notice's corner are walked, so a long
 * results list costs a handful of reads.
 */
function noticeWouldCover(main: HTMLElement, holder: HTMLElement, under: HTMLElement | null): boolean {
  const notice = holder.querySelector<HTMLElement>('[role="status"], [role="alert"]')
  if (!notice) return false
  /* Where the notice rests, not where its entrance has it this frame: it
     comes down 48 from under the bar (`translate`, from @starting-style),
     and a read taken mid-way would put it above the title row, so the room
     would never be made and the notice would settle over Recent and Saved.
     The transition's offset is taken back out. */
  const rest = restingRect(notice)
  if (rest.width === 0 || rest.height === 0) return false
  const GAP = 12
  const room = holder.offsetHeight
  // How far an element stands lower now than it would with no room made.
  const shiftOf = (el: Element) =>
    room > 0 && holder.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING ? room : 0
  // Where the holder's top would be at the candidate place, with no room made.
  let at: number
  if (under) {
    at = under.getBoundingClientRect().bottom - shiftOf(under) + (parseFloat(getComputedStyle(under).marginBottom) || 0)
  } else {
    const cs = getComputedStyle(main)
    at = main.getBoundingClientRect().top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0) - main.scrollTop
  }
  const dy = at - holder.getBoundingClientRect().top
  const n = { left: rest.left, right: rest.right, top: rest.top + dy, bottom: rest.bottom + dy }
  const zone = { left: n.left - GAP, right: n.right, top: n.top, bottom: n.bottom + GAP }
  const hits = (r: { left: number; right: number; top: number; bottom: number; width: number; height: number }, shift: number) =>
    r.width > 1 && r.height > 1 &&
    r.left < zone.right && r.right > zone.left && r.top - shift < zone.bottom && r.bottom - shift > zone.top
  const range = document.createRange()
  const walk = (el: Element): boolean => {
    for (const child of el.children) {
      // The holder itself, and the title row the notice would dock under
      // (it is above the notice there).
      if (child === holder || child === under) continue
      const cs = getComputedStyle(child)
      if (cs.display === 'none') continue
      // `display: contents` (the read-only fieldset round a page) draws no
      // box of its own: look straight through it.
      if (cs.display === 'contents') {
        if (walk(child)) return true
        continue
      }
      const shift = shiftOf(child)
      const r = child.getBoundingClientRect()
      if (!hits(r, shift) || cs.visibility === 'hidden') continue
      const handled =
        SOLID.has(child.localName) || Number(child.getAttribute('tabindex') ?? -1) >= 0 ||
        /^(button|tab|link|checkbox|switch|combobox|textbox)$/.test(child.getAttribute('role') ?? '')
      if (handled) return true
      const paints =
        !seeThrough(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' ||
        parseFloat(cs.borderTopWidth) + parseFloat(cs.borderRightWidth) +
          parseFloat(cs.borderBottomWidth) + parseFloat(cs.borderLeftWidth) > 0
      /* A box that only paints (a panel, a card, a rule) whose top edge sits
         wholly below the notice, in the 12 of air under it, is not under the
         notice: the record page's panel starts there, and 56 px of room for a
         notice that touches nothing would push the whole record down for no
         reason. What is inside it is still read. */
      if (paints && r.top - shift < n.bottom) return true
      for (const node of child.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
        range.selectNodeContents(node)
        for (const line of range.getClientRects()) if (hits(line, shift)) return true
      }
      if (walk(child)) return true
    }
    return false
  }
  return walk(main)
}

/** The shell's title row (AppShell's `.page-head`, a child of `main`) when it
 *  is drawn in the flow: the standing notice may dock right under it. Search
 *  on a short desk screen takes its row out of the flow (compact.css), and a
 *  record has none. */
function titleRowOf(main: HTMLElement): HTMLElement | null {
  const head = [...main.children].find((el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains('page-head'))
  if (!head) return null
  const cs = getComputedStyle(head)
  if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') return null
  return head
}

/** An element's box with its own `translate` / `transform` taken out: where
 *  it stands once its entrance has finished. */
function restingRect(el: HTMLElement): { left: number; right: number; top: number; bottom: number; width: number; height: number } {
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  let dx = 0
  let dy = 0
  const t = (cs.translate || '').trim()
  if (t && t !== 'none') {
    const [x = '0', y = '0'] = t.split(/\s+/)
    dx += parseFloat(x) || 0
    dy += parseFloat(y) || 0
  }
  const m = /^matrix\(([^)]+)\)$/.exec((cs.transform || '').trim())
  if (m) {
    const v = m[1].split(',').map((x) => parseFloat(x))
    dx += v[4] || 0
    dy += v[5] || 0
  }
  return { left: r.left - dx, right: r.right - dx, top: r.top - dy, bottom: r.bottom - dy, width: r.width, height: r.height }
}

function ToastSlot({ item, waiting, onDismiss, className = '' }: {
  item: ToastItem
  waiting: number
  onDismiss: (id: number) => void
  className?: string
}) {
  // Errors stay until dismissed. A failure notice is often the only record of
  // what a request actually returned, and it can land while the user is
  // looking somewhere else on the page.
  //
  // Persistent toasts stay for the same reason and a stronger one: theirs is
  // a server-side record that only a dismiss request clears, so a timer here
  // would hide it while leaving it undismissed -- and the next poll would put
  // it straight back.
  //
  // The clock starts when a notice reaches the screen, not when it joined the
  // queue: a notice that waited its turn still gets its full time.
  const timed = !item.persistent && item.intent !== 'negative'
  // Held while the pointer or the keyboard is on the notice, so a line with an
  // action (Undo) is never taken away mid-reach.
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (!timed || held) return
    const timer = setTimeout(() => onDismiss(item.id), AUTO_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [item.id, timed, held, onDismiss])

  return (
    <div
      className="contents"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Toast {...item} waiting={waiting} onDismiss={() => onDismiss(item.id)} className={className} />
    </div>
  )
}

/* The toast (overlays.css `.toast` on the float `.pop-surface`): one
   line, 48 tall at least, the 15 size, the intent's glyph, the words, then the
   action (Undo, Reload) on the same line, then the count of those waiting and
   the close button. A second sentence (`body`) follows the title on the same
   line in the muted ink. As wide as its words and no wider than 640 or the
   screen less a 16 gutter each side (640: "Fax 920-555-0153 copied. Paste it
   into your fax cover sheet." is one line at a desk; 480 breaks it in two)
   (the close mark is only on a problem or a
   standing notice, so a plain "Copied" or "Sent for review" is the glyph, the
   words and Undo); a phone gets the full width, and a line
   that does not fit wraps rather than cuts. It comes down 48 from under the
   fax header line as it fades up (opacity and a transform, from
   @starting-style); reduced motion drops both. The rule on top is the intent's:
   green, the declined ink for a problem, the caution ink for a warning. */
const BASE =
  'pointer-events-auto pop-surface toast w-max max-w-[min(40rem,calc(100vw-2rem))] ' +
  'max-[47.5rem]:w-full max-[47.5rem]:max-w-none text-[var(--ds-color-ink)]'

/** The count says what it counts: the notices queued behind this one, never
 *  more of what this one reports ("Fax copied · 3 more" read as three more faxes). */
function moreNotices(n: number): string {
  return `${n} more notice${n === 1 ? '' : 's'}`
}

/** A ticket number that ends a title ("… please check #47") stays on one line
 *  with the two words before it: the spaces between them are no-break spaces,
 *  so a narrow notice never leaves "#47" (or "check #47") alone on a line. */
function keepTail(title: string): string {
  return title.replace(/ (\S+) (#\d+)$/, '\u00a0$1\u00a0$2')
}

interface Props extends ToastOptions {
  onDismiss?: () => void
  className?: string
  /** How many more notices are waiting their turn behind this one. */
  waiting?: number
}

export default function Toast({ intent, title, body, action, persistent, onDismiss, waiting = 0, className = '' }: Props) {
  /* The toast is the words and the action, and goes by itself. A
     close mark is for the notices that do not: a problem, and a standing
     notice backed by the server, which only a close clears. */
  const stays = persistent === true || intent === 'negative'
  const actionButton = action && (
    <button
      type="button"
      onClick={action.onClick}
      className={
        'focus-inset shrink-0 whitespace-nowrap rounded-[var(--ds-radius-s)] px-1 text-[length:var(--fs-15)] font-semibold ' +
        'text-[var(--ds-color-accent)] underline decoration-transparent underline-offset-4 transition-colors ' +
        'hover:decoration-[var(--ds-color-accent)]'
      }
    >
      {action.label}
    </button>
  )
  return (
    <div
      role={intent === 'negative' ? 'alert' : 'status'}
      data-intent={intent}
      className={`${BASE} ${className}`}
    >
      {/* Colour on the wrapper: `.icon { color: inherit }` is unlayered. The
          glyph and the word carry the intent; the color only agrees. */}
      <span className={`shrink-0 ${STATUS_FG[intent]}`}>
        <Icon name={STATUS_ICONS[intent]} size="lg" className="![stroke-width:2.4]" />
      </span>
      <span className="sr-only">{intent === 'negative' ? 'Problem: ' : ''}</span>
      {/* Balanced wrapping: a title that breaks breaks into even lines, and
          the ticket number at its end is held to the two words before it
          (`keepTail`), so "please check #47" is never split. On a phone the
          count is the message's last line, a line of its own under the words
          ("3 more notices"), instead of taking a column, so the words keep the
          width (as a column at 390 with 125 % text the title would read
          "ReferralFinderX: Fixed," / "please check" / "#47 · 2 more
          notices"). That line stands on its own, so it carries no dot: no
          line starts or ends on one. */}
      <p className="min-w-0 flex-1 font-semibold leading-snug [text-wrap:balance]">
        {keepTail(title)}
        {body && <span className="font-normal text-[var(--ds-color-muted)]">{' '}{body}</span>}
        {waiting > 0 && (
          <span data-more-notices="line" className="num hidden whitespace-nowrap text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)] max-[47.5rem]:block">
            {moreNotices(waiting)}
          </span>
        )}
      </p>
      {actionButton}
      {waiting > 0 && (
        <span data-more-notices="column" className="num shrink-0 whitespace-nowrap text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)] max-[47.5rem]:hidden">
          {moreNotices(waiting)}
        </span>
      )}
      {onDismiss && stays && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={
            // Full ink, not muted. The muted gray measured fine, but a thin
            // glyph reads far fainter light-on-dark than the ratio suggests, and
            // the evidence was in the data: 184 undismissed notifications across
            // three Masters, one of them with 78 and not a single dismissal. A
            // control nobody presses is a control nobody can see. The hover
            // tone makes it read as a button rather than a mark in the corner.
            // On a phone it is the 44 touch target, its extra height taken
            // back by negative margins so the notice keeps its height.
            'hit-24 -mr-1 grid size-8 shrink-0 place-items-center rounded-[var(--ds-radius-m)] text-[var(--ds-color-ink)] ' +
            'max-[47.5rem]:-my-1.5 max-[47.5rem]:-mr-2 max-[47.5rem]:size-[var(--ds-size-touch)] ' +
            'transition-colors hover:bg-[var(--ds-color-surface-2)]'
          }
        >
          <Icon name="x" size="md" />
        </button>
      )}
    </div>
  )
}
