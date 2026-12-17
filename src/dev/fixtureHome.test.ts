import { describe, expect, it } from 'vitest'
import { fixtureHome } from './fixtureHome'

/** The sample's opening area follows the API's rule (app/map_home.py): the box around most of the offices, far-off
 *  strays left out, a small margin; null with none. */
const around = (lat: number, lon: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({ lat: lat + ((i % 7) - 3) * 0.02, lon: lon + ((i % 5) - 2) * 0.03 }))
const inside = (b: [[number, number], [number, number]], p: { lat: number; lon: number }) =>
  b[0][0] <= p.lon && p.lon <= b[1][0] && b[0][1] <= p.lat && p.lat <= b[1][1]

describe('the sample’s opening area', () => {
  it('opens on Milwaukee, leaving a far-off office out', () => {
    const mke = around(43.04, -87.95, 30)
    const box = fixtureHome([...mke, { lat: 25.77, lon: -80.19 }])!
    expect(mke.every(p => inside(box, p))).toBe(true)
    expect(inside(box, { lat: 25.77, lon: -80.19 })).toBe(false)
    expect(box[1][0] - box[0][0]).toBeLessThan(0.5)
  })

  it('holds offices in many states when no place holds most of them', () => {
    const cities = [[39.96, -83.0], [39.74, -104.99], [38.58, -121.49], [30.27, -97.74], [43.04, -87.95]]
    const all = cities.flatMap(([lat, lon]) => around(lat, lon, 10))
    const box = fixtureHome(all)!
    expect(all.every(p => inside(box, p))).toBe(true)
  })

  it('is null with no office placed', () => {
    expect(fixtureHome([])).toBeNull()
  })

  it('keeps a few offices in the next town in view', () => {
    const mke = around(43.04, -87.95, 30)
    const madison = around(43.07, -89.4, 3)
    const box = fixtureHome([...mke, ...madison, { lat: 25.77, lon: -80.19 }])!
    expect([...mke, ...madison].every(p => inside(box, p))).toBe(true)
    expect(inside(box, { lat: 25.77, lon: -80.19 })).toBe(false)
  })
})
