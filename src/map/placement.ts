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
const LINE = 15
const WRAP = 180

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

export interface Label {
  /** The label's center, from the marker's point, in pixels. */
  dx: number
  dy: number
  lines: string[]
  width: number
  height: number
  /** The open or hovered office: drawn on a solid plate. */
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
  hot: boolean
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
  hot?: number | null
  names: boolean
  /** Many more offices in view than dots can show: crowded places are counted. */
  dense: boolean
  origin?: Position | null
  city?: Position & { name: string }
  measure: (value: string, font?: string) => number
}

export const NAME_FONT = '600 12.5px "Familjen Grotesk", sans-serif'
export const CITY_FONT = '500 17px "Familjen Grotesk", sans-serif'

/** A whole name on one line, or on two split at the space that keeps them most even. */
export function wrap(name: string, measure: (value: string, font?: string) => number) {
  const whole = measure(name, NAME_FONT)
  if (whole <= WRAP) return { lines: [name], width: Math.ceil(whole) }
  let best = { lines: [name], width: Math.ceil(whole) }
  for (let i = name.indexOf(' '); i > 0; i = name.indexOf(' ', i + 1)) {
    const lines = [name.slice(0, i), name.slice(i + 1)]
    const width = Math.ceil(Math.max(...lines.map(l => measure(l, NAME_FONT))))
    if (width < best.width) best = { lines, width }
  }
  return best
}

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
 *    one first by priority on top (open, then hovered, then list order);
 *    only where its letter would be covered does the other become a dot. Offices past Z are dots. A hovered dot is raised.
 *  - With DENSE offices in view, the dots are counted per cell instead.
 *  - Names sit beside badges where they cover no marker or other name:
 *    a few at town zoom, nearly all at street zoom.
 */
export function layout({ rows, zoom, selected, hot, names, dense, origin, city, measure }: LayoutInput): Layout {
  const step = zoomStep(zoom)
  const at = (p: Position) => worldOf(p, step)
  const rank = (row: Candidate) => row.office.id === selected ? 0 : row.office.id === hot ? 1 : 2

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
    const first = g.rows.find(r => r.office.id === selected) ?? g.rows.find(r => r.office.id === hot) ?? g.rows[0]
    const active = g.rows.some(r => r.office.id === selected)
    const raised = g.rows.some(r => r.office.id === hot)
    const letter = g.rows.find(lettered)?.letter ?? ''
    const size = active ? SELECTED : BADGE
    const free = !placed.some(p => Math.hypot(p.x - g.xy.x, p.y - g.xy.y) < (p.r + size) / 2 - OVERLAP)
    const base = { key: first.office.id, rows: g.rows, point: first.point!, letter, active, hot: raised }
    // Crowded: all but the open and hovered office go to the cells below.
    if (dense && !active && !raised) counted.push(g)
    else if ((active || raised || letter) && (free || active)) {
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
        letter: free ? letter : '', size: letter && free ? BADGE : DOT, active: false, hot: false })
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
    markers.push({ key: all[0].office.id, rows: all, point, kind: 'count', letter: '', size, active: false, hot: false })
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

  // A few names at town zoom, nearly all at street zoom.
  let budget = step < 11 ? 4 : step < 12.5 ? 6 : step < STREET_ZOOM ? 10 : Infinity
  for (const m of markers) {
    if (m.kind !== 'badge') continue
    const plate = m.active || m.hot
    if (!plate && (!names || budget <= 0)) continue
    const row = m.rows.length > 1 && !plate ? undefined : m.rows.find(r => r.office.id === (m.active ? selected : hot)) ?? m.rows[0]
    const name = row ? row.office.provider_name : m.rows.length + ' offices at ' + building(m.rows[0])
    const { lines, width: w } = wrap(name, measure)
    const width = w + (plate ? 16 : 4), height = lines.length * LINE + (plate ? 8 : 2)
    // A shared building's count rides on its badge's upper right: clear it.
    const p = at(m.point), r = m.size / 2 + 4, pip = m.rows.length > 1 ? 6 : 0
    for (const [dx, dy] of [[r + pip + width / 2, 0], [-r - width / 2, 0], [0, -r - height / 2], [0, r + height / 2]]) {
      const box = { x: p.x + dx, y: p.y + dy, width, height }
      if (!plate && taken.some(t => hits(t, box))) continue
      taken.push(box)
      m.label = { dx, dy, lines, width, height, plate }
      if (!plate) budget--
      break
    }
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
export function popPlace(at: XY, width: number, height: number, foot = 30) {
  const gap = 22, half = Math.min(160, (width - 20) / 2)
  const above = at.y - gap - 8, below = height - foot - at.y - gap
  const down = below >= above
  return {
    left: Math.round(Math.max(half + 10, Math.min(at.x, width - half - (width > 600 ? 70 : 10)))),
    top: Math.round(down ? at.y + gap : at.y - gap),
    below: down,
    maxHeight: Math.floor(Math.max(0, Math.min(height * .6, down ? below : above))),
  }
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
