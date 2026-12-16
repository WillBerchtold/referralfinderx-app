import { startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useContext } from 'react'
import type { KeyboardEvent, ReactNode, WheelEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { AuthContext } from '../auth/authContext'
import { stripOwnCode } from '../lib/orgPath'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import { POP_SURFACE } from '../ui/controlStyles'
import { useMediaQuery } from '../lib/useMediaQuery'
import { promptInstall, useInstall } from '../lib/installPrompt'
import { forScreen, INSTALL_CHAPTER, installCopy, type Side, type TourChapter, type TourMode, type TourStep } from '../lib/tutorial'
import {
  EDGE, HOLE_PAD, NOTE_GAP, clipBox, dimPanels, holeFor, needsScroll, noteShortfall, placeNote, placeOver, scrollDelta, scrollMargin, sheetEdge,
  sheetHole, sheetScroll, unionBox, type Box, type Span,
} from './tour/geometry'
import { aheadHas, clampPos, doneAhead, isFirst, isLast, nextPos, routeMatches, shownSteps, startPos, type Pos } from './tour/walk'

/**
 * The guided tour: coach marks over the real screen.
 *
 * The page dims except the one thing a step is about; a small note with an
 * arrow sits beside it (a bottom sheet on a phone, which moves to the top
 * rather than cover the thing it explains -- unless that is taller than the
 * room at either edge, when the top, where reading starts, stays clear and
 * the cut-out ends above the sheet, under the last whole card that fits).
 * The steps, chapters and copy are
 * `lib/tutorial.ts`; the placement maths is `tour/geometry.ts`.
 *
 * **Drawn with transforms.** The dimming is four 1-pixel panels scaled
 * around the cut-out, and the note is translated -- one requestAnimationFrame
 * loop reads the target's box and writes transforms only when something
 * moved, so following a target while the page scrolls costs no React render
 * and no layout of the page. The loop reads before it writes in every frame,
 * and reads at all only while the page is changing (a mutation, a scroll, a
 * resize, a transition), with a look now and then besides: a tour resting on
 * a still page forces no style or layout work frame after frame.
 *
 * **Calm between steps.** A step appears once, in place: its cut-out fades
 * open and its ring and note fade in (opacity only, --t-fast), after its
 * target has turned up and stopped moving -- and, on a step that opened
 * another page, after that page's panels have loaded in -- with a cap, so
 * there is never a dead pause. Between two steps on one page the note glides.
 *
 * **Never a dead end.** A target that doesn't turn up (a button this level
 * doesn't have, a view the person isn't in) skips its step in the direction
 * of travel; the last step falls back to a centered note instead. While a
 * step's target is being looked for, the page dims whole and the note stays
 * out of sight, so a step that skips never shows its words.
 *
 * **Never sends.** Outside a hands-on step the cut-out carries a transparent
 * blocker, so a step pointing at Send, Approve or Submit can show the button
 * without the press getting through; the dimmed page takes no clicks either.
 * A hands-on step opens the cut-out and waits for the person to do the thing
 * (or offers Show me), then moves on by itself.
 *
 * Not modal: a hands-on step needs the page. Focus moves to the note on each
 * step the person moved to (not when a step they just did moves them on, so
 * an open picker keeps its cursor), a live region reads the step out, arrows
 * move, and Escape pauses. Reduced motion: base.css turns every transition
 * off, and scrolling here jumps instead of gliding.
 */
interface Props {
  chapters: TourChapter[]
  open: boolean
  /** The chapter to begin at; null for the first. Read when the tour opens. */
  startAt: string | null
  mode: TourMode
  /** A chapter began -- the host saves it as the place to resume. */
  onChapter: (id: string) => void
  /**
   * The step on screen: each step as it begins, and null
   * when the tour closes. The host draws a write step's sample panel from
   * it, and marks the Appearance step done.
   */
  onStep?: (at: TourAt | null) => void
  /** Pause (required mode): keep the place, close. */
  onPause: (id: string) => void
  /** Finished the last step, or Skip (skippable mode) ended it. */
  onFinish: (skipped: boolean) => void
}

/** Which step is on: its chapter's id and its own key. */
export interface TourAt { chapter: string; step: string }

export default function Tutorial(props: Props) {
  if (!props.open || props.chapters.length === 0) return null
  return createPortal(<TourRun {...props} />, document.body)
}

/** How long a step waits for its target before skipping it. */
const FIND_MS = 1200
/**
 * A step whose target is the results waits for them while the page is still
 * reading them (a live search can take seconds), up to this long,
 * rather than skipping the step. Past a moment it says so, calmly, in the
 * note ("Loading results…") instead of dimming the page with no words.
 */
const LOAD_WAIT_MS = 15_000
const LOADING_NOTE_AFTER_MS = 400
/** ...longer when the step just opened another page. */
const FIND_AFTER_ROUTE_MS = 3500
/**
 * A finished hands-on step moves on after this, so the person sees "Done"
 * with its check mark: long enough to read as a confirmation, short enough
 * not to feel like a wait.
 */
const DONE_PAUSE_MS = 250
/** What the person does that can finish a step (`Live.acted`). */
const ACTED_ON = ['pointerdown', 'click', 'keydown'] as const
/** The arrow is a 12 square turned 45°; this is half its side. */
const ARROW_HALF = 6
/**
 * A target still moving (a drawer sliding in, a card rising, a page's
 * panels loading in) this long after it turned up is drawn where it is, so a
 * step never waits on it for a dead pause. Longer on a page the step opened.
 */
const SETTLE_MS = 300
const SETTLE_AFTER_ROUTE_MS = 420
/**
 * While a target on the same page settles, the last step's drawing stays up
 * this long (a frame or three) rather than the page dimming whole and
 * lighting again: a blink on every Next. Past it, the step holds.
 */
const KEEP_MS = 60
/**
 * The tour glide (320 ms, --ds-motion-slow):
 * how long a note moving between two places on one page keeps its transform
 * transition on -- the glide and a frame or two to land.
 */
const GLIDE_HOLD_MS = 360
/** How long after a target turns up its entrance (`rise`) may still be carrying it. */
const ENTRANCE_MS = 1200
/**
 * The loop runs frame by frame only while something may have moved: a new
 * step, a change to the page, a scroll, a resize, a transition or animation,
 * and for this long after the last of them. Otherwise it stops, and looks
 * once every `POLL_MS` all the same, for what no event tells of -- so a tour
 * resting on a still page costs next to nothing.
 */
const WAKE_MS = 250
const POLL_MS = 250
/** While awake, how often (in frames) it checks which later steps are done already. */
const AHEAD_EVERY = 12
/** After Show me moves the tour on, how many frames it watches for a record taking focus. */
const RECLAIM_FRAMES = 20
/** Scrolls the loop makes at most to bring one target into view. */
const MAX_SCROLLS = 3
/** Frames a scrolled target must hold still before it counts as arrived. */
const SCROLL_STILL_FRAMES = 3
/** The longest the loop waits for a scroll to end before it measures anyway. */
const SCROLL_WAIT_MS = 1600
/** How long a smooth scroll may take to start moving the target. */
const SCROLL_START_MS = 300

/** Per-step state the frame loop reads and writes, outside React. */
interface Live {
  key: string
  status: 'finding' | 'found' | 'missing' | 'none'
  /** When the step began. */
  since: number
  deadline: number
  targets: string[]
  also: string[]
  /** A step with no target: what its note sits clear of. */
  clear: string[]
  /** ...and what it never covers when it sits over the first of those. */
  avoid: string[]
  side?: Side
  el: HTMLElement | null
  /** What scrolls the target (main, a drawer's body), or null for a fixed one. */
  scroller: HTMLElement | null
  /**
   * What sticks to the top of that scroller above the target (a results
   * group's band, a table's column header): the target is only seen below
   * them, so it is scrolled to below them and its ring never lands on them.
   */
  stuck: HTMLElement[]
  /** The target's cut-out this frame before it is cut to what can be seen of it. */
  full: Box | null
  /** Nothing scrolls the target (the phone's tab bar, held at the foot by the shell): no outset off a screen edge it sits on. */
  pinned: boolean
  /** The step opened another page: it shows only once that page has drawn. */
  route: boolean
  /** When the target turned up (0 before). */
  foundAt: number
  /**
   * The target has held still for two frames running and nothing is moving
   * it (a drawer's entry slide, a card's rise, the page's panels loading in
   * are over), so its box can be trusted to scroll by and draw at.
   */
  settled: boolean
  /** The last box measured while settling, as a string. */
  lastBox: string
  /**
   * The step's first drawing: 1 while the cut-out is laid dark over its
   * place, 2 once it has faded open (with the ring, and the note if it was
   * out of sight); 0 before.
   */
  opened: 0 | 1 | 2
  /**
   * Scrolls the loop has made to bring the target into view, and while one
   * runs: when it began, the box it started from, and the box last frame
   * with how many frames running it has held still (the scroll is over once
   * it holds still). A long smooth scroll under the office list could end
   * short of the target (Export at 1536): it
   * is measured again once it ends and finished with a jump.
   */
  scrolls: number
  scrollAt: number
  scrollFrom: string
  scrollBox: string
  scrollStill: number
  sheetScrolled: boolean
  /**
   * A phone's target taller than the room the sheet leaves above it: its top
   * goes to the top limit, the sheet stays at the
   * foot, in thumb reach, and the ring is cut at the sheet.
   */
  tall: boolean
  /** A sample panel: the lit hole is the panel's own box, flush. */
  flush: boolean
  /** Scrolled (or decided not to) so a note with no room gets its gap. */
  noteScrolled: boolean
  /** The cut-out last frame, and how many frames running it has held still. */
  lastHole: string
  still: number
  doneSel: string | null
  /** A step that reads its result from the page once done (`doIt.reads`), and the words last read. */
  reads: string | null
  readText: string
  checked: boolean
  done: boolean
  /**
   * The person pressed or typed since this step began. A done mark found at
   * the step's first check is "done on arrival" (skipped unseen) only while
   * this is false: a press that lands between the step being drawn and that
   * first check finished the step here, so it is shown done.
   */
  acted: boolean
  frame: number
  /** The note has been drawn for this step: the person saw it. */
  seen: boolean
  /** The note says "Loading results…" while the target is still being read. */
  loading: boolean
  /**
   * A phone's tall target: its cards and ruled rows, measured once from its
   * own top, so the cut-out above the sheet can end between two of them.
   * Measured again when its size changes (its charts or panels loading in).
   */
  spans: Span[] | null
  spansFor: string
}

const blankLive = (): Live => ({
  key: '', status: 'none', since: 0, deadline: 0, targets: [], also: [], clear: [], avoid: [], el: null, scroller: null, stuck: [], full: null, pinned: false,
  route: false, foundAt: 0, settled: false, lastBox: '', opened: 0,
  scrolls: 0, scrollAt: 0, scrollFrom: '', scrollBox: '', scrollStill: 0, sheetScrolled: false, tall: false, flush: false, noteScrolled: false, lastHole: '', still: 0,
  doneSel: null, reads: null, readText: '', checked: false, done: false, acted: false, frame: 0, seen: false, loading: false, spans: null, spansFor: '',
})

/**
 * A phone's action row: Pause and the group on one line where they fit it;
 * else Pause goes up beside the dots (`data-tight`, the note's grid), so the
 * row never breaks in two. The buttons keep their own widths either way, so
 * the sum is the same in both. Run by the frame loop, and before paint on
 * every render, so a new step's buttons never show for a frame in two rows
 * (Start with a filter at 360 would otherwise take two frames).
 */
function fitPhoneActs(note: HTMLElement): void {
  const acts = note.querySelector<HTMLElement>('[data-tour-acts]')
  const pauseButton = note.querySelector<HTMLElement>('[data-tour-pause]')
  if (!acts || !pauseButton) return
  const cs = getComputedStyle(note)
  const room = note.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
  const gap = parseFloat(getComputedStyle(acts).columnGap) || 0
  const kids = [...acts.children] as HTMLElement[]
  const row = pauseButton.offsetWidth + kids.reduce((w, k) => w + k.offsetWidth, 0) + gap * kids.length
  const tight = room > 0 && row > room + 0.5
  if (tight !== ('tight' in note.dataset)) {
    if (tight) note.dataset.tight = ''
    else delete note.dataset.tight
  }
}

/**
 * Focus an app gave to the title of something that just opened (the record
 * card focuses its heading): not a place the person is typing, so the tour
 * may take it back. A picker's search box or a form field is left alone.
 */
function isOpenedTitle(el: Element | null): boolean {
  return Boolean(el && /^H[1-6]$/.test(el.tagName))
}

/**
 * Closes what an earlier chapter left open: Escape to every open dialog
 * but the tour's own note, and once to the page for the non-modal record
 * card. Nothing is sent by closing; a change being composed is dropped.
 */
function closeOverlays(): void {
  const escape = (target: EventTarget) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  document.querySelectorAll('[role="dialog"]:not([data-tour-note])').forEach(escape)
  escape(document)
}

/** The first target that is on the page and has a box. */
function firstShown(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (el.getClientRects().length > 0) return el
    }
  }
  return null
}

