import type { Side } from '../../lib/tutorial'

/**
 * The tour's placement maths, kept pure so it can be tested without a
 * browser: where the cut-out goes, where the note sits beside it, and which
 * edge a phone's bottom sheet takes. Pixel constants live here because this
 * is geometry on measured boxes, not styling.
 */

export interface Box { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }

/** Room around the element inside the cut-out. */
export const HOLE_PAD = 8
/** From the cut-out to the note (room for the arrow). */
export const NOTE_GAP = 14
/** The note never comes closer than this to the screen's edge (the 16 gutter). */
export const EDGE = 16
/** How far from its ends the arrow may sit along the note's edge. */
const ARROW_INSET = 20

/** The smallest box around every measured rect that has a size. */
export function unionBox(rects: Array<{ left: number; top: number; width: number; height: number } | null | undefined>): Box | null {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const r of rects) {
    if (!r || (r.width === 0 && r.height === 0)) continue
    x1 = Math.min(x1, r.left)
    y1 = Math.min(y1, r.top)
    x2 = Math.max(x2, r.left + r.width)
    y2 = Math.max(y2, r.top + r.height)
  }
  if (x1 === Infinity) return null
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** The cut-out: the box plus its padding, whole pixels, kept on screen. */
export function holeFor(box: Box, view: Size, pad = HOLE_PAD): Box {
  const x = Math.max(0, Math.floor(box.x - pad))
  const y = Math.max(0, Math.floor(box.y - pad))
  const right = Math.min(view.w, Math.ceil(box.x + box.w + pad))
  const bottom = Math.min(view.h, Math.ceil(box.y + box.h + pad))
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) }
}

/** Where two boxes overlap; null when they don't. */
export function clipBox(box: Box, area: Box): Box | null {
  const x = Math.max(box.x, area.x)
  const y = Math.max(box.y, area.y)
  const right = Math.min(box.x + box.w, area.x + area.w)
  const bottom = Math.min(box.y + box.h, area.y + area.h)
  if (right <= x || bottom <= y) return null
  return { x, y, w: right - x, h: bottom - y }
}

/** Whether a box sits wholly inside an area (the visible part of what scrolls it). */
export function within(box: Box, area: Box): boolean {
  return box.y >= area.y && box.y + box.h <= area.y + area.h && box.x >= area.x && box.x + box.w <= area.x + area.w
}

/**
 * Whether to scroll an area for a box: not when it already shows whole, and
 * not when it is taller than the area with its top already near the area's
 * top -- a record in a drawer's body, whose sticky header the scroll would
 * push the record's own first lines under. Scrolling can't show all of
 * it, and its top is where reading starts. A tall box whose top sits lower
 * than the area's first quarter does scroll up (an opened group whose
 * offices are below the screen's edge).
 */
export function needsScroll(box: Box, area: Box): boolean {
  if (within(box, area)) return false
  const topShows = box.y >= area.y && box.y < area.y + area.h
  const topNearTop = box.y <= area.y + area.h / 4
  return !(box.h > area.h && topShows && topNearTop)
}

/**
 * The margin a scroll leaves above a big box: the plain edge when the note
 * fits beside it (left or right), else room for the note above it, so the
 * note never has to sit over what it points at (an opened group at 1024
 * wide fills main, with no room on either side).
 */
export function scrollMargin(box: Box, note: Size, view: Size, area: Box): number {
  const beside = Math.max(
    box.x - HOLE_PAD - NOTE_GAP - EDGE,
    view.w - (box.x + box.w + HOLE_PAD) - NOTE_GAP - EDGE,
  )
  if (beside >= note.w) return EDGE
  return Math.max(EDGE, EDGE + note.h + NOTE_GAP + HOLE_PAD - area.y)
}

/**
 * How far to scroll an area so a box shows in it: centered, or its top
 * `margin` below the area's top when it is too tall to center. The area is
 * `main`'s visible box, which starts under the top bar, so the margin is
 * kept below the bar.
 */
export function scrollDelta(box: Box, area: Box, margin = EDGE): number {
  if (box.h > area.h * 0.6) return Math.round(box.y - (area.y + margin))
  return Math.round(box.y + box.h / 2 - (area.y + area.h / 2))
}

/** The four dimmed panels around a cut-out: top, bottom, left, right. */
export function dimPanels(hole: Box | null, view: Size): [Box, Box, Box, Box] {
  if (!hole) return [{ x: 0, y: 0, w: view.w, h: view.h }, ZERO, ZERO, ZERO]
  const below = hole.y + hole.h
  const right = hole.x + hole.w
  return [
    { x: 0, y: 0, w: view.w, h: hole.y },
    { x: 0, y: below, w: view.w, h: Math.max(0, view.h - below) },
    { x: 0, y: hole.y, w: hole.x, h: hole.h },
    { x: right, y: hole.y, w: Math.max(0, view.w - right), h: hole.h },
  ]
}
const ZERO: Box = { x: 0, y: 0, w: 0, h: 0 }

