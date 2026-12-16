import { building, type Candidate } from './directory'

export interface XY { x: number; y: number }
export interface Box extends XY { width: number; height: number }
export interface Projected extends XY { row: Candidate }
export interface Group extends XY { rows: Candidate[] }

export function sameBuilding(a: Candidate, b: Candidate) {
  const street = building(a)
  return Boolean(street && street === building(b) && a.office.location === b.office.location)
}

export function groupPins(visible: Projected[], threshold: number, selected?: number) {
  const groups: Group[] = []
  for (const { x, y, row } of visible) {
    const group = groups.find(g => sameBuilding(g.rows[0], row) ||
      (g.rows[0].office.id !== selected && row.office.id !== selected && Math.hypot(g.x - x, g.y - y) < threshold))
    if (group) {
      group.rows.push(row)
      group.x += (x - group.x) / group.rows.length
      group.y += (y - group.y) / group.rows.length
    } else groups.push({ x, y, rows: [row] })
  }
  return groups
}

interface Placement {
  width: number
  height: number
  left: number
  zoom: number
  origin?: XY
  visible: Projected[]
  obstacles: Box[]
  city?: XY & { name: string }
  radii: number[]
  ppm: number
  selected?: number
  names: boolean
  measure: (value: string) => number
}

// All boxes use canvas pixels, with their centers as anchors.
export function place({ width, height, left, zoom, origin, visible, obstacles, city, radii, ppm, selected, names, measure }: Placement) {
  const small = width - left < 480
  const region = zoom < 9.2
  return attempt(region ? 54 : small ? 38 : 23)

  function attempt(threshold: number) {
    const taken = [...obstacles]
    const free = (x: number, y: number, w: number, h: number) =>
      x - w / 2 > left && x + w / 2 < width && y - h / 2 > 0 && y + h / 2 < height &&
      !taken.some(b => Math.abs(b.x - x) * 2 < b.width + w && Math.abs(b.y - y) * 2 < b.height + h)
    if (origin) taken.push({ ...origin, width: 42, height: 42 })
    const groups = groupPins(visible, threshold, selected)
    let town: XY | undefined
    if (city && !region && zoom < 14.4 && !(small && selected)) {
      const w = measure(city.name) * (small ? 1.65 : 2.25) + 14
      const h = small ? 30 : 36
      for (const [dx, dy] of [[0, 0], [0, 40], [0, -43], [0, 74], [0, -84], [-85, 18], [86, 20], [-105, 45]]) {
        const x = city.x + dx, y = city.y + dy
        if (!free(x, y, w, h)) continue
        town = { x, y }
        taken.push({ ...town, width: w, height: h })
        break
      }
    }
    const labels = radii.flatMap(radius => {
      if (!origin) return []
      for (const angle of [-.18, -.38, -.65, .54, 2.63, 3.64, 1.55, -1.4, ...Array.from({ length: 32 }, (_, i) => i * Math.PI / 16)]) {
        const x = origin.x + radius * ppm * Math.cos(angle)
        const y = origin.y + radius * ppm * Math.sin(angle)
        if (!free(x, y, 46, 30)) continue
        if (groups.some(g => Math.abs(x - g.x) < 20 && Math.abs(y - g.y) < 15)) continue
        taken.push({ x, y, width: 50, height: 32 })
        return [{ x, y, radius }]
      }
      return []
    })

    const pins = groups.flatMap(group => {
      const { x, y, rows } = group
      const first = rows[0]
      const active = selected === first.office.id
      const stack = !active && rows.length > 1 && rows.every(row => sameBuilding(first, row))
      const cluster = !active && rows.length > 1 && !stack
      const badge = stack ? 60 : cluster ? Math.ceil(measure(rows.length + ' offices')) + 26 : first.letter.length > 2 ? 46 : 34
      // A label is a whole name or a whole shared street. If neither fits,
      // the identifier alone links the point to its row.
      const name = stack ? building(first) : cluster || region && !active ? '' : first.office.provider_name
      const options: [number, number, number, string][] = []
      if ((names || active) && name && (!small || active || (!selected && (groups.length <= 6 || /^[A-C]$/.test(first.letter))))) {
        const w = Math.ceil(measure(name)) + badge + 19
        if (active && small) options.push([x + w / 2 - 17, y, w, name])
        for (const [dx, dy] of [[0, -34], [0, 34], [w / 2 + 10, 0], [-w / 2 - 10, 0], [w / 2 - 17, -32], [17 - w / 2, -32]]) {
          options.push([x + dx, y + dy, w, name])
        }
      }
      for (const [dx, dy] of [[0, 0], [0, -33], [0, 33], [35, 0], [-35, 0]]) options.push([x + dx, y + dy, badge, ''])
      let choice = options.find(([u, v, w]) => free(u, v, w + 7, 42) &&
        !groups.some(g => g !== group && Math.abs(g.x - u) < w / 2 + 11 && Math.abs(g.y - v) < 27))
      for (let r = 40; r < 190 && !choice; r += 15) {
        for (let i = 0; i < 16; i++) {
          const u = x + r * Math.cos(i * Math.PI / 8), v = y + r * Math.sin(i * Math.PI / 8)
          if (free(u, v, badge + 6, 42)) { choice = [u, v, badge, '']; break }
        }
      }
      // No free slot anywhere near: the office is drawn as a small dot on its
      // own point, so it is never dropped from the map unseen and no badge is
      // drawn over another. Its letter stays in the list.
      if (!choice) {
        taken.push({ x, y, width: 14, height: 14 })
        return [{ ...group, u: x, v: y, stack, cluster, active, tag: '', bare: true }]
      }
      const [u, v, w, tag] = choice
      taken.push({ x: u, y: v, width: w + 5, height: 41 }, { x, y, width: 14, height: 14 })
      return [{ ...group, u, v, stack, cluster, active, tag, bare: false }]
    })

    return { pins, labels, town }
  }
}

/**
 * The lines laid over the map, as boxes in the map's own pixels: the
 * unplaced count, the no-streets line, and a notice floating over the map's
 * corner. No badge or label is placed under them.
 */
export function linesOver(container: HTMLElement): Box[] {
  const { left, top } = container.getBoundingClientRect()
  const over = [container.parentElement?.querySelector('.mapx-unplaced'), container.parentElement?.querySelector('.mapx-outside'),
    container.ownerDocument.querySelector('[data-notice-holder] [role="status"], [data-notice-holder] [role="alert"]')]
  return over.flatMap(el => {
    const b = el?.getBoundingClientRect()
    return b?.width ? [{ x: b.left - left + b.width / 2, y: b.top - top + b.height / 2, width: b.width + 10, height: b.height + 10 }] : []
  })
}
