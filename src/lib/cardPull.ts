import { reducedMotion } from '../ui/motion'

/**
 * The card pull: opening an office lifts a copy of the row that was pressed
 * out of the list and carries it into the record's head, where it lands as
 * the head itself. The copy travels 320 ms (the "slow" motion token) on the
 * ease-out, turning -1deg
 * as it lifts at 55 % of the way and settling at .96 as it fades; the head is
 * held clear while it travels and fades in over 160 ms (fast) when it lands.
 * Transform and opacity only. Under reduced motion nothing moves: the head is
 * simply there.
 *
 * Where the row was: Search's rows (`[data-office-card]`) and a place's
 * offices (`[data-office]`) are pressed to open a record, so a press inside
 * one is noted here, in the capture phase, before Search opens the drawer --
 * its rectangle and a copy of it. The record takes the note for its own
 * office when it opens (`takePullSource`), so Search hands the rectangle to
 * the record without either knowing the other's markup. A note is good for
 * a moment only (a record that opens later, from somewhere else, has no
 * pull), and is used once.
 *
 * The copy is drawn as a slip: the row's own markup on the surface, with
 * the slip shadow (--ds-elev-slip, made of --ds-color-slip), as wide as the
 * drawer it flies into. It is drawn over
 * the drawer (z 55: the drawer is 50, pop-overs and the tour 60), is never
 * read out and never takes a press.
 */

const ROW = '[data-office-card], [data-office]'
/** How long a press stays the source of the next record's pull. A record on
 *  its own page reads its office first, so it gets longer. */
const FRESH_MS = 2000
/** The design tokens' slow and fast motion durations. */
const TRAVEL_MS = 320
const LAND_MS = 160
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'

interface Source {
  id: number
  rect: { left: number; top: number; width: number }
  copy: HTMLElement
  /**
   * The copy inside bare copies of the boxes it sat in, up to the results'
   * own size container (`cr-res`), so the slip is drawn by the same rules
   * at the drawer's width -- the row's own layout for a 560 column. Null
   * where the row sits in no such container (a place record's office).
   */
  frame: HTMLElement | null
  at: number
}

/** The results' size container the rows are laid out against (compact.css). */
const CONTAINER = 'cr-res'

/**
 * Bare copies of the boxes from the row's size container down to its
 * parent, each holding the next, the copy innermost: their classes keep
 * every rule that draws the row (`.cr-tbl` and its columns, the container
 * queries), and none adds a box of its own (no margin, padding, border or
 * height; never sticky). The outermost is returned.
 */
function frameOf(row: HTMLElement, copy: HTMLElement): HTMLElement | null {
  const chain: HTMLElement[] = []
  for (let el = row.parentElement; el && el !== document.body; el = el.parentElement) {
    chain.push(el)
    if ((getComputedStyle(el).containerName || '').split(/\s+/).includes(CONTAINER)) {
      let inner: HTMLElement = copy
      for (const box of chain) {
        const bare = box.cloneNode(false) as HTMLElement
        bare.removeAttribute('id')
        bare.removeAttribute('data-tour')
        bare.removeAttribute('aria-labelledby')
        bare.removeAttribute('role')
        Object.assign(bare.style, {
          margin: '0', padding: '0', border: '0', height: 'auto', minHeight: '0', maxHeight: 'none',
          position: 'static', transform: 'none', overflow: 'visible', boxShadow: 'none', background: 'none',
        })
        bare.appendChild(inner)
        inner = bare
      }
      inner.setAttribute('aria-hidden', 'true')
      inner.setAttribute('inert', '')
      return inner
    }
  }
  return null
}

let last: Source | null = null
let installed = false

const idOf = (row: Element): number =>
  Number(row.getAttribute('data-office-card') ?? row.getAttribute('data-office'))

function notePress(e: Event): void {
  const target = e.target
  if (!(target instanceof Element)) return
  const row = target.closest(ROW)
  if (!(row instanceof HTMLElement)) return
  const id = idOf(row)
  if (!Number.isInteger(id) || id <= 0) return
  const r = row.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return
  const copy = row.cloneNode(true) as HTMLElement
  // A copy is a picture of the row: no ids twice on the page, nothing to
  // read out or to press.
  for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
  copy.setAttribute('aria-hidden', 'true')
  copy.setAttribute('inert', '')
  copy.removeAttribute('data-tour')
  copy.querySelectorAll('[data-tour]').forEach((el) => el.removeAttribute('data-tour'))
  last = { id, rect: { left: r.left, top: r.top, width: r.width }, copy, frame: frameOf(row, copy), at: Date.now() }
}

/** Starts noting presses on rows (once per app load). */
export function installCardPull(): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('click', notePress, true)
}

/** The row pressed for this office a moment ago, used once; null if none. */
export function takePullSource(officeId: number): Source | null {
  const src = last
  if (!src || src.id !== officeId || Date.now() - src.at > FRESH_MS) return null
  last = null
  return src
}

/**
 * Plays the pull from `src` into `head`, or only the head's landing when
 * there is no row to pull (a record opened from a link, the palette, or a
 * page of its own). Nothing under reduced motion, or where the browser has no
 * Web Animations.
 */
export function playCardPull(src: Source | null, head: HTMLElement | null): void {
  if (!head || reducedMotion() || typeof head.animate !== 'function') return
  if (!src) {
    head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LAND_MS, easing: EASE })
    return
  }
  // Where the head will be once its drawer has slid in: the drawer enters
  // from 24 to the right (overlays.css @starting-style), so its current
  // `translate` is taken off.
  const panel = head.closest('.drawer')
  const shift = panel ? Number.parseFloat(getComputedStyle(panel).translate) || 0 : 0
  const to = head.getBoundingClientRect()
  const dx = to.left - shift - src.rect.left
  const dy = to.top - src.rect.top

  /* The slip is drawn at the drawer's width (the head's), never the row's:
     the row is up to 1,500 wide at a desk, the record 560, and a slip as
     wide as the list reads as the list flying, not one office. Inside its frame the copy is laid out for that width
     by the results' own rules. */
  const copy = src.frame ?? src.copy
  Object.assign(copy.style, {
    position: 'fixed',
    zIndex: '55',
    left: `${src.rect.left}px`,
    top: `${src.rect.top}px`,
    width: `${Math.round(to.width) || src.rect.width}px`,
    margin: '0',
    pointerEvents: 'none',
    background: 'var(--ds-color-surface)',
    borderRadius: 'var(--ds-radius-m)',
    boxShadow: 'var(--ds-elev-slip)',
  })
  document.body.appendChild(copy)
  const held = head.style.opacity
  head.style.opacity = '0'
  const land = () => {
    copy.remove()
    head.style.opacity = held
    head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LAND_MS, easing: EASE })
  }
  const travel = copy.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 10}px) rotate(-1deg)`, opacity: 0.9, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.96)`, opacity: 0 },
    ],
    { duration: TRAVEL_MS, easing: EASE, fill: 'forwards' },
  )
  travel.onfinish = land
  travel.oncancel = land
}

/** Tests only: a fresh app load. */
export function resetCardPullForTests(): void {
  last = null
}