/**
 * A cut-out round a target fixed to a screen edge (the phone's tab bar at
 * the foot): no outset on the side facing the page, so no strip of the page
 * (an empty-state icon above the Tickets tab) shows bright inside the ring.
 * The bar's own edge is the ring's edge there.
 */
function edgeHole(hole: Box, box: Box, view: { w: number; h: number }): Box {
  let { y, h } = hole
  if (box.y + box.h >= view.h - 1 && box.y > y) {
    h -= Math.floor(box.y) - y
    y = Math.floor(box.y)
  }
  if (box.y <= 1 && box.y + box.h < y + h) h = Math.ceil(box.y + box.h) - y
  return { ...hole, y, h: Math.max(0, h) }
}

/**
 * The left edge of an open panel laid along the screen's right edge beside
 * the page (a computer's record drawer); null when none, or when it fills the
 * screen (a phone's).
 */
function sideDrawerLeft(view: { w: number }): number | null {
  for (const d of document.querySelectorAll('[role="dialog"]:not([data-tour-note])')) {
    const b = d.getBoundingClientRect()
    if (b.width > 0 && b.height > 0 && b.right >= view.w - 1 && b.left > EDGE) return b.left
  }
  return null
}

/** The nearest ancestor that scrolls: `main`, a drawer's body, an open picker's list. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY
    if (y === 'auto' || y === 'scroll') return p
  }
  return null
}

/**
 * The sticky boxes that sit over a target when its scroller moves it up: in
 * each box between the target and its scroller, the children laid before the
 * one holding the target that stick by their top (without them the tour can
 * scroll an office's name under its group's band at 360 wide and 125 % text,
 * and the ring lights the band). Read once, when the target is found.
 */
function stuckAbove(el: HTMLElement, scroller: HTMLElement | null): HTMLElement[] {
  const out: HTMLElement[] = []
  if (!scroller) return out
  for (let branch = el; branch !== scroller && branch.parentElement; branch = branch.parentElement) {
    for (let c = branch.parentElement.firstElementChild; c && c !== branch; c = c.nextElementSibling) {
      if (!(c instanceof HTMLElement)) continue
      const cs = getComputedStyle(c)
      if (cs.position === 'sticky' && cs.top !== 'auto') out.push(c)
    }
  }
  return out
}

/**
 * The line the target's sticky boxes end at, in viewport pixels, or -Infinity
 * with none: each one's bottom where it sticks (the scroller's top, plus its
 * `top`, plus its height), or higher while the end of its own box is pushing
 * it up. One still lower down the page (not stuck yet) sits above the target
 * anyway, so only its stuck place counts.
 */
function stuckLine(L: Live): number {
  if (!L.scroller || L.stuck.length === 0) return -Infinity
  const top = L.scroller.getBoundingClientRect().top + L.scroller.clientTop
  let line = -Infinity
  for (const s of L.stuck) {
    if (!s.isConnected) continue
    const r = s.getBoundingClientRect()
    if (r.height === 0) continue
    const stuckAt = top + (parseFloat(getComputedStyle(s).top) || 0) + r.height
    line = Math.max(line, Math.min(r.bottom, stuckAt))
  }
  return line
}

/**
 * How far the app's shared entrance (`rise`, base.css: up 10 into place
 * as it fades in) still has to carry the target, so its cut-out is drawn
 * where it lands and the card rises into it -- not chased for 420 ms, nor
 * waited on. 0 when nothing moves it; null while anything else (a finite
 * animation or transition on it or a box it sits in: a drawer sliding in, a
 * pop-over opening) does. Endless ones (the page's slow background drift)
 * and a pseudo-element's own never count, so this can't hold a step forever.
 */
function riseLeft(el: HTMLElement): number | null {
  let dy = 0
  const seen = new Set<Element>()
  for (const a of document.getAnimations?.() ?? []) {
    if (a.playState !== 'running') continue
    const effect = a.effect as KeyframeEffect | null
    const on = effect?.target
    if (!on || effect.pseudoElement || !(on === el || on.contains(el))) continue
    if (!Number.isFinite(Number(effect.getComputedTiming().endTime))) continue
    if (!(typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation && a.animationName === 'rise')) return null
    if (seen.has(on)) continue
    seen.add(on)
    const t = getComputedStyle(on).transform
    if (!t || t === 'none') continue
    try {
      dy += new DOMMatrixReadOnly(t).m42
    } catch {
      return null
    }
  }
  return dy
}

/** How many of a tall target's elements are looked at for its cards and rows. */
const SPAN_SCAN = 400
const clearColour = (c: string) => c === 'transparent' || /,\s*0\)$/.test(c)

/**
 * The cards and ruled rows inside a target (anything half its width or more
 * with a border or a fill), as spans from the target's own top: where the
 * cut-out above a phone's sheet may end without running through one.
 */
function spansIn(el: HTMLElement): Span[] {
  const box = el.getBoundingClientRect()
  const out: Span[] = []
  const all = el.querySelectorAll<HTMLElement>('*')
  for (let i = 0; i < all.length && i < SPAN_SCAN; i++) {
    const r = all[i].getBoundingClientRect()
    if (r.width < box.width / 2 || r.height === 0) continue
    const cs = getComputedStyle(all[i])
    const edged = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0 ||
      cs.backgroundImage !== 'none' || !clearColour(cs.backgroundColor)
    if (edged) out.push({ top: r.top - box.top, bottom: r.bottom - box.top })
  }
  return out
}

/** The page's own panels are still loading in (their shimmer bars are up). */
const pageLoading = () => document.querySelector('main [data-skeleton]') !== null
/** ...or the page says it is reading (Search's results while a search is out). */
const pageReading = () => pageLoading() || document.querySelector('main [aria-busy="true"]') !== null

const boxOf = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height })

/**
 * The note's words, with "sign-in" kept on one line: a narrow note at 125 %
 * text broke it after its hyphen ("sign-" / "in."). The last two words stay
 * together too, so no word sits alone on the last line: the browser's own
 * `text-wrap: pretty` still leaves one at some widths ("pick." under a 302 px
 * note). The characters stay the same, so a
 * screen reader and a copy read the plain words.
 */
function keepWhole(text: string): ReactNode {
  const tail = /\S+\s+\S+\s*$/.exec(text)
  const head = tail ? text.slice(0, tail.index) : text
  const parts = head.split(/(sign-in)/)
  const out: ReactNode[] = parts.map((part, i) => (i % 2 === 1 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))
  if (tail) out.push(<span key="tail" className="whitespace-nowrap">{tail[0]}</span>)
  return out
}

/** How far a phone's sheet sits from the bars round it (under the top bar, over the foot), and a note from a side drawer. */
const BAR_GAP = 8

/** `el` is what shows at (x, y), the tour's layers aside. */
function shownAt(el: Element, x: number, y: number, tour: Element | null): boolean {
  if (typeof document.elementsFromPoint !== 'function') return true
  const top = document.elementsFromPoint(x, y).find((e) => !tour || !tour.contains(e))
  return !top || el.contains(top)
}

/**
 * What is held at the foot of a phone's screen, bottom up: the phone bar (the
 * shell's `nav.tabbar`), then a record's action bar over it (Copy fax and
 * Call, `[data-record-bar]`). `top` is the top of the highest one that shows
 * (the tour's own layers aside: one under a full-screen record is not
 * counted); `bars` are those that show. None when nothing is held there.
 */
