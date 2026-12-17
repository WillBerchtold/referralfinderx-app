/**
 * The sample's answer to `GET /offices/home`: the API's rule (app/map_home.py
 * in the server), for the sample's own placed offices. Offices in touching
 * square cells form a group, the cells growing from 0.125 to 16 degrees; the
 * first group holding all but a tenth of them (from three offices on, all but
 * one at least) is the area, with every office within the area's own size of
 * it (at least half a degree) on each side, else all of them; a margin of a tenth of the box,
 * at least 0.02 degrees, on every side. Null with no office placed.
 */
type Box = [[number, number], [number, number]]
type LatLon = { lat: number; lon: number }

const CELLS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16]

function largestGroup(points: LatLon[], size: number): LatLon[] {
  const cells = new Map<string, LatLon[]>()
  const key = (x: number, y: number) => `${x},${y}`
  for (const p of points) {
    const k = key(Math.floor(p.lon / size), Math.floor(p.lat / size))
    cells.set(k, [...(cells.get(k) ?? []), p])
  }
  const seen = new Set<string>()
  let best: LatLon[] = []
  for (const start of cells.keys()) {
    if (seen.has(start)) continue
    seen.add(start)
    const todo = [start]
    const members: LatLon[] = []
    while (todo.length) {
      const k = todo.pop()!
      members.push(...cells.get(k)!)
      const [x, y] = k.split(',').map(Number)
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        const near = key(x + dx, y + dy)
        if (cells.has(near) && !seen.has(near)) { seen.add(near); todo.push(near) }
      }
    }
    if (members.length > best.length) best = members
  }
  return best
}

function withNear(group: LatLon[], points: LatLon[]): LatLon[] {
  const lats = group.map(p => p.lat), lons = group.map(p => p.lon)
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)]
  const dy = Math.max(n - s, 0.5), dx = Math.max(e - w, 0.5)
  return points.filter(p => p.lat >= s - dy && p.lat <= n + dy && p.lon >= w - dx && p.lon <= e + dx)
}

function box(points: LatLon[]): Box {
  const lats = points.map(p => p.lat), lons = points.map(p => p.lon)
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)]
  const dx = Math.max((e - w) * 0.1, 0.02), dy = Math.max((n - s) * 0.1, 0.02)
  return [[Math.max(w - dx, -180), Math.max(s - dy, -90)], [Math.min(e + dx, 180), Math.min(n + dy, 90)]]
}

export function fixtureHome(points: LatLon[]): Box | null {
  if (!points.length) return null
  const need = points.length - (points.length >= 3 ? Math.max(1, Math.floor(points.length / 10)) : 0)
  for (const size of CELLS) {
    const group = largestGroup(points, size)
    if (group.length >= need) return box(withNear(group, points))
  }
  return box(points)
}