export interface NotePlace {
  x: number
  y: number
  /** Which side of the cut-out the note is on; `center` has no arrow. */
  side: Side | 'center'
  /** The arrow's offset along the note's facing edge, from its start. */
  arrow: number
  /** False when no side had room and the note sits over part of the cut-out. */
  fits: boolean
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, hi < lo ? lo : v))

/**
 * Beside the cut-out on the preferred side if it fits, else the first side
 * that does, else the side with the most room (overlapping the page, never
 * the screen's edge). No cut-out: centered.
 */
export function placeNote(hole: Box | null, note: Size, view: Size, prefer?: Side): NotePlace {
  if (!hole) {
    return { x: Math.round((view.w - note.w) / 2), y: Math.round((view.h - note.h) / 2), side: 'center', arrow: 0, fits: true }
  }
  const order: Side[] = [...new Set<Side>([prefer ?? 'right', 'right', 'below', 'left', 'above'])]
  const room: Record<Side, number> = {
    right: view.w - (hole.x + hole.w) - NOTE_GAP - EDGE,
    left: hole.x - NOTE_GAP - EDGE,
    below: view.h - (hole.y + hole.h) - NOTE_GAP - EDGE,
    above: hole.y - NOTE_GAP - EDGE,
  }
  const need = (side: Side) => (side === 'right' || side === 'left' ? note.w : note.h)
  const fits = (side: Side) => room[side] >= need(side) &&
    (side === 'right' || side === 'left' ? note.h <= view.h - 2 * EDGE : note.w <= view.w - 2 * EDGE)
  const fitting = order.find(fits)
  const side = fitting ?? order.reduce((best, s) => (room[s] - need(s) > room[best] - need(best) ? s : best), order[0])
  return at(side, hole, note, view, fitting !== undefined)
}

function at(side: Side, hole: Box, note: Size, view: Size, fits: boolean): NotePlace {
  const cx = hole.x + hole.w / 2
  const cy = hole.y + hole.h / 2
  let x: number
  let y: number
  if (side === 'right' || side === 'left') {
    x = side === 'right' ? hole.x + hole.w + NOTE_GAP : hole.x - NOTE_GAP - note.w
    y = cy - note.h / 2
  } else {
    y = side === 'below' ? hole.y + hole.h + NOTE_GAP : hole.y - NOTE_GAP - note.h
    x = cx - note.w / 2
  }
  x = Math.round(clamp(x, EDGE, view.w - EDGE - note.w))
  y = Math.round(clamp(y, EDGE, view.h - EDGE - note.h))
  const along = side === 'right' || side === 'left' ? cy - y : cx - x
  const length = side === 'right' || side === 'left' ? note.h : note.w
  return { x, y, side, arrow: Math.round(clamp(along, ARROW_INSET, length - ARROW_INSET)), fits }
}

/**
 * A note with no target and no room below what it keeps clear of (the
 * welcome note at 1024x768 would otherwise go above the empty search, over
 * the filters and the Name menu): over the card itself instead, centered on
 * it across, and down the page as near its middle as it can sit while
 * staying below every box in `avoid` that it would otherwise overlap (the
 * filters, the view switch) and on screen. `fits` is false when that leaves
 * no room; the note then sits as low as the screen allows.
 */
export function placeOver(card: Box, avoid: Box[], note: Size, view: Size): NotePlace {
  const x = Math.round(clamp(card.x + card.w / 2 - note.w / 2, EDGE, view.w - EDGE - note.w))
  const floor = avoid
    .filter((b) => b.x < x + note.w && b.x + b.w > x)
    .reduce((lowest, b) => Math.max(lowest, b.y + b.h + NOTE_GAP), EDGE)
  const ceiling = view.h - EDGE - note.h
  const middle = card.y + card.h / 2 - note.h / 2
  const fits = floor <= ceiling
  const y = Math.round(fits ? clamp(middle, floor, ceiling) : Math.max(EDGE, ceiling))
  return { x, y, side: 'center', arrow: 0, fits }
}

/**
 * How far to scroll the area so a note that had no room above or below its
 * cut-out gets it, with its full gap (the dashboard's to-do list at 1024x768
 * would leave the note 29 short below, pressed onto the ring). Positive
 * scrolls the page up. Never so far that the cut-out leaves the area; zero
 * for a note beside its cut-out or one that already fits.
 */