function phoneFootOf(tour: Element | null, view: { w: number; h: number }): { top: number; bars: Element[] } | null {
  let foot = view.h
  const bars: Element[] = []
  for (const sel of ['nav.tabbar', '[data-record-bar]']) {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0)
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.height <= 0 || r.top <= 0 || Math.abs(r.bottom - foot) > 1) continue
    if (!shownAt(el, r.left + r.width / 2, r.top + Math.min(r.height / 2, 8), tour)) continue
    foot = r.top
    bars.push(el)
  }
  return bars.length > 0 ? { top: foot, bars } : null
}

/**
 * A bottom sheet of the app's open on a phone (a dialog laid along the foot
 * of the screen, the full width, below its top quarter: the Specialty list),
 * as a box; none otherwise. The tour's own note is not one.
 */
function footSheet(view: { w: number; h: number }): { box: Box; el: HTMLElement } | null {
  for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"]:not([data-tour-note])')) {
    const r = d.getBoundingClientRect()
    if (r.width >= view.w - 2 && r.bottom >= view.h - 1 && r.top > view.h / 4 && r.top < view.h - 2 * EDGE) return { box: boxOf(r), el: d }
  }
  return null
}

/**
 * On a phone the cut-out keeps 4 px round its target, not the desk's 8, so
 * the ring and its glow end before the next row's label (the Specialty
 * field over "Town or county").
 */
const PHONE_HOLE_PAD = 4

/** How far in from its left end a phone's note points its arrow up at a wide target (40, plus half the arrow). */
const PHONE_ARROW_AT = 46

/**
 * A bottom sheet the tour made shorter, so its note fits whole above it
 * (`lowerSheet`); given back its own height when the step ends.
 */
let loweredSheet: HTMLElement | null = null

/** The sheet `el` drawn `h` px tall, from the foot: its top comes down, its search box and first rows with it. */
function lowerSheet(el: HTMLElement, h: number): void {
  if (loweredSheet && loweredSheet !== el) releaseSheet()
  loweredSheet = el
  el.style.height = `${Math.round(h)}px`
}

/** The lowered sheet back at its own height (the stylesheet's). */
function releaseSheet(): void {
  if (loweredSheet) loweredSheet.style.removeProperty('height')
  loweredSheet = null
}

/**
 * Room the tour added under a phone's page:
 * a target near the end of the page (a record's Suggest a change, Settings'
 * last panel) could not scroll up clear of the sheet, so the sheet went to
 * the top, out of thumb reach. `main` gets that much more padding at its
 * foot while the tour runs -- only ever more, never less, so the page does
 * not jump between two steps -- and its own back when the tour closes.
 */
let roomUnder: { el: HTMLElement; added: number; own: string } | null = null

/** At least `more` px of scroll room under `main`'s content (or a record body's), for the tour. */
function addRoomUnder(main: HTMLElement, more: number): void {
  if (roomUnder && roomUnder.el !== main) giveRoomBack()
  const own = roomUnder?.own ?? main.style.paddingBottom
  const base = roomUnder ? parseFloat(getComputedStyle(main).paddingBottom) - roomUnder.added : parseFloat(getComputedStyle(main).paddingBottom)
  const added = Math.max(roomUnder?.added ?? 0, Math.ceil(more))
  roomUnder = { el: main, added, own }
  main.style.paddingBottom = `${(base || 0) + added}px`
}

/** `main`'s own foot padding back. */
function giveRoomBack(): void {
  if (!roomUnder) return
  roomUnder.el.style.paddingBottom = roomUnder.own
  roomUnder = null
}

/**
 * Where a sheet over the foot points its arrow down at, for a step about one
 * of those bars: the tab you are on when the step is about the whole phone
 * bar (Getting around's menu), else the target's own middle.
 */
function footAim(target: Element, bars: Element[]): number | null {
  const bar = bars.find((b) => b.contains(target))
  if (!bar) return null
  const at = target === bar ? (bar.querySelector('[aria-current]') ?? bar.firstElementChild ?? bar) : target
  const r = at.getBoundingClientRect()
  return r.left + r.width / 2
}

/**
 * The part of the screen where the target can be seen: the screen, cut to
 * what scrolls it and to `main` (which starts under the top bar), so a
 * target scrolled under the bar counts as off screen and its cut-out never
 * lands on the bar.
 */
function visibleArea(L: Live, view: { w: number; h: number }): Box {
  let area: Box | null = { x: 0, y: 0, w: view.w, h: view.h }
  if (L.scroller) area = clipBox(area, boxOf(L.scroller.getBoundingClientRect()))
  const main = document.querySelector('main')
  if (area && main && main !== L.scroller && L.el && main.contains(L.el)) {
    area = clipBox(area, boxOf(main.getBoundingClientRect()))
  }
  // ...and to below what sticks over it, so a target under its group's band
  // counts as covered and is scrolled out from under it.
  const line = stuckLine(L)
  if (area && line > area.y) area = clipBox(area, { x: area.x, y: line, w: area.w, h: Math.max(0, area.y + area.h - line) })
  return area ?? { x: 0, y: 0, w: 0, h: 0 }
}

/* The dimming jumps to its new cut-out rather than gliding: four
   screen-sized translucent layers in motion cost a software compositor
   (a headless browser, for one) a dropped frame per move. The
   cut-out opens by a fade instead: the lid, a fifth panel laid over it at
   the dimming's own shade, fades out (opacity only) as the ring fades in.
   Only the note glides, and only between two places on one page. */
const DIM =
  'fixed left-0 top-0 z-[55] h-px w-px origin-top-left bg-[var(--backdrop)] pointer-events-auto will-change-transform'
/** Opacity fades over --t-fast; an inline `transition: none` makes one a cut. */
const FADE = '[transition-property:opacity] duration-[var(--t-fast)] ease-[var(--ease)]'

