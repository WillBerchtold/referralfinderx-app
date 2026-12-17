import { describe, expect, it } from 'vitest'
import { BADGE, DENSE, OVERLAP, SAME_POINT, STREET_ZOOM, layout, namePlace, peekPlace, popPlace, shortName, worldOf, zoomStep } from './placement'
import { candidates, letterAt, type Candidate } from './directory'

const measure = (text: string) => text.length * 7

/** An office at a point, with a letter by its place in the list (A to Z, then none). */
function office(i: number, lat: number, lon: number, street = `${100 + i} Main Street`): Candidate {
  return {
    office: { id: i + 1, provider_name: `Office ${i + 1}`, location: 'Milwaukee', address_line: `${street}, Milwaukee, WI` },
    point: { id: i + 1, lat, lon, address: `${street}, Milwaukee, WI` },
    letter: letterAt(i), distance: i,
  } as unknown as Candidate
}

/** `n` offices on a spiral around a point, `spread` degrees across. */
function crowd(n: number, spread: number, lat = 43.04, lon = -87.91) {
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.399, r = spread * Math.sqrt(i / n) / 2
    return office(i, lat + r * Math.sin(a), lon + r * Math.cos(a))
  })
}

describe('layout', () => {
  it('puts every marker on its own office’s point: nothing is moved off it (rule 1)', () => {
    const rows = crowd(34, .08)
    for (const zoom of [10, 12, 14, 16]) {
      const { markers } = layout({ rows, zoom, names: true, dense: false, measure })
      for (const m of markers.filter(m => m.kind !== 'count')) {
        expect(m.rows.some(r => r.point!.lat === m.point.lat && r.point!.lon === m.point.lon)).toBe(true)
      }
      // Every office is drawn, once.
      expect(markers.flatMap(m => m.rows.map(r => r.office.id)).sort((a, b) => a - b)).toEqual(rows.map(r => r.office.id))
    }
  })

  it('letters the first 26 only: past Z the list and the map show a plain dot, never a numeral (rule 3)', () => {
    expect([0, 25, 26, 27, 999].map(letterAt)).toEqual(['A', 'Z', '', '', ''])
    const rows = Array.from({ length: 30 }, (_, i) => office(i, 43 + i * .05, -87.9))
    const { markers } = layout({ rows, zoom: 12, names: false, dense: false, measure })
    const kind = (id: number) => markers.find(m => m.key === id)!
    expect(kind(26).kind).toBe('badge')
    expect(kind(26).letter).toBe('Z')
    for (const id of [27, 28, 29, 30]) expect([kind(id).kind, kind(id).letter]).toEqual(['dot', ''])
    expect(markers.some(m => /\d/.test(m.letter))).toBe(false)
  })

  it('gives an office with no point no letter, so the letters on the map run on without a gap', () => {
    const offices = [1, 2, 3].map(id => ({ id, provider_name: `Office ${id}`, location: 'Milwaukee' })) as Candidate['office'][]
    const points = [{ id: 1, lat: 43, lon: -87.9 }, { id: 3, lat: 43.01, lon: -87.9 }]
    const { rows } = candidates(offices, points, { lat: 43, lon: -87.9 }, new Map())
    expect(rows.map(r => r.letter)).toEqual(['A', '', 'B'])
  })

  it('when two badges would touch, keeps the badge for the one first by priority and makes the other a dot (rule 4)', () => {
    // Two offices 10 pixels apart at zoom 12.
    const a = worldOf({ lat: 43.04, lon: -87.91 }, 12)
    const lonStep = 10 / (512 * 2 ** 12) * 360
    const rows = [office(0, 43.04, -87.91), office(1, 43.04, -87.91 + lonStep)]
    expect(worldOf(rows[1].point!, 12).x - a.x).toBeCloseTo(10, 0)
    const kinds = (extra: object) => layout({ rows, zoom: 12, names: false, dense: false, measure, ...extra })
      .markers.map(m => [m.key, m.kind]).sort()
    // List order: A keeps its badge.
    expect(kinds({})).toEqual([[1, 'badge'], [2, 'dot']])
    // The open office beats list order. Pointing at one changes nothing (Overlay.test.tsx).
    expect(kinds({ selected: 2 })).toEqual([[1, 'dot'], [2, 'badge']])
  })

  it('lets badges overlap a little before one becomes a dot, the nearer one on top (rule 4)', () => {
    const lonPx = (px: number) => px / (512 * 2 ** 12) * 360
    const pair = (px: number) => layout({ rows: [office(0, 43.04, -87.91), office(1, 43.04, -87.91 + lonPx(px))], zoom: 12, names: false, dense: false, measure })
      .markers.map(m => m.kind)
    // Centers 18 px apart: both letters read, the first drawn over the second.
    expect(BADGE - OVERLAP).toBe(17)
    expect(pair(18)).toEqual(['badge', 'badge'])
    expect(pair(16)).toEqual(['badge', 'dot'])
  })

  it('decides per zoom step, so panning and zooming within a step never change a marker (rule 4)', () => {
    const rows = crowd(34, .08)
    const at = (zoom: number) => layout({ rows, zoom, names: true, dense: false, measure }).markers
      .map(m => [m.key, m.kind, m.label?.dx, m.label?.dy])
    expect(zoomStep(12.2)).toBe(12)
    expect(zoomStep(12.7)).toBe(12.5)
    expect(at(12.01)).toEqual(at(12.49))
    // Badges that do not touch at the step stay apart up to the next one: the map only grows.
    const { markers } = layout({ rows, zoom: 12.49, names: false, dense: false, measure })
    const badges = markers.filter(m => m.kind === 'badge').map(m => worldOf(m.point, 12.49))
    for (let i = 0; i < badges.length; i++) for (let j = i + 1; j < badges.length; j++) {
      expect(Math.hypot(badges[i].x - badges[j].x, badges[i].y - badges[j].y)).toBeGreaterThanOrEqual(BADGE)
    }
  })

  it('draws offices at one address as one badge that lists them, at every zoom (rule 5)', () => {
    const rows = [office(0, 43.04, -87.91, '770 North Market Street'), office(1, 43.04, -87.91, '770 North Market Street'),
      office(2, 43.05, -87.91)]
    rows[1].point!.address = '770 North Market Street, Suite 100, Milwaukee, WI'
    for (const zoom of [11, 16]) {
      const { markers } = layout({ rows, zoom, names: true, dense: false, measure })
      expect(markers).toHaveLength(2)
      const shared = markers.find(m => m.rows.length === 2)!
      expect([shared.kind, shared.letter, shared.rows.map(r => r.office.id)]).toEqual(['badge', 'A', [1, 2]])
    }
  })

  it('at street zoom, offices within a few pixels share one marker; at town zoom their dots may overlap (rule 5)', () => {
    const lonStep = (SAME_POINT - 2) / (512 * 2 ** STREET_ZOOM) * 360
    const rows = [office(0, 43.04, -87.91), office(1, 43.04, -87.91 + lonStep)]
    expect(layout({ rows, zoom: STREET_ZOOM, names: false, dense: false, measure }).markers).toHaveLength(1)
    expect(layout({ rows, zoom: 12, names: false, dense: false, measure }).markers).toHaveLength(2)
  })

  it('counts crowded places only when the map holds more offices than dots can show', () => {
    const rows = crowd(DENSE + 50, 6)
    const dense = layout({ rows, zoom: 5, names: false, dense: true, measure }).markers
    const counts = dense.filter(m => m.kind === 'count')
    expect(counts.length).toBeGreaterThan(0)
    expect(dense.reduce((n, m) => n + m.rows.length, 0)).toBe(rows.length)
    // No two counts overlap.
    const xy = counts.map(c => ({ ...worldOf(c.point, 5), r: c.size / 2 }))
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) {
      expect(Math.hypot(xy[i].x - xy[j].x, xy[i].y - xy[j].y)).toBeGreaterThanOrEqual(xy[i].r + xy[j].r)
    }
    expect(layout({ rows: rows.slice(0, 34), zoom: 12, names: false, dense: false, measure }).markers.some(m => m.kind === 'count')).toBe(false)
  })

  it('gives a lettered office a name tag where it is free; a crowd keeps its letters on the points', () => {
    const rows = crowd(26, .1)
    const tagged = (zoom: number) => layout({ rows, zoom, names: true, dense: false, measure }).markers.filter(m => m.label)
    // Crowded at town zoom: fewer tags than letters. Spread out at street zoom: nearly all.
    expect(tagged(11).length).toBeLessThan(26)
    expect(tagged(16).length).toBeGreaterThan(20)
    // A tag sits off its point, carrying the short name.
    const tag = tagged(16)[0].label!
    expect(Math.hypot(tag.dx, tag.dy)).toBeGreaterThan(20)
    expect(tag.text.length).toBeGreaterThan(0)
    // No two tags overlap.
    const boxes = tagged(16).map(m => ({ ...worldOf(m.point, 16), w: m.label!.width, h: m.label!.height, dx: m.label!.dx, dy: m.label!.dy }))
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const apart = Math.abs(a.x + a.dx - b.x - b.dx) * 2 >= a.w + b.w || Math.abs(a.y + a.dy - b.y - b.dy) * 2 >= a.h + b.h
      expect(apart).toBe(true)
    }
    expect(layout({ rows, zoom: 16, names: false, dense: false, measure }).markers.filter(m => m.label)).toHaveLength(0)
    // The open office's tag is always drawn, filled, with its miles.
    const open = layout({ rows, zoom: 11, names: false, dense: false, measure, selected: 5 }).markers.find(m => m.key === 5)!
    expect(open.label?.plate).toBe(true)
  })

  it('names the town on a tag over a region, and the office once it is open', () => {
    const rows = crowd(3, 2).map((r, i) => ({ ...r, office: { ...r.office, location: ['Elm, WI', 'Oak, WI', 'Ash, WI'][i] } }))
    const far = layout({ rows, zoom: 7, names: true, dense: false, measure })
    expect(far.markers.some(m => m.label)).toBe(true)
    expect(far.markers.filter(m => m.label).every(m => m.label!.text === m.rows[0].office.location.replace(/,\s*[A-Z]{2}$/, ''))).toBe(true)
    const open = layout({ rows, zoom: 7, names: true, dense: false, measure, selected: rows[0].office.id }).markers.find(m => m.key === rows[0].office.id)!
    expect(open.label!.text.startsWith(shortName(rows[0].office.provider_name))).toBe(true)
    // All in one town: the tags name the offices.
    const one = layout({ rows: crowd(3, 2), zoom: 7, names: true, dense: false, measure }).markers.filter(m => m.label)
    expect(one.every(m => m.label!.text === shortName(m.rows[0].office.provider_name))).toBe(true)
  })

  it('shortens a name to what tells offices apart, never inside a word', () => {
    expect(shortName('Canal Heart Associates')).toBe('Canal Heart')
    expect(shortName('Hallowmere Clinic')).toBe('Hallowmere')
    expect(shortName('Greywick Family Medicine Care Center')).toBe('Greywick Family')
    expect(shortName('Ace Clinic')).toBe('Ace Clinic')
    expect(shortName('Rookwell & Valemont Endocrinology')).toBe('Rookwell & Valemont')
  })

  it('turns an open office\'s plate inside the map at its edge', () => {
    const label = { dx: 100, dy: 0, text: 'A long office name', width: 170, height: 24, plate: true }
    expect(namePlace(label, { x: 300, y: 50 }, 800)).toEqual({ x: 400, y: 50 })
    expect(namePlace(label, { x: 700, y: 50 }, 800)).toEqual({ x: 600, y: 50 })
    expect(namePlace({ ...label, plate: false }, { x: 700, y: 50 }, 800)).toEqual({ x: 800, y: 50 })
  })

  it('opens a shared building\'s list on the side with more room, off the scale and credit, at most 60 percent of the map', () => {
    // A phone map, 375 by 374, marker low: the list opens above it.
    const low = popPlace({ x: 250, y: 300 }, 375, 374)
    expect(low.below).toBe(false)
    expect(low.maxHeight).toBe(Math.floor(374 * .6))
    // Marker high: below, kept clear of the 30 px foot.
    const high = popPlace({ x: 250, y: 60 }, 375, 374)
    expect(high.below).toBe(true)
    expect(high.top + high.maxHeight).toBeLessThanOrEqual(374 - 30)
    // Inside the map's sides.
    expect(high.left - 160).toBeGreaterThanOrEqual(10)
    // Clear of the results panel on the left, where the map has room beside it.
    expect(popPlace({ x: 420, y: 300 }, 1300, 600, 30, 430).left - 160).toBeGreaterThanOrEqual(440)
    expect(popPlace({ x: 700, y: 300 }, 1300, 600, 30, 430).left).toBe(700)
    // No room beside the panel: inside the map's sides, as before.
    expect(popPlace({ x: 250, y: 60 }, 375, 374, 30, 300).left).toBe(high.left)
  })
})

describe('the hover card', () => {
  it('goes above or below its marker where it fits, else beside it, always inside the map', () => {
    expect(peekPlace({ x: 600, y: 400 }, 1300, 600).side).toBe('above')
    expect(peekPlace({ x: 600, y: 80 }, 1300, 600).side).toBe('below')
    const short = peekPlace({ x: 300, y: 107 }, 834, 253, 32)
    expect(short.side).toBe('right')
    expect(short.top).toBeGreaterThanOrEqual(8)
    expect(short.top + 112).toBeLessThanOrEqual(253 - 32)
    expect(short.left + 300).toBeLessThanOrEqual(834 - 10)
    const nearRight = peekPlace({ x: 700, y: 107 }, 834, 253, 32)
    expect(nearRight.side).toBe('left')
    expect(nearRight.left - 300).toBeGreaterThanOrEqual(10)
  })
})
