import { useLayoutEffect, type RefObject } from 'react'

/**
 * A List row's name cell says
 * the office's name in full, then its specialty, then its town, then the
 * dotted leader to the fax. The town is never cut. When the rail cannot hold the specialty and the
 * whole town, the specialty takes its short form ("Cardiology +1") first;
 * when even that leaves the town short of room, the town takes a second line
 * (`wrap`), under the name and the specialty, in full. The specialty is
 * never cut at any step.
 *
 * The cell carries the choice as `data-fit`: absent or `full`, `short`, or
 * `wrap`. One shared ResizeObserver decides every row on the page; widths are
 * read with a canvas in the cell's own font, so the hidden form never has to
 * be drawn to be measured. Without a ResizeObserver or a canvas (jsdom) the
 * cell keeps its first answer, the full form.
 */

/** The dotted leader's own minimum (design standard `.spt .lead`: 18 px at least). */
const LEADER_MIN = 18
/** Spare width the whole town is given beyond its measured text: a canvas
 *  reads a few px under what the layout draws (kerning, subpixel steps), and
 *  a town one px short would end in "…". */
const TOWN_SLACK = 8

let observer: ResizeObserver | null = null
let ctx: CanvasRenderingContext2D | null | undefined
/** The font the canvas was last set to: setting `font` parses it, so it is set only when it changes. */
let ctxFont = ''
/** Text widths already measured, by font and text: a page re-drawn (a new
 *  search, the next stage) measures only the words it has not met. */
const widths = new Map<string, number>()
const WIDTHS_CAP = 4000

function context(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx
  try {
    ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  } catch {
    ctx = null
  }
  return ctx
}

/**
 * The computed styles one decision pass reads, by the element's classes in
 * its cell's classes: every row's name, specialty and town share a font, so
 * a page of rows reads a handful of styles, not five per row. Kept for one
 * pass only (a resize or a 125 % text setting changes them).
 */
type StyleCache = Map<string, { font: string; spacing: number }>

function fontOf(el: Element, cell: Element, cache: StyleCache): { font: string; spacing: number } {
  const key = `${cell.className}\u0000${el.className}`
  let hit = cache.get(key)
  if (!hit) {
    const cs = getComputedStyle(el)
    hit = {
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      spacing: Number.parseFloat(cs.letterSpacing) || 0,
    }
    cache.set(key, hit)
  }
  return hit
}

/** The text's width in the element's own computed font, or null where nothing can measure. */
function textWidth(el: Element | null, text: string, cell: Element, cache: StyleCache): number | null {
  if (!el || !text) return el ? 0 : null
  const c = context()
  if (!c) return null
  const { font, spacing } = fontOf(el, cell, cache)
  const key = `${font}\u0000${text}`
  const known = widths.get(key)
  if (known !== undefined) return known + spacing * text.length
  if (ctxFont !== font) {
    c.font = font
    ctxFont = font
  }
  const w = c.measureText(text).width
  if (widths.size >= WIDTHS_CAP) widths.clear()
  widths.set(key, w)
  return w + spacing * text.length
}

export type NameFit = 'full' | 'short' | 'wrap'

/**
 * The choice for one cell, from its parts' widths (exported for its test):
 * the specialty's form, and whether the town still fits on the line. The
 * town is counted whole: the specialty takes
 * its short form before the town is asked to give anything up, and a town
 * that still does not fit goes to the second line in full, never cut
 * mid-word.
 */
export function chooseFit(parts: {
  box: number
  gap: number
  name: number
  full: number
  short: number
  town: number
  extra: number
}): NameFit {
  const { box, gap, name, full, short, town, extra } = parts
  // Gaps: name | specialty | (town) | (tag shapes) | leader.
  const fixed = name + extra + LEADER_MIN + gap * (2 + (extra > 0 ? 1 : 0))
  // The whole town, with its gap: it is never cut to a few letters.
  const townCost = town > 0 ? town + TOWN_SLACK + gap : 0
  if (fixed + full + townCost <= box) return 'full'
  if (fixed + short + townCost <= box) return 'short'
  return 'wrap'
}