function TourRun({ chapters: allChapters, startAt, mode, onChapter, onStep, onPause, onFinish }: Props) {
  const phone = useMediaQuery('(max-width: 47.5rem)')
  // The width the tickets page puts the open ticket beside its list at.
  const wide = useMediaQuery('(min-width: 1024px)')
  // A phone has its own steps (lib/tutorial.ts `phone`); a wide screen leaves some out (`wide`).
  const chapters = useMemo(() => forScreen(allChapters, phone, wide), [allChapters, phone, wide])
  const [rawPos, setPos] = useState<Pos>(() => startPos(chapters, startAt))
  // The screen changed size and the step went with it: stay in range.
  const pos = clampPos(chapters, rawPos)
  if (pos !== rawPos) setPos(pos)
  // Each keyed by the step it belongs to, so a new step starts clean without
  // an effect resetting them.
  const [doneFor, setDoneFor] = useState<string | null>(null)
  /** What a done step that reads the page (`doIt.reads`) read there, keyed by its step. */
  const [readFor, setReadFor] = useState<{ key: string; text: string } | null>(null)
  const [showingFor, setShowingFor] = useState<string | null>(null)
  /** Show me ran and the step still isn't done: let Next through anyway. */
  const [stuckFor, setStuckFor] = useState<string | null>(null)
  /** The step whose target is still being read: its note says so. */
  const [loadingFor, setLoadingFor] = useState<string | null>(null)
  /**
   * The count: "step n of m" and the dots count only the
   * steps the person sees in this run. `skipped`: steps that skipped
   * themselves (done already, or not on this screen); `ahead`: later steps
   * of this chapter done already, so they will skip too (a ticket already
   * open) -- `c:i,j`.
   */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set())
  const [ahead, setAhead] = useState('')
  const aheadRef = useRef('')
  const skip = useCallback((key: string) => setSkipped((cur) => (cur.has(key) ? cur : new Set(cur).add(key))), [])
  const navigate = useNavigate()
  const rawLocation = useLocation()
  // Read softly: the tour also renders outside a signed-in shell (its tests, the gallery).
  const code = useContext(AuthContext)?.profile?.org?.code ?? null
  // Steps name routes without the account's `/<code>` prefix; compared
  // against the raw path, every coded page would look like the wrong page and
  // the resumed tour would navigate away, dropping a deep link's filters.
  const location = useMemo(
    () => ({ ...rawLocation, pathname: stripOwnCode(rawLocation.pathname, code) }),
    [rawLocation, code])
  const titleId = useId()
  const bodyId = useId()

  const rootRef = useRef<HTMLDivElement>(null)
  const dimRefs = useRef<Array<HTMLDivElement | null>>([])
  const ringRef = useRef<HTMLDivElement>(null)
  const lidRef = useRef<HTMLDivElement>(null)
  const blockRef = useRef<HTMLDivElement>(null)
  const noteRef = useRef<HTMLDivElement>(null)
  const arrowRef = useRef<HTMLSpanElement>(null)
  const live = useRef<Live>(blankLive())
  /** Starts the frame loop again when it has stopped (a new step). */
  const wakeRef = useRef<() => void>(() => {})
  const lastDrawn = useRef('')
  const posRef = useRef(pos)
  const dirRef = useRef<1 | -1>(1)
  /** Set when the move was the tour's own (a done step, a skip): keep focus where it is. */
  const autoRef = useRef(false)
  /** The step whose Show me ran last, until the next step begins. */
  const showMeFor = useRef<string | null>(null)
  const phoneRef = useRef(phone)
  const locationRef = useRef(location)
  useLayoutEffect(() => {
    posRef.current = pos
    phoneRef.current = phone
    locationRef.current = location
  })

  const chapter = chapters[pos.c]
  const step = chapter.steps[pos.s]
  const stepKey = `${pos.c}.${pos.s}`
  const done = doneFor === stepKey
  const readText = readFor?.key === stepKey ? readFor.text : ''
  const showing = showingFor === stepKey
  const stuck = stuckFor === stepKey
  const loadingNote = loadingFor === stepKey
  // The install step's button, or its line of clicks.
  const install = useInstall()
  const installStep = Boolean(step.install)
  const canPrompt = installStep && install.way === 'prompt' && install.snap.event !== null
  const copy = installStep ? installCopy(install.way, install.snap, { phone, ua: navigator.userAgent }) : null
  const title = copy?.title ?? step.title
  const body = copy?.body ?? step.body
  const installLine = copy?.line ?? null
  const onInstall = async () => {
    await promptInstall()
    // Turned down: the step stays, with the later line. The button is gone
    // (used once): keep the arrows and Esc on the note.
    if (!document.activeElement || document.activeElement === document.body) noteRef.current?.focus({ preventScroll: true })
  }
  const last = isLast(chapters, pos)
  const first = isFirst(chapters, pos)
  const handsOn = Boolean(step.doIt)

  const go = useCallback((dir: 1 | -1, auto = false) => {
    const next = nextPos(chapters, posRef.current, dir)
    if (!next) {
      if (dir === 1) onFinish(false)
      return
    }
    dirRef.current = dir
    autoRef.current = auto
    setPos(next)
  }, [chapters, onFinish])

  // Installed while on the install step (our button, or the browser's own
  // menu): on to the finish card, which Chrome and Edge then show as the
  // app window's first screen.
  const installedHere = installStep && install.snap.installed
  useEffect(() => {
    if (installedHere) go(1)
  }, [installedHere, go])

  const pause = useCallback(() => {
    if (mode === 'skippable') onFinish(true)
    else onPause(chapters[posRef.current.c].id)
  }, [mode, onFinish, onPause, chapters])

  // What the frame loop calls back into React with.
  const cb = useRef({
    missing: () => {}, skipDone: () => {}, done: () => {}, seen: (_key: string) => {}, ahead: () => {},
    loading: (_key: string | null) => {}, read: (_key: string, _text: string) => {},
  })
  useLayoutEffect(() => {
    cb.current = {
      loading: (key) => setLoadingFor(key),
      missing: () => {
        const p = posRef.current
        const atEnd = dirRef.current === 1 ? isLast(chapters, p) : isFirst(chapters, p)
        if (atEnd) {
          // Nowhere to skip to: say it without pointing.
          live.current.status = 'none'
          return
        }
        // A step already seen whose target went (Show me replaced the
        // button with the form) moved on; it still counts.
        if (!live.current.seen) skip(live.current.key)
        go(dirRef.current, true)
      },
      skipDone: () => {
        if (!live.current.seen) skip(live.current.key)
        go(dirRef.current, true)
      },
      seen: (key) => setSkipped((cur) => {
        if (!cur.has(key)) return cur
        const next = new Set(cur)
        next.delete(key)
        return next
      }),
      ahead: () => {
        const p = posRef.current
        const sig = doneAhead(chapters[p.c], p, locationRef.current, (sel) => document.querySelector(sel) !== null)
        if (sig !== aheadRef.current) {
          aheadRef.current = sig
          setAhead(sig)
        }
      },
      read: (key, text) => setReadFor({ key, text }),
      done: () => {
        const key = live.current.key
        setDoneFor(key)
        // A step that reads its result from the page stays, so the result
        // is read; Next moves on.
        if (live.current.reads) return
        window.setTimeout(() => {
          if (live.current.key === key) go(1, true)
        }, DONE_PAUSE_MS)
      },
    }
  })

  // Before paint, every render: a phone's button row fits its line (Pause
  // up beside the dots where it does not), so a new step never flashes it in
  // two rows before the frame loop looks.
  useLayoutEffect(() => {
    if (phone && noteRef.current) fitPhoneActs(noteRef.current)
  })

  // A chapter began: the host keeps it as the place to come back to.
  useEffect(() => {
    onChapter(chapters[pos.c].id)
  }, [pos.c]) // eslint-disable-line react-hooks/exhaustive-deps

  // A step began: the host draws what the step needs (a write step's sample
  // panel); the tour closing says so with null. Said before paint, in the
  // same commit that draws the step: a passive effect left a gap after the
  // step's words were on screen in which the host still had the step before,
  // so a look picked in it read as the look the Appearance step began with
  // and never got the done mark.
  const onStepRef = useRef(onStep)
  useLayoutEffect(() => { onStepRef.current = onStep })
  useLayoutEffect(() => {
    onStepRef.current?.({ chapter: chapter.id, step: step.key })
  }, [chapter.id, step.key])
  useEffect(() => () => onStepRef.current?.(null), [])

  // While the tour runs, notices hold (ui/Toast.tsx hides its regions under
  // this flag): a bright toast over the dimmed page competes with the note.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.touring = ''
    return () => { delete root.dataset.touring }
  }, [])

  // A new step: open its page, then hand the loop what to look for.
  const leftStep = useRef<TourStep | null>(null)
  useLayoutEffect(() => {
    // A sheet the last step drew shorter gets its own height back.
    releaseSheet()
    // What the step before opened for the person (a menu, a list, a form)
    // closes as the tour moves on from it.
    const before = leftStep.current
    leftStep.current = step
    if (before?.closeAfter && before !== step) closeOverlays()
    else if (pos.s === 0 && dirRef.current === 1 && chapter.closeFirst && live.current.key !== '') closeOverlays()
    let navigated = false
    if (step.route && !routeMatches(locationRef.current, step.route)) {
      navigated = true
      const route = step.route
      // A transition, so a heavy page renders in slices rather than inside
      // the frame the note moves in.
      startTransition(() => navigate(route))
    }
    // Show me on the step before did what moved the tour on.
    const afterShowMe = autoRef.current && showMeFor.current !== null && showMeFor.current === live.current.key
    showMeFor.current = null
    const now = performance.now()
    live.current = {
      ...blankLive(),
      key: `${pos.c}.${pos.s}`,
      status: step.target?.length ? 'finding' : 'none',
      since: now,
      deadline: now + (navigated ? FIND_AFTER_ROUTE_MS : FIND_MS),
      route: navigated,
      targets: step.target ?? [],
      also: step.also ?? [],
      clear: step.clear ?? [],
      avoid: step.avoid ?? [],
      side: step.side,
      doneSel: step.doIt?.done ?? null,
      reads: step.doIt?.reads ?? null,
      flush: Boolean(step.sample),
    }
    wakeRef.current()
    // A new step whose target isn't on the page yet: hide the note at once,
    // before paint, so the step's own words never flash for the frame before
    // the loop looks and hides them itself (the loop's hold() keeps
    // it hidden and fades it back with the target).
    if (step.target?.length && !firstShown(step.target)) {
      const note = noteRef.current
      if (note) {
        note.style.transition = 'none'
        note.style.opacity = '0'
        note.style.pointerEvents = 'none'
      }
    }
    // A step the person moved to takes focus. One the tour moved to keeps
    // it where it is (an open picker keeps its cursor) -- unless it was on
    // the note or nowhere (Show me's button went away), so the arrow keys
    // and Esc keep working.
    const active = document.activeElement
    const note = noteRef.current
    if (!autoRef.current || !active || active === document.body || (note && note.contains(active))) {
      note?.focus({ preventScroll: true })
    }
    autoRef.current = false
    if (!afterShowMe || !note) return
    // Show me opened something that puts focus on its own title -- the
    // record card does, a frame or more after this runs. Take it back to
    // the note, so the arrows still move the tour and Esc pauses it rather
    // than closing the record. Never from a field the person could type in.
    let frames = 0
    let raf = 0
    const reclaim = () => {
      const a = document.activeElement
      if (a && !note.contains(a) && isOpenedTitle(a)) note.focus({ preventScroll: true })
      if (++frames < RECLAIM_FRAMES) raf = requestAnimationFrame(reclaim)
    }
    reclaim()
    return () => cancelAnimationFrame(raf)
  }, [pos.c, pos.s]) // eslint-disable-line react-hooks/exhaustive-deps

  // Done: Show me's button goes, and focus with it; keep it on the note.
  useLayoutEffect(() => {
    if (done && (!document.activeElement || document.activeElement === document.body)) {
      noteRef.current?.focus({ preventScroll: true })
    }
  }, [done])

  // The frame loop: find, measure, place. Mounted once.
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
    let raf = 0
    let running = false
    let pollTimer = 0
    /** The next frame is a look from the timer. */
    let polling = false
    let movingTimer = 0
    /** The note was put out of sight: it comes back where it belongs, without gliding there. */
    let noteHidden = false
    /** The note comes back by a fade on the step's second drawing. */
    let noteFades = false

    // Awake while something may have moved (see WAKE_MS). The tour's own
    // writes to its transforms and opacity are not the page changing; new
    // words in its note are (the note may change size).
    let wakeUntil = performance.now() + WAKE_MS
    const run = () => {
      if (running) return
      running = true
      window.clearTimeout(pollTimer)
      raf = requestAnimationFrame(frame)
    }
    const wake = () => {
      wakeUntil = performance.now() + WAKE_MS
      run()
    }
    wakeRef.current = wake
    const observer = typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
        const own = rootRef.current
        if (records.some((r) => !own || !own.contains(r.target) || r.type !== 'attributes')) wake()
      })
    observer?.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    const WAKE_ON = ['scroll', 'resize', 'transitionrun', 'transitionend', 'animationstart', 'animationend', 'load'] as const
    for (const type of WAKE_ON) window.addEventListener(type, wake, { capture: true, passive: true })
    // Before any handler of the page's (or the host's) can stop it.
    const acted = () => { live.current.acted = true }
    for (const type of ACTED_ON) window.addEventListener(type, acted, { capture: true, passive: true })

    /** Shown or not at once (an inline `transition: none`), or by the class's fade. */
    const cut = (el: HTMLElement | null, opacity: '0' | '1') => {
      if (!el) return
      el.style.transition = 'none'
      el.style.opacity = opacity
    }
    const fade = (el: HTMLElement | null, opacity: '0' | '1') => {
      if (!el) return
      el.style.transition = ''
      el.style.opacity = opacity
    }
    const placeBox = (el: HTMLElement | null, b: Box) => {
      if (el) el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.w}, ${b.h})`
    }

    const draw = (hole: Box | null, view: { w: number; h: number }, L: Live, area: Box | null = null, clears: Box[] = [], avoids: Box[] = []) => {
      const note = noteRef.current
      if (!note) return
      // A phone's action row: Pause and the group on one line where they fit
      // it; else Pause goes up beside the dots (`data-tight`, the note's
      // grid), so the row never breaks in two. The buttons keep their own
      // widths either way, so the sum is the same in both.
      if (phoneRef.current) fitPhoneActs(note)
      // Reads first.
      const size = { w: note.offsetWidth, h: note.offsetHeight }
      let nx: number
      let ny: number
      let side: Side | 'center'
      let arrow = 0
      /** On a phone: the cut-out ends above the sheet (`sheetHole`). */
      let trim: 'none' | 'clean' | 'open' = 'none'
      if (phoneRef.current) {
        // The bars held at the foot (the phone bar, a record's Copy fax and
        // Call over it): the sheet sits over them, in thumb reach, never on
        // them -- 8 above. The sums below run on the screen down to there (`v`);
        // with nothing held there they run on the whole screen.
        const foot = phoneFootOf(rootRef.current, view)
        const v = foot ? { w: view.w, h: foot.top + EDGE - BAR_GAP } : view
        const main = document.querySelector('main')
        // A sheet at the top starts under the top bar (`off`; `main` begins
        // where the bar ends), so no piece of the bar shows around its
        // rounded corners. The sums run on that shorter
        // screen. 0 with no bar: the same sums.
        const barFoot = main ? main.getBoundingClientRect().top : 0
        const off = barFoot > 0 ? Math.max(0, barFoot + BAR_GAP - EDGE) : 0
        const room = off ? { w: v.w, h: v.h - off } : v
        const lift = (b: Box | null) => (b && off ? { ...b, y: b.y - off } : b)
        const drop = (b: Box) => (off ? { ...b, y: b.y + off } : b)
        // Only what scrolls with the page can be moved out from under the
        // sheet; a fixed target (the tab bar) makes the sheet move instead.
        // What scrolls it: the page (`main`), or the body of what holds it
        // when that is not in the page -- a phone's office record, laid over
        // the page with its own scrolling body (otherwise Is it still true?
        // and Suggest a change would put the sheet at the top).
        const pane = main && L.el && main.contains(L.el) ? main : L.scroller
        if (hole && !L.sheetScrolled && pane && L.el && pane.contains(L.el)) {
          L.sheetScrolled = true
          const full = L.full ?? hole
          // Its top stays under the top bar (or the top of the body it
          // scrolls in) and under what sticks over it.
          const paneTop = pane === main ? 0 : pane.getBoundingClientRect().top
          const topLimit = Math.max(barFoot, paneTop, stuckLine(L)) + EDGE
          const scrollFor = (aboveH: number, underH: number) => {
            let dy = sheetScroll(full, aboveH, v, topLimit)
            // No room for it between those and the sheet (an office's name
            // under its group's band at 360 wide and 125 % text): it goes just under a sheet at the top instead,
            // which lies over the band, when it fits there whole.
            const sheetFoot = off + EDGE + underH + NOTE_GAP
            if (full.y - dy + full.h > v.h - EDGE - aboveH - NOTE_GAP && full.y < sheetFoot &&
              v.h - EDGE - sheetFoot >= full.h) {
              dy = Math.floor(full.y - sheetFoot)
            }
            return dy
          }
          // Taller than the room above the sheet (Places and offices at 390
          // and 360 would put the sheet at the top, out of thumb reach): its top goes to the top limit and the sheet
          // stays at the foot; the ring is cut at the sheet below. Only a
          // block that big: an office's name under its band (above) is short.
          const roomAbove = v.h - EDGE - size.h - NOTE_GAP - topLimit
          L.tall = full.h > roomAbove && full.h > v.h / 3
          const dy = L.tall ? Math.round(full.y - topLimit) : scrollFor(size.h, size.h)
          // Near the page's end there may be no room left to scroll it up:
          // the tour adds what is missing under the page, so the sheet can
          // stay at the foot, in thumb reach.
          const left = pane.scrollHeight - pane.clientHeight - pane.scrollTop
          if (dy > left + 0.5) addRoomUnder(pane, (roomUnder?.el === pane ? roomUnder.added : 0) + dy - left)
          // A jump, not a glide: on a phone a long smooth scroll repaints the
          // page every frame. Measured again next frame, from where it lands.
          if (dy !== 0) {
            pane.scrollBy({ top: dy })
            return
          }
        }
        // What is taller than the room the sheet leaves is lit from its top
        // down to the sheet's gap, ending under the last whole card that fits:
        // the ring never runs on behind the note.
        // A step lit inside a bottom sheet of the app's (the Specialty list
        // laid along the foot), for its `sheet` step. The
        // note goes 8 under the top bar (over the fax line, which the sheet's
        // wash dims) and its foot
        // sits 8 above the sheet's top, so the sheet's head, its Close and
        // its search box all show. Where the sheet starts higher than that,
        // it is drawn shorter from the foot (its search box and first rows,
        // what the step lights, staying on the screen); the cut-out is then
        // what the step lights inside the sheet alone. Where even that leaves
        // no room, the note goes to the top as before, and the ring starts
        // under it, so the list stays in view.
        const given = hole
        const found = footSheet(view)
        let sheet = found?.box ?? null
        const sheetAtFoot = Boolean(hole && sheet && hole.y + hole.h > sheet.y + EDGE)
        /** The note's top over a sheet it fits whole above; null otherwise. */
        let overTop: number | null = null
        if (found && sheet && sheetAtFoot) {
          const shell = document.querySelector('[data-shell-bar]')
          const shellFoot = shell && shell.getClientRects().length > 0 ? shell.getBoundingClientRect().bottom : 0
          const top = shellFoot > 0 ? shellFoot + BAR_GAP : EDGE
          const litIn = () => unionBox(L.also
            .map((sel) => document.querySelector(sel))
            .filter((e): e is Element => e !== null && found.el.contains(e))
            .map((e) => e.getBoundingClientRect()))
          let inside = litIn()
          // A transform still rising moves the sheet's top and its rows
          // alike, so the lit rows' depth is measured from its top.
          const depth = inside ? inside.y + inside.h + PHONE_HOLE_PAD - sheet.y : 0
          const want = top + size.h + BAR_GAP
          if (sheet.y < want - 0.5) {
            // Its own height less what it must come down, never so short its
            // lit rows leave the screen.
            const h = Math.max(view.h - want, depth + EDGE)
            if (found.el.offsetHeight > h + 0.5) {
              lowerSheet(found.el, h)
              sheet = boxOf(found.el.getBoundingClientRect())
              inside = litIn()
            }
          }
          if (sheet.y >= want - 0.5) {
            overTop = top
            const lit = inside ? clipBox(holeFor(inside, view, PHONE_HOLE_PAD), sheet) : null
            hole = lit ?? (hole ? clipBox(hole, sheet) : null)
          }
        }
        const litFor = (sheetH: number) => {
          const edge = sheetAtFoot ? 'top' : L.tall ? 'bottom' : sheetEdge(lift(hole), sheetH, room)
          if (!hole) return { edge, lit: null }
          const under = edge === 'bottom' && L.el && hole.y + hole.h > v.h - EDGE - sheetH - NOTE_GAP
          let spans: Span[] = []
          if (under && L.el) {
            const r = L.el.getBoundingClientRect()
            const key = `${Math.round(r.width)}x${Math.round(r.height)}`
            if (!L.spans || L.spansFor !== key) {
              L.spans = spansIn(L.el)
              L.spansFor = key
            }
            spans = L.spans.map((s) => ({ top: s.top + r.top - off, bottom: s.bottom + r.top - off }))
          }
          return { edge, lit: sheetHole(lift(hole) ?? hole, sheetH, room, edge, spans) }
        }
        const { edge, lit } = overTop !== null ? { edge: 'top' as const, lit: null } : litFor(size.h)
        if (lit) {
          hole = drop(lit.hole)
          trim = lit.cut
        }
        nx = EDGE
        ny = overTop ?? (edge === 'bottom' ? v.h - EDGE - size.h : off + EDGE)
        side = 'center'
        // A step about one of those bars (Getting around's menu, the
        // record's Copy fax): the sheet stays over them, 14 above, its arrow
        // pointing down at it (`.t-arrow.down`), never at the top
        // of the screen out of thumb reach.
        const aim = foot && L.el ? footAim(L.el, foot.bars) : null
        if (foot && aim !== null) {
          ny = foot.top - NOTE_GAP - size.h
          side = 'above'
          arrow = Math.min(Math.max(aim - nx, 3 * ARROW_HALF), size.w - 3 * ARROW_HALF)
        } else if (given && !sheetAtFoot) {
          // Any other step with a target: the note is drawn
          // 14 under its target, the arrow pointing up at it ("Start with a
          // filter" under Specialty), where it fits whole above the foot (8
          // over the bars held there) and under the top bar; else the foot,
          // as above. The whole cut-out shows then: nothing lies over it.
          const y = given.y + given.h + NOTE_GAP
          if (given.y >= barFoot && y >= off + EDGE && y + size.h <= v.h - EDGE) {
            hole = given
            trim = 'none'
            nx = EDGE
            ny = y
            side = 'below'
            const aimX = given.x + Math.min(given.w / 2, PHONE_ARROW_AT)
            arrow = Math.min(Math.max(aimX - nx, 3 * ARROW_HALF), size.w - 3 * ARROW_HALF)
          } else if (edge === 'top' && overTop === null && given.y >= barFoot &&
            given.y + given.h <= view.h && given.y - NOTE_GAP - size.h >= off + EDGE) {
            // A target low on the screen that cannot scroll up (a sheet's own
            // foot: Change, check, then send's Review button): rather than the
            // top of the screen, the note sits 14 over it, its arrow pointing
            // down -- as low as it can, toward the thumb.
            hole = given
            trim = 'none'
            nx = EDGE
            ny = given.y - NOTE_GAP - size.h
            side = 'above'
            const aimX = given.x + Math.min(given.w / 2, PHONE_ARROW_AT)
            arrow = Math.min(Math.max(aimX - nx, 3 * ARROW_HALF), size.w - 3 * ARROW_HALF)
          }
        }
      } else if (!hole && clears.length > 0) {
        // No target: below the first thing it would otherwise cut in two
        // that leaves it room; else over the first of them, below what it
        // must not cover (never above it, over the filters); else above one;
        // else centered.
        const below = clears.map((box) => placeNote(box, size, view, 'below')).find((p) => p.fits && p.side === 'below')
        const over = below || avoids.length === 0 ? null : placeOver(clears[0], avoids, size, view)
        const above = below || over ? null : clears.map((box) => placeNote(box, size, view, 'above')).find((p) => p.fits && p.side === 'above')
        const place = below ?? over ?? above ?? placeNote(null, size, view)
        nx = place.x
        ny = place.y
        side = 'center'
      } else {
        const place = placeNote(hole, size, view, L.side)
        // No side had room: scroll once by the shortfall, so the note gets
        // its gap below (or above) rather than sitting on the ring. Only
        // once the cut-out holds still, so a scroll already under way isn't
        // measured mid-glide.
        if (hole && area && !place.fits && !L.noteScrolled && L.still >= 2 && L.scroller) {
          L.noteScrolled = true
          const dy = noteShortfall(hole, place, size, view, area)
          if (dy !== 0) {
            L.scroller.scrollBy({ top: dy, behavior: reduced ? 'auto' : 'smooth' })
            return
          }
        }
        nx = place.x
        ny = place.y
        side = place.side
        arrow = place.arrow
        // Left of a target in a record drawer laid along the right edge, the
        // note keeps BAR_GAP clear of the drawer, never a pixel onto it.
        const drawerLeft = side === 'left' ? sideDrawerLeft(view) : null
        if (drawerLeft !== null && nx < drawerLeft && nx + size.w > drawerLeft - BAR_GAP) {
          nx = Math.max(EDGE, drawerLeft - BAR_GAP - size.w)
        }
      }
      const at = `translate(${nx}px, ${ny}px)`
      const moved = note.style.transform !== at
      const sig = `${hole ? `${hole.x},${hole.y},${hole.w},${hole.h}` : '-'}|${nx},${ny},${side},${arrow},${trim}|${view.w},${view.h}|${size.w},${size.h}`
      // The step's second drawing always runs: it is the one that fades in.
      if (sig === lastDrawn.current && L.opened === 2) return
      const firstDraw = lastDrawn.current === '' || noteHidden
      noteHidden = false
      lastDrawn.current = sig
      // A jump: a glide still under way from the last move mustn't carry the note back in.
      if (firstDraw && rootRef.current) delete rootRef.current.dataset.moving

      // Then writes: transforms, and the ring's size.
      dimPanels(hole, view).forEach((b, i) => placeBox(dimRefs.current[i], b))
      placeBox(lidRef.current, hole ?? { x: 0, y: 0, w: 0, h: 0 })
      for (const el of [ringRef.current, blockRef.current]) {
        if (!el) continue
        el.style.transform = hole ? `translate(${hole.x}px, ${hole.y}px)` : ''
        el.style.width = `${hole ? hole.w : 0}px`
        el.style.height = `${hole ? hole.h : 0}px`
      }
      cut(blockRef.current, hole ? '1' : '0')
      if (ringRef.current) {
        if (trim === 'open') ringRef.current.dataset.cut = 'open'
        else delete ringRef.current.dataset.cut
      }
      note.style.transform = at
      note.style.pointerEvents = ''
      note.dataset.side = side
      const a = arrowRef.current
      if (a) {
        const ax = side === 'right' ? -ARROW_HALF : side === 'left' ? size.w - ARROW_HALF : arrow - ARROW_HALF
        const ay = side === 'below' ? -ARROW_HALF : side === 'above' ? size.h - ARROW_HALF : arrow - ARROW_HALF
        a.style.transform = `translate(${ax}px, ${ay}px) rotate(45deg)`
        a.style.opacity = side === 'center' ? '0' : '1'
      }

      // What shows. A step's first drawing lays its cut-out dark (the lid at
      // the dimming's shade) and keeps its ring, and a note that was out of
      // sight, hidden; the next frame fades them in together, in place -- so
      // a step never pops in, and its words never show before its target.
      // A note already up (the last step on this page) glides instead.
      if (L.opened === 0) {
        L.opened = 1
        cut(lidRef.current, hole ? '1' : '0')
        cut(ringRef.current, '0')
        noteFades = firstDraw
        if (firstDraw) cut(note, '0')
        else note.style.opacity = '1'
      } else if (L.opened === 1) {
        L.opened = 2
        fade(lidRef.current, '0')
        fade(ringRef.current, hole ? '1' : '0')
        if (noteFades) fade(note, '1')
        else note.style.opacity = '1'
        noteFades = false
      } else {
        cut(lidRef.current, '0')
        cut(ringRef.current, hole ? '1' : '0')
        note.style.opacity = '1'
      }
      if (!firstDraw && moved && rootRef.current && !reduced) {
        rootRef.current.dataset.moving = ''
        window.clearTimeout(movingTimer)
        movingTimer = window.setTimeout(() => { if (rootRef.current) delete rootRef.current.dataset.moving }, GLIDE_HOLD_MS)
      }
    }

    /**
     * A new step whose target isn't ready yet: the previous step's ring
     * must not stand beside the new step's words. The ring and the blocker
     * go and the whole page dims. The note goes too while the target hasn't
     * turned up, on a step that opened another page (it comes back with its
     * target, once that page has drawn), or with `hideNote` (a step done
     * already, moving on at once) -- so a step that ends up skipped never
     * shows its words; while a found target on this page settles (a drawer
     * sliding in) it keeps its place. A target lost to a re-render mid-step
     * keeps its drawing while it is found again.
     */
    const hold = (view: { w: number; h: number }, L: Live, hideNote = false) => {
      if (L.settled) return
      const hide = hideNote || L.route || !L.el || lastDrawn.current === ''
      const sig = `hold|${hide ? 'hidden' : 'kept'}|${view.w},${view.h}`
      if (lastDrawn.current === sig) return
      lastDrawn.current = sig
      dimPanels(null, view).forEach((b, i) => placeBox(dimRefs.current[i], b))
      for (const el of [ringRef.current, blockRef.current]) {
        if (!el) continue
        el.style.width = '0px'
        el.style.height = '0px'
      }
      cut(ringRef.current, '0')
      cut(blockRef.current, '0')
      cut(lidRef.current, '0')
      if (arrowRef.current) arrowRef.current.style.opacity = '0'
      const note = noteRef.current
      if (hide && note) {
        cut(note, '0')
        note.style.pointerEvents = 'none'
        noteHidden = true
      }
    }

    /**
     * A target the loop is scrolling into view: the page dims whole and the
     * ring waits, so it is never drawn at a place the scroll moves on from
     * (or off the screen, with the note over the list). The note keeps its
     * place.
     */
    const dimWhileMoving = (view: { w: number; h: number }, L: Live) => {
      const settled = L.settled
      L.settled = false
      hold(view, L)
      L.settled = settled
    }

    function frame() {
      const L = live.current
      L.frame++
      const now = performance.now()
      const poll = polling
      polling = false
      const busy = now < wakeUntil || now - L.since < 1000 || L.status === 'finding' ||
        (L.status === 'found' && (!L.settled || L.opened < 2))
      if (busy) {
        raf = requestAnimationFrame(frame)
      } else {
        // Asleep: nothing has changed since the last look, and the step is
        // up. The loop stops; the timer looks again in a moment.
        running = false
        window.clearTimeout(pollTimer)
        pollTimer = window.setTimeout(() => { polling = true; run() }, POLL_MS)
        if (!poll) return
      }
      const view = { w: window.innerWidth, h: window.innerHeight }

      if (L.status === 'found' && !L.el?.isConnected) {
        // Re-rendered under us: look again, briefly.
        L.el = null
        L.status = 'finding'
        L.deadline = now + FIND_MS
      }
      if (L.status === 'finding') {
        const el = firstShown(L.targets)
        const reading = !el && L.targets.length > 0 && pageReading() && now - L.since < LOAD_WAIT_MS
        if (el) {
          L.el = el
          L.scroller = scrollerOf(el)
          // A sticky box the step lights itself (Places and offices: the
          // group's band, in `also`) is part of the cut-out, never over it.
          L.stuck = stuckAbove(el, L.scroller).filter((box) => !L.also.some((sel) => {
            try { return box.matches(sel) } catch { return false }
          }))
          L.pinned = L.scroller === null
          L.status = 'found'
          L.foundAt = now
          if (L.loading) {
            // The results landed: the note gives up "Loading results…" and
            // opens on its target the way any step does.
            L.loading = false
            L.opened = 0
            cb.current.loading(null)
          }
        } else if (reading && !(L.checked && !L.done && L.doneSel && document.querySelector(L.doneSel))) {
          // What this step points at is still being read: wait for it, and
          // after a moment say so in the note, centered, over the dimmed page.
          if (now - L.since >= LOADING_NOTE_AFTER_MS) {
            if (!L.loading) {
              L.loading = true
              cb.current.loading(L.key)
              // Its words change size: measure and place it next frame.
              return
            }
            draw(null, view, L)
          } else {
            hold(view, L)
          }
          return
        } else if (L.checked && !L.done && L.doneSel && document.querySelector(L.doneSel)) {
          // Done, and what the person did replaced the target (Suggest a
          // change gives way to the form): no waiting out the search for a
          // button that is gone.
          L.done = true
          cb.current.done()
          return
        } else if (now > L.deadline) {
          L.status = 'missing'
          cb.current.missing()
          return
        } else {
          hold(view, L)
          return
        }
      }
      if (L.status === 'missing') return

      // Hands-on: already done on arrival skips it; done while here moves on.
      if (L.doneSel && !L.done && (!L.checked || L.frame % 6 === 0 || poll)) {
        const hit = document.querySelector(L.doneSel) !== null
        if (!L.checked) {
          L.checked = true
          // Done already: moving on at once -- and the last step's ring
          // mustn't stand beside this one's words meanwhile.
          // A step that reads its result is shown done, never skipped unseen;
          // so is one the person finished before this first look (L.acted).
          if (hit && (L.reads || L.acted)) { L.done = true; cb.current.done() }
          else if (hit) { L.done = true; hold(view, L, true); cb.current.skipDone(); return }
        } else if (hit) {
          L.done = true
          cb.current.done()
        }
      }
      // Done, and the step reads the page: its words, kept current (a count
      // that was still loading when the press landed).
      if (L.done && L.reads) {
        const text = (document.querySelector(L.reads)?.textContent ?? '').replace(/\s+/g, ' ').trim()
        const shown = /^Loading/.test(text) ? '' : text
        if (shown !== L.readText) {
          L.readText = shown
          cb.current.read(L.key, shown)
        }
      }

      let hole: Box | null = null
      let area: Box | null = null
      if (L.status === 'found' && L.el) {
        const rect = L.el.getBoundingClientRect()
        let box = unionBox([rect, ...L.also.map((sel) => document.querySelector(sel)?.getBoundingClientRect())])
        // A card still rising into place is drawn where it lands (entrances
        // run in the first moments after a target turns up).
        const waited = now - L.foundAt
        const lift = box && waited < ENTRANCE_MS ? riseLeft(L.el) : 0
        if (box && lift) box = { ...box, y: box.y - lift }
        if (box && !L.settled) {
          // Still moving in (a drawer's slide, a pop-over opening, the page
          // it opened loading its panels)? Wait for two equal boxes in a row
          // and nothing moving it before scrolling by it or drawing at it --
          // but never longer than the cap: then it is drawn where it is.
          // To the pixel: a rising card's box, less what is left of its rise,
          // differs frame to frame only in the far decimals.
          const sig = `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.w)},${Math.round(box.h)}`
          const moving = sig !== L.lastBox || lift === null || (L.route && pageLoading())
          if (moving && waited < (L.route ? SETTLE_AFTER_ROUTE_MS : SETTLE_MS)) {
            L.lastBox = sig
            // On the same page the last drawing stays up a frame or two
            // rather than the page blinking dark between two steps.
            if (L.route || waited >= KEEP_MS) hold(view, L)
            return
          }
          L.settled = true
        }
        if (box) {
          // What can be seen of it: main's box under the top bar, not the window.
          area = visibleArea(L, view)
          if (L.scroller && L.scrolls < MAX_SCROLLS) {
            const sig = `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.w)},${Math.round(box.h)}`
            if (L.scrolls > 0) {
              // A scroll is under way: wait for it to end (the box holds
              // still) before judging where it landed or drawing the ring.
              L.scrollStill = sig === L.scrollBox ? L.scrollStill + 1 : 0
              L.scrollBox = sig
              // (A smooth scroll can take a frame or two to start: a box that
              // hasn't moved yet is not one that has arrived.)
              const unmoved = sig === L.scrollFrom && now - L.scrollAt < SCROLL_START_MS
              if ((L.scrollStill < SCROLL_STILL_FRAMES || unmoved) && now - L.scrollAt < SCROLL_WAIT_MS) {
                dimWhileMoving(view, L)
                return
              }
            }
            // Short of it still (and the last scroll moved it): once more,
            // with a jump. A box the scroll can't move is left where it is.
            if (needsScroll(box, area) && !(L.scrolls > 0 && sig === L.scrollFrom)) {
              // A big box goes to the top, less the note's room above it
              // when the note has no room beside it; any other is centered.
              const note = noteRef.current
              const margin = note && !phoneRef.current
                ? scrollMargin(box, { w: note.offsetWidth, h: note.offsetHeight }, view, area)
                : EDGE
              const dy = scrollDelta(box, area, margin)
              if (dy !== 0) {
                L.scroller.scrollBy({ top: dy, behavior: phoneRef.current || L.scrolls > 0 ? 'auto' : behavior })
                L.scrolls++
                L.scrollAt = now
                L.scrollFrom = sig
                L.scrollBox = ''
                L.scrollStill = 0
                // Measure again next frame, from where the scroll put it.
                return
              }
            }
            L.scrolls = MAX_SCROLLS
          }
          // A sample panel is lit flush with its own box: a pad around it
          // would show the page's text through the gap.
          const padded = holeFor(box, view, L.flush ? 0 : phoneRef.current ? PHONE_HOLE_PAD : HOLE_PAD)
          L.full = padded
          hole = clipBox(L.pinned ? edgeHole(padded, box, view) : padded, area)
        }
      }
      const holeSig = hole ? `${hole.x},${hole.y},${hole.w},${hole.h}` : '-'
      L.still = holeSig === L.lastHole ? L.still + 1 : 0
      L.lastHole = holeSig
      // A step with no target: what its note keeps clear of, those on screen.
      const clears: Box[] = []
      const avoids: Box[] = []
      if (!hole && L.status === 'none' && L.clear.length > 0 && !phoneRef.current) {
        for (const sel of L.clear) {
          const el = firstShown([sel])
          if (el) clears.push(holeFor(boxOf(el.getBoundingClientRect()), view))
        }
        for (const sel of L.avoid) {
          const el = firstShown([sel])
          if (el) avoids.push(boxOf(el.getBoundingClientRect()))
        }
      }
      if (!L.seen) {
        L.seen = true
        cb.current.seen(L.key)
      }
      // Now and then: which later steps of this chapter are done already,
      // so will skip without being seen -- the count leaves them out.
      if (poll || L.frame % AHEAD_EVERY === 1) cb.current.ahead()
      draw(hole, view, L, area, clears, avoids)
    }
    run()
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(pollTimer)
      window.clearTimeout(movingTimer)
      wakeRef.current = () => {}
      releaseSheet()
      giveRoomBack()
      observer?.disconnect()
      for (const type of WAKE_ON) window.removeEventListener(type, wake, { capture: true })
      for (const type of ACTED_ON) window.removeEventListener(type, acted, { capture: true })
    }
  }, [])

  const showMe = async () => {
    if (!step.doIt?.showMe) return
    const key = live.current.key
    // Pressed, so seen: it counts in "step n of m" even when Show me finishes
    // it before the loop has drawn it (otherwise the Advanced settings count
    // would fall from 2 to 1 mid-chapter).
    if (!live.current.seen) {
      live.current.seen = true
      cb.current.seen(key)
    }
    showMeFor.current = key
    setShowingFor(key)
    try {
      await step.doIt.showMe()
    } finally {
      window.setTimeout(() => {
        if (live.current.key !== key) return
        setShowingFor(null)
        if (!live.current.done) setStuckFor(key)
      }, 900)
    }
  }

  const canNext = !handsOn || done || stuck

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      // Not the page's: an open record or picker stays as it is.
      e.stopPropagation()
      e.preventDefault()
      pause()
    } else if (e.key === 'ArrowRight' && canNext) {
      e.preventDefault()
      go(1)
    } else if (e.key === 'ArrowLeft' && !first) {
      e.preventDefault()
      go(-1)
    }
  }

  const shown = shownSteps(chapter.steps.length, pos.s, (i) => skipped.has(`${pos.c}.${i}`) || aheadHas(ahead, pos.c, i))
  const n = shown.indexOf(pos.s) + 1
  const m = shown.length
  /** One step with nothing to count: the finish card and the install step. */
  const finishCard = chapter.id === 'finish' || chapter.id === INSTALL_CHAPTER.id
  const lone = m <= 1 && finishCard
  // A click on the dimmed page, or on a blocked button, only brings the note back into focus.
  const refocus = () => noteRef.current?.focus({ preventScroll: true })
  const forwardWheel = (e: WheelEvent) => document.querySelector('main')?.scrollBy({ top: e.deltaY })

  const dims = [0, 1, 2, 3].map((i) => (
    <div
      key={i}
      ref={(el) => { dimRefs.current[i] = el }}
      className={DIM}
      aria-hidden="true"
      onClick={refocus}
      onWheel={forwardWheel}
    />
  ))
  // Over the cut-out outside hands-on steps: shows the button, takes the press.
  const blocker = (
    <div
      ref={blockRef}
      aria-hidden="true"
      data-tour-blocker=""
      onClick={refocus}
      onWheel={forwardWheel}
      className={`fixed left-0 top-0 z-[56] ${handsOn ? 'pointer-events-none' : 'pointer-events-auto'}`}
    />
  )

  // A phone's note (`.ptour`): the body at 15 in the body line
  // height, and its buttons the 44 touch height (`.ptour .d-acts .btn`) at
  // the control size; a desk keeps the small set.
  const BODY = phone
    ? 'text-[length:var(--fs-15)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)]'
    : 'text-[length:var(--fs-14)] leading-[1.55] text-[var(--ds-color-muted)]'
  const btnSize = phone ? 'md' : 'sm'
  const btnTouch = phone ? 'min-h-[var(--ds-size-touch)]' : ''
  // Back, Show me and Next on a phone: the phone-tap height (48), the main
  // targets' size; Pause, the quiet one, keeps the touch height.
  const btnMain = phone ? 'min-h-[var(--ds-size-phoneTap)]' : ''

  return (
    <div ref={rootRef} className="group contents" data-tour-overlay="">
      {dims}
      <div
        ref={ringRef}
        aria-hidden="true"
        data-tour-ring=""
        className={
          'pointer-events-none fixed left-0 top-0 z-[56] rounded-[var(--r-s)] border-2 border-[var(--accent)] ' +
          `shadow-[0_0_0_0.25rem_var(--accent-soft),0_10px_26px_-8px_var(--ds-color-glow)] opacity-0 will-change-[transform,opacity] ${FADE} ` +
          // Cut short above a phone's sheet with no whole card to end under:
          // open at the foot, so it reads as going on below.
          'data-[cut=open]:rounded-b-none data-[cut=open]:border-b-transparent data-[cut=open]:shadow-none'
        }
      />
      {blocker}

      <div
        ref={noteRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-tour-note=""
        className={
          // The float (`pop-surface`): the opaque surface, the hairline, the
          // 2 px green rule on top, the 6 corners at the foot, the float
          // shadow; the page never reads through it. On a phone the
          // `.ptour`: 16 in on every side. No ring on
          // the note itself: it takes focus by script (tabIndex -1, never a
          // Tab stop); its buttons keep theirs.
          `${POP_SURFACE} pointer-events-auto fixed left-0 top-0 z-[62] ${phone ? 'p-4' : 'px-4.5 pt-4 pb-3.5'} ` +
          'opacity-0 focus-visible:outline-none! ' +
          // It fades in and out (opacity, --t-fast), and glides between two
          // places on one page (transform, while the loop marks the move)
          // over the tour glide, 320 ms (--ds-motion-slow).
          `will-change-[transform,opacity] ${FADE} group-data-[moving]:[transition-property:opacity,transform] group-data-[moving]:duration-[var(--ds-motion-slow)] ` +
          // A note with nothing to point at (the welcome) is wider, so it can
          // sit over the empty search and cover its one line whole, never
          // half of it, with room below the view switch at 1024x768.
          (phone ? '' : `${step.target?.length ? 'w-[21.25rem]' : 'w-[30rem]'} max-w-[calc(100vw-2rem)]`)
        }
        // A phone's sheet: the same EDGE on both sides as its left (the loop
        // places it at x = EDGE), in px, so larger text never makes it lean
        // (2rem at 125 % text would leave 16 | 24).
        style={phone ? { width: `calc(100vw - ${2 * EDGE}px)` } : undefined}
      >
        <span
          ref={arrowRef}
          aria-hidden="true"
          className={
            // Its two outer sides carry the note's edge, so it reads as part
            // of it: the hairline, or the green rule on the top side
            // (`.t-arrow`; `.t-arrow.down` under the note).
            'absolute left-0 top-0 -z-10 size-3 border-0 border-solid border-[var(--ds-color-line-2)] ' +
            'bg-[var(--ds-color-surface)] opacity-0 ' +
            '[[data-side=below]>&]:border-t-[length:var(--ds-line-rule)] [[data-side=below]>&]:border-t-[var(--ds-color-accent)] ' +
            '[[data-side=below]>&]:border-t [[data-side=below]>&]:border-l ' +
            '[[data-side=above]>&]:border-b [[data-side=above]>&]:border-r ' +
            '[[data-side=right]>&]:border-b [[data-side=right]>&]:border-l ' +
            '[[data-side=left]>&]:border-t [[data-side=left]>&]:border-r'
          }
        />

        {/* One line the screen reader reads on every step. */}
        <p className="sr-only" role="status" aria-live="polite">
          {`${chapter.title}. Step ${n} of ${m}: ${title}`}
        </p>

        {/* The step line (`.t-step`): 13 at 600 in the green, the
            chapter muted at 500 on the right. */}
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[length:var(--fs-13)] leading-[var(--ds-type-lh-ui)] font-semibold text-[var(--ds-color-accent)]">
          {/* The finish card and the install step read only "Tour": "step 1
              of 1" tells nothing, as a lone dot would. */}
          {lone
            ? <span>Tour</span>
            : <span>Tour · step <span className="numeric">{n}</span> of <span className="numeric">{m}</span></span>}
          <span className="font-medium text-[var(--ds-color-muted)]">{chapter.title}</span>
        </p>

        {/* On a phone `.ptour h3`: 19 at 700, the title line
            height. */}
        <h2
          id={titleId}
          className={
            'mt-2 font-bold text-[var(--ds-color-ink)] ' +
            (phone
              ? 'text-[length:var(--fs-19)] leading-[var(--ds-type-lh-title)] tracking-[-0.012em]'
              : 'text-[length:var(--fs-17)] leading-snug')
          }
        >
          {title}
        </h2>
        {loadingNote ? (
          <p id={bodyId} className={`mt-1.5 ${BODY}`} data-tour-loading="">
            Loading results…
          </p>
        ) : (
          <p id={bodyId} className={`mt-1.5 ${BODY} [text-wrap:pretty]`}>
            {keepWhole(body)}
          </p>
        )}
        {step.tip && !loadingNote && (
          // On a phone the tip line: the 14 size, muted, under the
          // body; at a desk the info mark leads it.
          <p
            className={
              'flex items-start gap-2 leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)] ' +
              (phone ? 'mt-1.5 text-[length:var(--fs-14)]' : 'mt-2.5 text-[length:var(--fs-13)]')
            }
          >
            {!phone && <Icon name="info-circle" size="sm" className="icon--accent mt-0.5 flex-none" />}
            <span className="[text-wrap:pretty]">{keepWhole(step.tip)}</span>
          </p>
        )}
        {step.doIt && !loadingNote && (
          // The standard's `.t-do`: the green wash, radius 4, the ink at 600
          // in the 14 size, the hand in green; on a phone 40 tall at least.
          <p
            className={
              'flex items-start gap-2 rounded-[var(--ds-radius-s)] bg-[var(--ds-color-accent-soft)] px-3 py-2 ' +
              'text-[length:var(--fs-14)] leading-[var(--ds-type-lh-ui)] font-semibold text-[var(--ds-color-ink)] ' +
              (phone ? 'mt-3 min-h-10' : 'mt-3')
            }
            data-tour-turn={done ? 'done' : 'waiting'}
          >
            <Icon name={done ? 'check' : 'hand'} size="sm" className="icon--accent flex-none" />
            {done ? (readText ? `Done. ${readText}` : 'Done.') : `Your turn: ${step.doIt.label}.`}
          </p>
        )}
        {installLine && (
          // The install step's line, in the `.t-do` look: the clicks this
          // browser needs (no button to press), or done with its check mark.
          <p
            className={
              'flex items-start gap-2 rounded-[var(--ds-radius-s)] bg-[var(--ds-color-accent-soft)] px-3 py-2 ' +
              'text-[length:var(--fs-14)] leading-[var(--ds-type-lh-ui)] font-semibold text-[var(--ds-color-ink)] ' +
              (phone ? 'mt-3 min-h-10' : 'mt-3')
            }
            data-tour-install={installLine.kind}
          >
            <Icon name={installLine.kind === 'done' ? 'check' : 'menu'} size="sm" className="icon--accent mt-0.5 flex-none" />
            {installLine.text}
          </p>
        )}
        {step.stopsBefore && !loadingNote && (
          <p
            className={
              'mt-3 flex items-center gap-2 rounded-[var(--ds-radius-s)] bg-[var(--ds-color-surface-2)] px-3 py-2 ' +
              'leading-[var(--ds-type-lh-ui)] font-semibold text-[var(--ds-color-ink)] ' +
              (phone ? 'min-h-10 text-[length:var(--fs-14)]' : 'text-[length:var(--fs-13)]')
            }
          >
            <Icon name="shield" size="sm" className="icon--accent flex-none" />
            The tour stops here. Nothing is sent or saved.
          </p>
        )}

        {/* Progress through this chapter. The finish card and the install
            step have no row: a lone dot tells nothing. */}
        {/* On a phone the dots, Pause and the right group share one grid:
            Pause on the left of the group's row; where that row does not fit
            (390 at 125 % text, or 360 with Back and Show me both), Pause
            goes up to the right of the dots line instead (the loop sets
            `data-tight`), so the row never breaks into two. */}
        <div
          className={
            // The first column takes its own width (Pause, or the dots when
            // tight) and the second the rest: with an `auto` second column
            // beside a `1fr` first one, the group is given less than its
            // width and breaks in two (Back and Show me, then Next alone).
            phone
              ? 'mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-3 ' +
                (lone
                  ? "[grid-template-areas:'pause_acts'] in-data-[tight]:[grid-template-areas:'pause_pause'_'acts_acts']"
                  : "[grid-template-areas:'dots_dots'_'pause_acts'] in-data-[tight]:[grid-template-areas:'dots_pause'_'acts_acts']")
              : 'contents'
          }
        >
        {!lone && (
          <div className={`${phone ? '[grid-area:dots]' : 'mt-3.5'} flex items-center gap-1.5`} aria-hidden="true" data-tour-dots="">
            {shown.map((i) => (
              <span
                key={chapter.steps[i].key}
                data-tour-dot=""
                // The standard's `.t-dots i`: 16 by 4, the 2 corner; the
                // step you are on in green, the rest in line-2.
                className={`h-1 w-4 rounded-[var(--ds-radius-xs)] ${i === pos.s ? 'bg-[var(--ds-color-accent)]' : 'bg-[var(--ds-color-line-2)]'}`}
              />
            ))}
          </div>
        )}

        {/* Pause on the left; Back, Show me and Next a group at the right that
            wraps as one, so the primary stays at the right edge when the row
            runs out of room (360 px at 125 % text). */}
        <div className={phone ? 'contents' : 'mt-3 flex flex-wrap items-center gap-2'}>
          {/* The finish card offers no Pause: there is nothing left to come
              back to, only Back and Finish. */}
          {!finishCard && (
            <Button
              variant="ghost"
              size={btnSize}
              className={phone ? `${btnTouch} justify-self-start [grid-area:pause] in-data-[tight]:justify-self-end` : btnTouch}
              data-tour-pause=""
              onClick={pause}
            >
              {mode === 'skippable' ? 'Skip the tour' : 'Pause'}
            </Button>
          )}
          <div
            className={
              'flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 ' +
              (phone ? 'justify-self-end [grid-area:acts]' : 'ml-auto')
            }
            data-tour-acts=""
          >
            {/* The first step has nowhere to go back to: no Back, as the last has Finish for Next. */}
            {!first && <Button size={btnSize} className={btnMain} variant="secondary" onClick={() => go(-1)}>Back</Button>}
            {handsOn && !done && step.doIt?.showMe && (
              // The press stays on the tour: a pop-over the step is about (the
              // open Specialty list) takes a press anywhere else for "close",
              // and Show me then has to open it again -- the list shuts, comes
              // back row by row and shuts again, in one lurching second.
              // Busy, it keeps its width: the dots sit inside it over the
              // hidden words, so the button row never changes layout
              // mid-step (Button's own `loading` puts the dots beside the words
              // and grows it 83 -> 109).
              <Button
                size={btnSize}
                className={`${btnMain} relative${showing ? ' opacity-100 cursor-progress' : ''}`}
                variant="secondary"
                disabled={showing}
                aria-busy={showing || undefined}
                aria-label="Show me"
                data-tour-showme=""
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => void showMe()}
              >
                <span className={showing ? 'invisible' : undefined}>Show me</span>
                {showing && (
                  <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                    <span className="busy"><i /><i /><i /></span>
                  </span>
                )}
              </Button>
            )}
            {last ? (
              // Beside Install, Finish steps back to the second look: one primary.
              <Button size={btnSize} className={btnMain} variant={canPrompt ? 'secondary' : 'primary'} onClick={() => onFinish(false)}>Finish</Button>
            ) : (
              // Beside Install, Next steps back to the second look: one primary.
              <Button size={btnSize} className={btnMain} variant={canPrompt ? 'secondary' : 'primary'} disabled={!canNext} onClick={() => go(1)}>Next</Button>
            )}
            {canPrompt && (
              // The browser's own install prompt (Chromium), shown once.
              <Button size={btnSize} className={btnMain} variant="primary" data-tour-install-button="" onClick={() => void onInstall()}>Install</Button>
            )}
          </div>
        </div>
        </div>
      </div>
      {/* Over the cut-out while it opens: fades out as the step fades in. */}
      <div
        ref={lidRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-[55] h-px w-px origin-top-left bg-[var(--backdrop)] opacity-0 will-change-[transform,opacity] ${FADE}`}
      />
    </div>
  )
}
