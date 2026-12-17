import { building, type Candidate, type Position } from './directory'

export interface XY { x: number; y: number }
export interface Box extends XY { width: number; height: number }

/** Marker diameters in pixels: a lettered badge, a plain dot, the open office. */
export const BADGE = 24
export const DOT = 10
export const SELECTED = 30
/** Past this many offices in view, crowded places are counted, not dotted. */
export const DENSE = 200
/** Offices closer than this (pixels) at street zoom share one marker. */
export const SAME_POINT = 6
/** From this zoom on, offices closer than SAME_POINT share one marker. */
export const STREET_ZOOM = 14
/** How far two badges may overlap, in pixels, before the later one becomes a dot: the nearer stays on top. */
export const OVERLAP = 7
const CELL = 56

/** The zoom step decisions are made at: they change per half zoom level, never per frame. */
export function zoomStep(zoom: number) {
  return Math.floor(zoom * 2) / 2
}

/** A point in Web Mercator pixels at `zoom` (512-pixel tiles, as the map draws them). */
export function worldOf(p: Position, zoom: number): XY {
  const scale = 512 * 2 ** zoom
  const sin = Math.sin(Math.max(-85, Math.min(85, p.lat)) * Math.PI / 180)
  return { x: (p.lon + 180) / 360 * scale, y: (.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale }
}

export function sameBuilding(a: Candidate, b: Candidate) {
  const street = building(a)
  return Boolean(street && street === building(b) && a.office.location === b.office.location)
}

/** Whether a row has one of the 26 letters. Past Z an office has none. */
export function lettered(row: Candidate) {
  return /^[A-Z]$/.test(row.letter)
}

/**
 * An office's name tag: its letter and its name in one tag, held off its
 * point by a short leader. Where the tag finds no free room the marker
 * shrinks to its letter on the point, and where the letter has none, to a dot.
 */
export interface Label {
  /** The tag's center, from the marker's point, in pixels. */
  dx: number
  dy: number
  /** The tag's words: the office's short name, a shared building's street. */
  text: string
  width: number
  height: number
  /** The open office: drawn on a solid plate. */
  plate: boolean
}

export interface Marker {
  key: number
  /** The offices drawn by this marker, in list order. More than one: they share a point. */
  rows: Candidate[]
  point: Position
  kind: 'badge' | 'dot' | 'count'
  letter: string
  size: number
  active: boolean
  label?: Label
}

export interface Layout {
  markers: Marker[]
  /** The searched town's name, from its point, or nothing when it has no free spot. */
  city?: { dx: number; dy: number; width: number; height: number }
}

interface LayoutInput {
  /** Offices with a point, in list order. */
  rows: Candidate[]
  zoom: number
  selected?: number
  names: boolean
  /** Many more offices in view than dots can show: crowded places are counted. */
  dense: boolean
  origin?: Position | null
  city?: Position & { name: string }
  measure: (value: string, font?: string) => number
}

export const NAME_FONT = '600 13px "Familjen Grotesk", sans-serif'
/** A tag's height, and its width beyond the words: the letter's disc and the padding. */
/** Below this zoom a tag names the office's town (a region's view), from it on the office. */
export const REGION_ZOOM = 10.5
export const TAG_HEIGHT = 34
export const TAG_EXTRA = 28 + 3 + 7 + 10
/** A shared building's tag carries a building and a count in place of a letter. */
export const STACK_EXTRA = 16

const GENERIC = /\s+(?:&|and|associates|clinic|institute|practice|center|centre|group|partners|health|care|medical|specialists|services|office|offices|llc|pc)$/i

/**
 * The name a tag shows: the office's name without the words every office
 * has ("Associates", "Clinic", "Care Center"), at most 22 characters, never
 * cut inside a word.
 */
export function shortName(name: string) {
  let short = name.trim()
  for (;;) {
    const next = short.replace(GENERIC, '')
    if (next === short || !next.includes(' ') && next.length < 6) break
    short = next
  }
  while (short.length > 22 && short.includes(' ')) short = short.slice(0, short.lastIndexOf(' ')).replace(/\s*(?:&|and|of|the)$/i, '')
  return short
}
export const CITY_FONT = '500 17px "Familjen Grotesk", sans-serif'

const hits = (a: Box, b: Box) => Math.abs(a.x - b.x) * 2 < a.width + b.width && Math.abs(a.y - b.y) * 2 < a.height + b.height

/**
 * Which office gets which marker, where names go, and where the town's name
 * goes. Every marker sits on its own office's point: nothing is moved off it.
 *
 * Decided in map pixels at the zoom step (`zoomStep`), so panning never
 * changes the answer; the map only scales between steps, and only up, so
 * what is apart at the step stays apart until the next one.
 *
 *  - Offices at one address, or within SAME_POINT at street zoom, share one
 *    marker that lists them.
 *  - The 26 lettered offices get badges. Badges may overlap a little, the
 *    one first by priority on top (open, then list order);
 *    only where its letter would be covered does the other become a dot. Offices past Z are dots.
 *    Pointing at an office is not an input: a marker that moved or changed under
 *    the mouse would lose it, and flash.
 *  - With DENSE offices in view, the dots are counted per cell instead.
 *  - A lettered office's tag (letter and short name, Label) goes above,
 *    below or beside its point where it covers no marker, origin or other
 *    tag; with no room the letter alone stays on the point.
 */
export function layout({ rows, zoom, selected, names, dense, origin, city, measure }: LayoutInput): Layout {
  const step = zoomStep(zoom)
  const at = (p: Position) => worldOf(p, step)
  // Town names on tags only where the offices span more than one town.
  const region = step < REGION_ZOOM && new Set(rows.map(r => r.office.location)).size > 1
  const rank = (row: Candidate) => row.office.id === selected ? 0 : 1

  // Offices at one point.
  const groups: { rows: Candidate[]; xy: XY }[] = []
  const byBuilding = new Map<string, number>()
  for (const row of rows) {
    if (!row.point) continue
    const xy = at(row.point)
    const key = building(row) && building(row) + '|' + row.office.location
    let index = key ? byBuilding.get(key) : undefined
    if (index === undefined && step >= STREET_ZOOM) {
      const near = groups.findIndex(g => Math.hypot(g.xy.x - xy.x, g.xy.y - xy.y) < SAME_POINT)
      if (near >= 0) index = near
    }
    if (index === undefined) {
      index = groups.push({ rows: [row], xy }) - 1
    } else groups[index].rows.push(row)
    if (key && !byBuilding.has(key)) byBuilding.set(key, index)
  }

  const order = groups.map((g, i) => ({ ...g, i, rank: Math.min(...g.rows.map(rank)) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
  const placed: (Box & { r: number })[] = []
  const markers: Marker[] = []
  const counted: typeof order = []
  for (const g of order) {
    const first = g.rows.find(r => r.office.id === selected) ?? g.rows[0]
    const active = g.rows.some(r => r.office.id === selected)
    const letter = g.rows.find(lettered)?.letter ?? ''
    const size = active ? SELECTED : BADGE
    const free = !placed.some(p => Math.hypot(p.x - g.xy.x, p.y - g.xy.y) < (p.r + size) / 2 - OVERLAP)
    const base = { key: first.office.id, rows: g.rows, point: first.point!, letter, active }
    // Crowded: all but the open office go to the cells below.
    if (dense && !active) counted.push(g)
    else if ((active || letter) && (free || active)) {
      placed.push({ ...g.xy, width: size, height: size, r: size })
      markers.push({ ...base, kind: 'badge', size })
    } else markers.push({ ...base, kind: 'dot', letter: '', size: DOT })
  }

  // Crowded places: one count per cell, at the middle of its offices. An
  // office alone in its cell keeps its badge, or its dot.
  const cells = new Map<string, typeof order>()
  for (const g of counted) {
    const key = Math.floor(g.xy.x / CELL) + ':' + Math.floor(g.xy.y / CELL)
    cells.set(key, [...cells.get(key) ?? [], g])
  }
  const counts: Candidate[][] = []
  for (const members of cells.values()) {
    const all = members.flatMap(m => m.rows)
    if (members.length === 1) {
      const g = members[0], letter = g.rows.find(lettered)?.letter ?? ''
      const free = !placed.some(p => Math.hypot(p.x - g.xy.x, p.y - g.xy.y) < (p.r + BADGE) / 2 - OVERLAP)
      if (letter && free) placed.push({ ...g.xy, width: BADGE, height: BADGE, r: BADGE })
      markers.push({ key: all[0].office.id, rows: all, point: all[0].point!, kind: letter && free ? 'badge' : 'dot',
        letter: free ? letter : '', size: letter && free ? BADGE : DOT, active: false })
      continue
    }
    counts.push(all)
  }
  // Counts that would overlap become one.
  const countAt = (all: Candidate[]) => {
    const lat = all.reduce((s, r) => s + r.point!.lat, 0) / all.length
    const lon = all.reduce((s, r) => s + r.point!.lon, 0) / all.length
    return { point: { lat, lon }, xy: at({ lat, lon }), size: Math.round(Math.min(46, 26 + 4 * Math.log2(all.length))) }
  }
  for (let merged = true; merged;) {
    merged = false
    for (let i = 0; i < counts.length && !merged; i++) for (let j = i + 1; j < counts.length && !merged; j++) {
      const a = countAt(counts[i]), b = countAt(counts[j])
      if (Math.hypot(a.xy.x - b.xy.x, a.xy.y - b.xy.y) < (a.size + b.size) / 2 + 4) {
        counts[i] = [...counts[i], ...counts[j]]
        counts.splice(j, 1)
        merged = true
      }
    }
  }
  for (const all of counts) {
    const { point, size } = countAt(all)
    markers.push({ key: all[0].office.id, rows: all, point, kind: 'count', letter: '', size, active: false })
  }

  // What names may not cover, in map pixels: every marker and the starting point.
  const taken: Box[] = markers.map(m => ({ ...at(m.point), width: m.size + 4, height: m.size + 4 }))
  if (origin) taken.push({ ...at(origin), width: 22, height: 22 })

  let cityBox: Layout['city']
  if (city) {
    const width = Math.ceil(measure(city.name, CITY_FONT)) + 8, height = 24
    const c = at(city)
    for (const [dx, dy] of [[0, 0], [0, 30], [0, -30], [0, 56], [0, -56], [-width / 2 - 30, 0], [width / 2 + 30, 0]]) {
      const box = { x: c.x + dx, y: c.y + dy, width, height }
      if (taken.some(t => hits(t, box))) continue
      taken.push(box)
      cityBox = { dx, dy, width, height }
      break
    }
  }

  // Tags in priority order (open, then list order), each where it is free.
  for (const m of markers) {
    if (m.kind !== 'badge') continue
    const plate = m.active
    if (!plate && !names) continue
    const stack = m.rows.length > 1
    const row = m.rows.find(r => r.office.id === selected) ?? m.rows[0]
    // Zoomed out to a region, a tag names the office's town; nearer, or open, the office.
    const text = stack ? building(m.rows[0]) : region && !m.active ? row.office.location.replace(/,\s*[A-Z]{2}$/, '') : shortName(row.office.provider_name) +
      (m.active && Number.isFinite(row.distance) ? ' · ' + row.distance.toFixed(1) + ' mi' : '')
    const width = Math.ceil(measure(text, NAME_FONT)) + TAG_EXTRA + (stack ? STACK_EXTRA : 0), height = TAG_HEIGHT
    const p = at(m.point), up = height / 2 + 17
    const spots = [[0, -up], [0, up], [width / 2 + 16, 0], [-width / 2 - 16, 0], [width / 2 - 17, -up], [17 - width / 2, -up], [width / 2 - 17, up], [17 - width / 2, up]]
    const boxAt = ([dx, dy]: number[]) => ({ x: p.x + dx, y: p.y + dy, width: width + 6, height: height + 6 })
    // The open office's tag always shows: where it is free, else above its point.
    const spot = spots.find(d => !taken.some(t => hits(t, boxAt(d)))) ?? (plate ? spots[0] : undefined)
    if (!spot) continue
    taken.push(boxAt(spot))
    m.label = { dx: spot[0], dy: spot[1], text, width, height, plate }
  }
  return { markers, city: cityBox }
}

/** Where a name goes in the map's pixels; a plate beside the map's edge turns to its marker's other side. */
export function namePlace(label: Label, at: XY, width: number): XY {
  const x = at.x + label.dx, half = label.width / 2
  const off = label.plate && label.dy === 0 && (x + half > width - 8 || x - half < 8)
  return { x: off ? at.x - label.dx : x, y: at.y + label.dy }
}

/**
 * Where a shared building's list opens: above or below its marker, on the
 * side with more room, kept off the map's foot (the scale and the credit)
 * and no taller than 60 percent of the map; past that it scrolls.
 */
export function popPlace(at: XY, width: number, height: number, foot = 30, inset = 0) {
  const gap = 22, half = Math.min(160, (width - 20) / 2)
  const above = at.y - gap - 8, below = height - foot - at.y - gap
  const down = below >= above
  const right = width - half - (width > 600 ? 70 : 10)
  // `inset`: the width the results panel covers on the map's left. The card
  // keeps clear of it where the map has room beside it.
  const leftmost = inset && inset + half + 10 <= right ? inset + half + 10 : half + 10
  return {
    left: Math.round(Math.max(leftmost, Math.min(at.x, right))),
    top: Math.round(down ? at.y + gap : at.y - gap),
    below: down,
    maxHeight: Math.floor(Math.max(0, Math.min(height * .6, down ? below : above))),
  }
}

/**
 * Where the hover card goes: above or below its marker as popPlace says,
 * on the other side if only that one holds the card, and beside the marker
 * when neither does (a short map, as in a small frame), so the card always
 * stays inside the map. `need` is the card's height, `wide` its width.
 */
export function peekPlace(at: XY, width: number, height: number, foot = 30, inset = 0, need = 112, wide = 300) {
  const place = popPlace(at, width, height, foot, inset)
  const gap = 22
  const above = at.y - gap - 8, below = height - foot - at.y - gap
  if ((place.below ? below : above) >= need) return { left: place.left, top: place.top, side: place.below ? 'below' : 'above' } as const
  if ((place.below ? above : below) >= need) return { left: place.left, top: Math.round(place.below ? at.y - gap : at.y + gap), side: place.below ? 'above' : 'below' } as const
  const top = Math.round(Math.max(8, Math.min(at.y - need / 2, height - foot - need)))
  const toRight = at.x + gap + wide <= width - 10 || at.x - gap - wide < Math.max(10, inset + 10)
  return { left: Math.round(toRight ? at.x + gap : at.x - gap), top, side: toRight ? 'right' : 'left' } as const
}

/** Whether a box in the map's pixels is wholly inside the map and clear of every obstacle. */
export function clear(box: Box, width: number, height: number, obstacles: Box[]) {
  return box.x - box.width / 2 >= 0 && box.x + box.width / 2 <= width && box.y - box.height / 2 >= 0 &&
    box.y + box.height / 2 <= height && !obstacles.some(o => hits(o, box))
}

/**
 * The lines laid over the map, as boxes in the map's own pixels: the
 * no-streets line and a notice over the map. No name is drawn under them.
 */
export function linesOver(container: HTMLElement): Box[] {
  const { left, top } = container.getBoundingClientRect()
  const over = [container.parentElement?.querySelector('.mapx-outside'),
    container.ownerDocument.querySelector('[data-notice-holder] [role="status"], [data-notice-holder] [role="alert"]')]
  return over.flatMap(el => {
    const b = el?.getBoundingClientRect()
    return b?.width ? [{ x: b.left - left + b.width / 2, y: b.top - top + b.height / 2, width: b.width + 10, height: b.height + 10 }] : []
  })
}