export function noteShortfall(hole: Box, place: NotePlace, note: Size, view: Size, area: Box): number {
  if (place.fits) return 0
  if (place.side === 'below') {
    const need = hole.y + hole.h + NOTE_GAP + note.h + EDGE - view.h
    const most = hole.y - area.y
    return need > 0 && most > 0 ? Math.ceil(Math.min(need, most)) : 0
  }
  if (place.side === 'above') {
    const need = EDGE + note.h + NOTE_GAP - hole.y
    const most = area.y + area.h - (hole.y + hole.h)
    return need > 0 && most > 0 ? -Math.ceil(Math.min(need, most)) : 0
  }
  return 0
}

/**
 * A phone's bottom sheet: at the bottom unless that would cover the cut-out,
 * then at the top if the cut-out clears it there, else wherever it covers
 * less of it. A cut-out taller than the room beside the sheet at either edge
 * (a record that fills the screen) keeps the sheet at the bottom: reading
 * starts at its top, which a sheet at the top would cover.
 */
export function sheetEdge(hole: Box | null, sheetH: number, view: Size): 'bottom' | 'top' {
  if (!hole) return 'bottom'
  const bottomStart = view.h - EDGE - sheetH
  if (hole.y + hole.h <= bottomStart) return 'bottom'
  const topEnd = EDGE + sheetH
  if (hole.y >= topEnd) return 'top'
  if (hole.h > bottomStart && hole.h > view.h - topEnd) return 'bottom'
  const coverBottom = hole.y + hole.h - bottomStart
  const coverTop = topEnd - hole.y
  return coverTop < coverBottom ? 'top' : 'bottom'
}

/**
 * How far to scroll the page so the cut-out clears a bottom sheet, keeping
 * its top under `topLimit` (the top bar). Zero when it already clears or
 * cannot be helped by scrolling.
 */
export function sheetScroll(hole: Box, sheetH: number, view: Size, topLimit: number): number {
  const clearLine = view.h - EDGE - sheetH - NOTE_GAP
  const over = hole.y + hole.h - clearLine
  if (over <= 0) return 0
  const most = hole.y - topLimit
  return most > 0 ? Math.min(over, most) : 0
}

/** A block inside a target a cut shouldn't run through (a card, a row with a rule), top to bottom. */
export interface Span { top: number; bottom: number }

/**
 * How much of the room above the sheet a clean cut must still light, so the
 * highlight never shrinks to a sliver just to end between two cards.
 */
const CUT_MIN_SHARE = 0.5

/**
 * The cut-out on a phone never runs under the sheet (tall targets -- an
 * opened group, the record, the dashboard's to-do list and its cards --
 * would have their ring go on behind the note). What is
 * taller than the room the sheet leaves is lit from its top, where the step's
 * words start, down to the sheet's gap: ending under the last whole card or
 * row that fits (`clean`) when that still lights at least half the room and
 * runs through no card at all -- one taller than the room included (batch 5:
 * a cut inside the Sheboygan place card left its borders running on below the
 * ring, chopped) -- else at the gap itself (`open`: the ring's foot is left
 * open, it goes on below).
 * `none`: it already clears the sheet, or sits wholly under it (nothing to
 * light; left as it is).
 */
export function sheetHole(
  hole: Box, sheetH: number, view: Size, edge: 'bottom' | 'top', blocks: Span[] = [],
): { hole: Box; cut: 'none' | 'clean' | 'open' } {
  if (edge === 'top') {
    const limit = EDGE + sheetH + NOTE_GAP
    const bottom = hole.y + hole.h
    if (hole.y >= limit || bottom <= limit) return { hole, cut: 'none' }
    return { hole: { ...hole, y: limit, h: bottom - limit }, cut: 'open' }
  }
  const limit = view.h - EDGE - sheetH - NOTE_GAP
  if (hole.y + hole.h <= limit || hole.y >= limit) return { hole, cut: 'none' }
  const room = limit - hole.y
  // A line may end under any block, but runs through none: not even one
  // taller than the room, whose borders would run on below the ring.
  let best = -Infinity
  for (const b of blocks) {
    const line = b.bottom
    if (line + 2 > limit || line < hole.y + room * CUT_MIN_SHARE || line <= best) continue
    if (blocks.some((c) => c.top < line - 1 && c.bottom > line + 1)) continue
    best = line
  }
  if (best > -Infinity) {
    const bottom = Math.min(limit, Math.ceil(best + HOLE_PAD))
    return { hole: { ...hole, h: bottom - hole.y }, cut: 'clean' }
  }
  return { hole: { ...hole, h: room }, cut: 'open' }
}