/** What one cell reads, before anything is written. */
function measure(cell: HTMLElement, cache: StyleCache): NameFit | null {
  const name = cell.querySelector<HTMLElement>(':scope > .cr-c-name')
  const full = cell.querySelector<HTMLElement>('.cr-sp-full')
  const short = cell.querySelector<HTMLElement>('.cr-sp-short')
  const town = cell.querySelector<HTMLElement>('.cr-c-town')
  const extra = cell.querySelector<HTMLElement>('.cr-tg-mini')
  if (!name || !full) return null
  const fullW = textWidth(full, full.textContent ?? '', cell, cache)
  const shortW = short ? textWidth(short, short.textContent ?? '', cell, cache) : fullW
  let townW = town ? textWidth(town, town.textContent ?? '', cell, cache) : 0
  // The town is drawn after its own "·" and that dot's margin (compact.css
  // `.cr-sp + .cr-c-town::before`); the whole of it must fit, so both count.
  if (town && townW !== null && townW > 0) {
    const dot = textWidth(town, '\u00b7', cell, cache) ?? 0
    const margin = Number.parseFloat(getComputedStyle(town, '::before').marginRight) || 0
    townW += dot + margin
  }
  if (fullW === null || shortW === null || townW === null) return null
  // The name's own width, whole: it never shrinks for the others.
  // (its title, never its text: the text carries the town for a screen reader).
  const nameW = textWidth(name, name.getAttribute('title') ?? name.textContent ?? '', cell, cache) ?? name.offsetWidth
  const gapKey = `${cell.className}\u0000gap`
  let gap = cache.get(gapKey)?.spacing
  if (gap === undefined) {
    gap = Number.parseFloat(getComputedStyle(cell).columnGap) || 0
    cache.set(gapKey, { font: '', spacing: gap })
  }
  return chooseFit({
    box: cell.clientWidth,
    gap,
    name: nameW,
    full: Math.ceil(fullW) + 1,
    short: Math.ceil(shortW) + 1,
    town: Math.ceil(townW),
    extra: extra ? extra.offsetWidth : 0,
  })
}

/** The width each cell was last decided at: a cell whose box keeps its
 *  width (its height changing with the choice) is not decided again. */
const decidedAt = new WeakMap<HTMLElement, number>()
/** Every cell on the page, for the web font's arrival. */
const live = new Set<HTMLElement>()

/**
 * Decide a set of cells in two passes, every read first and every write
 * after: one layout for the whole page, never one per row (a write between
 * two rows' reads makes the browser lay the page out again for each row --
 * a frame spike when a page of results arrives).
 */
function decideAll(cells: Iterable<HTMLElement>, force = false): void {
  const cache: StyleCache = new Map()
  const out: Array<[HTMLElement, NameFit, number]> = []
  for (const cell of cells) {
    if (!cell.isConnected) continue
    const box = cell.clientWidth
    if (!force && decidedAt.get(cell) === box) continue
    const fit = measure(cell, cache)
    if (fit) out.push([cell, fit, box])
  }
  for (const [cell, fit, box] of out) {
    decidedAt.set(cell, box)
    if (cell.dataset.fit !== fit) cell.dataset.fit = fit
  }
}

let fontsWatched = false

/** Cells mounted (or given new words) in this commit, decided together. */
const pending = new Set<HTMLElement>()
let flushQueued = false
function queueDecide(cell: HTMLElement): void {
  pending.add(cell)
  if (flushQueued) return
  flushQueued = true
  // After every layout effect of the commit, before the frame is painted:
  // one pass for all the rows the commit drew, offscreen ones too (their
  // `content-visibility` would hold the observer's first report back until
  // they scroll in, leaving their height a guess until then).
  queueMicrotask(() => {
    flushQueued = false
    const cells = [...pending]
    pending.clear()
    decideAll(cells)
  })
}

function shared(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null
  observer ??= new ResizeObserver((entries) => {
    decideAll(entries.map((entry) => entry.target as HTMLElement))
  })
  // The web font changes every width: decide every cell once more when it
  // is in (one promise for the page, not one per row).
  if (!fontsWatched && typeof document !== 'undefined' && document.fonts?.ready) {
    fontsWatched = true
    const redecide = () => {
      widths.clear()
      ctxFont = ''
      decideAll(live, true)
    }
    void document.fonts.ready.then(redecide)
    // A face is fetched when its text is first drawn, which can be after
    // `ready` has already settled (rows drawn by a later search): each batch
    // that finishes loading decides the rows again with the real widths.
    document.fonts.addEventListener?.('loadingdone', redecide)
  }
  return observer
}

/**
 * Keep the cell's `data-fit` right for as long as it is on the page. The
 * first answer is made for all the rows of a commit together, once their
 * layout effects have run (queueDecide); after that the shared observer
 * answers a change of width. A new `key` (the cell's words changed) decides
 * it again.
 */
export function useNameFit(cell: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const el = cell.current
    const ro = shared()
    if (!el || !ro) return undefined
    decidedAt.delete(el)
    live.add(el)
    queueDecide(el)
    ro.observe(el)
    return () => {
      ro.unobserve(el)
      live.delete(el)
      pending.delete(el)
    }
  }, [cell, key])
}
