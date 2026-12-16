import { describe, expect, it } from 'vitest'
import { place, type Projected } from './placement'
import { letterAt, type Candidate } from './directory'

/** `n` offices, each at its own street, spread over a small square around (cx, cy). */
function crowd(n: number, cx: number, cy: number, spread: number): Projected[] {
  return Array.from({ length: n }, (_, i) => {
    const row = { office: { id: i + 1, provider_name: `Office ${i + 1}`, location: 'Milwaukee', street: `${100 + i} Main Street` }, letter: letterAt(i), distance: i } as unknown as Candidate
    const a = i * 2.399
    return { x: cx + Math.cos(a) * spread * Math.sqrt(i / n), y: cy + Math.sin(a) * spread * Math.sqrt(i / n), row }
  })
}

const overlaps = (a: { u: number; v: number; w: number }, b: { u: number; v: number; w: number }) =>
  Math.abs(a.u - b.u) * 2 < a.w + b.w && Math.abs(a.v - b.v) < 30

describe('place', () => {
  it('in a crowd with no room left, draws the rest as dots on their points: every office drawn, no badge on another', () => {
    const visible = crowd(34, 187, 140, 45)
    // A wall of obstacles leaves room for only a few badges.
    const obstacles = [{ x: 187, y: 40, width: 375, height: 80 }, { x: 187, y: 240, width: 375, height: 80 }]
    const { pins } = place({ width: 375, height: 280, left: 0, zoom: 14, radii: [], ppm: 30, visible, obstacles, names: true, measure: (t) => t.length * 7 })
    expect(pins.flatMap(p => p.rows.map(r => r.office.id)).sort((a, b) => a - b)).toEqual(visible.map(v => v.row.office.id))
    const dots = pins.filter(p => p.bare)
    expect(dots.length).toBeGreaterThan(0)
    for (const d of dots) expect([d.u, d.v, d.tag]).toEqual([d.x, d.y, ''])
    const boxes = pins.filter(p => !p.bare).map(p => ({ u: p.u, v: p.v, w: p.cluster ? (p.rows.length + ' offices').length * 7 + 26 : 34 }))
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false)
  })
})
