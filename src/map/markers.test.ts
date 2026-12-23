import { describe, expect, it } from 'vitest'
import { letterAt, type Candidate } from './directory'
import { DISK, LAYER, circle, diskImage, groupsOf, markerData, markerLayers, ringData, ringTop, type Ink } from './markers'

/** An office at a point, with a letter by its place in the list (A to Z, then none). */
function office(i: number, lat: number, lon: number, street = `${100 + i} Main Street`, name = `Office ${i + 1}`, location = 'Milwaukee'): Candidate {
  return {
    office: { id: i + 1, provider_name: name, location, address_line: `${street}, ${location}, WI` },
    point: { id: i + 1, lat, lon, address: `${street}, ${location}, WI` },
    letter: letterAt(i), distance: i + .25,
  } as unknown as Candidate
}

const INK: Ink = { pin: '#1', strong: '#2', on: '#3', tint: '#4', label: '#5', halo: '#6', ring: '#7', dim: '#8', regular: 'R', medium: 'M' }

describe('the offices on the map', () => {
  it('draws offices at one address, or at exactly one point, as one marker that lists them, in list order', () => {
    const rows = [office(0, 43, -87.9, '1 Main Street'), office(1, 43.001, -87.9, '1 Main Street'), office(2, 43.01, -87.9), office(3, 43.01, -87.9)]
    const groups = groupsOf(rows)
    expect(groups.map(g => g.rows.map(r => r.office.id))).toEqual([[1, 2], [3, 4]])
    expect(groups.map(g => [g.key, g.letter, g.rank])).toEqual([[1, 'A', 0], [3, 'C', 2]])
  })

  it('keys a shared marker by the open office, so the open one stands for its building', () => {
    const rows = [office(0, 43, -87.9, '1 Main Street'), office(1, 43, -87.9, '1 Main Street')]
    expect(groupsOf(rows, 2)[0].key).toBe(2)
  })

  it('gives a shared marker the open office\'s own letter, as its card does', () => {
    const rows = [office(0, 43, -87.9, '1 Main Street'), office(1, 43, -87.9, '1 Main Street')]
    expect(groupsOf(rows)[0].letter).toBe('A')
    expect(groupsOf(rows, 2)[0].letter).toBe('B')
  })

  it('leaves an office with no point off the map', () => {
    const rows = [office(0, 43, -87.9), { ...office(1, 0, 0), point: undefined } as Candidate]
    expect(groupsOf(rows).flatMap(g => g.rows.map(r => r.office.id))).toEqual([1])
  })

  it('puts the 26 lettered offices and the open one in one source, the rest in the clustered one', () => {
    const rows = Array.from({ length: 30 }, (_, i) => office(i, 43 + i * .01, -87.9))
    const { offices, crowd } = markerData(groupsOf(rows, 29), 29)
    expect(offices.features.map(f => f.properties.letter)).toEqual([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ''])
    expect(offices.features.at(-1)!.properties.open).toBe(true)
    expect(crowd.features.map(f => f.id)).toEqual([27, 28, 30])
    for (const f of [...offices.features, ...crowd.features]) expect(f.id).toBe(f.properties.key)
  })

  it('gives each lettered office its whole name, never cut; a shared building its street and count', () => {
    const long = 'Ashenby Physical Therapy and Sports Rehabilitation Associates'
    const rows = [office(0, 43, -87.9, '9 Elm Street', long), office(1, 43.2, -87.9, '1 Main Street'), office(2, 43.2, -87.9, '1 Main Street')]
    const { offices } = markerData(groupsOf(rows))
    expect(offices.features[0].properties.name).toBe(long)
    expect(offices.features[1].properties).toMatchObject({ name: '1 Main Street', sub: '2 offices here', count: 2 })
  })

  it('names the town over a region of several towns, and the miles on the open office', () => {
    const rows = [office(0, 43, -87.9, '1 A Street', 'North', 'Wauwatosa, WI'), office(1, 43.2, -87.9, '1 B Street', 'South', 'Milwaukee, WI')]
    const { offices } = markerData(groupsOf(rows, 2), 2)
    expect(offices.features.map(f => f.properties.town)).toEqual(['Wauwatosa', 'South'])
    expect(offices.features[1].properties.sub).toBe('1.3 mi')
    expect(markerData(groupsOf(rows, 2), 2, true).offices.features[1].properties.sub).toBe('')
  })

  it('places the open office first, then badges by list order, and names last, so names never cover a badge', () => {
    const ids = markerLayers(INK).map(l => l.id)
    // The engine places the top layer first.
    expect(ids.indexOf(LAYER.selected)).toBeGreaterThan(ids.indexOf(LAYER.badge))
    expect(ids.indexOf(LAYER.badge)).toBeGreaterThan(ids.indexOf(LAYER.name))
    expect(ids.indexOf(LAYER.crowdDot)).toBeGreaterThan(ids.indexOf(LAYER.name))
    const badge = markerLayers(INK).find(l => l.id === LAYER.badge) as { layout: Record<string, unknown>; paint: Record<string, unknown> }
    expect(badge.layout['icon-image']).toBe(DISK)
    expect(badge.layout['symbol-sort-key']).toEqual(['get', 'rank'])
    expect(badge.layout['icon-allow-overlap']).toBeUndefined()
    const name = markerLayers(INK).find(l => l.id === LAYER.name) as { layout: Record<string, unknown>; paint: Record<string, unknown> }
    expect(name.layout['text-max-width']).toBe(9)
    expect(name.layout['text-variable-anchor-offset']).toBeDefined()
    expect(name.paint['text-halo-blur']).toBe(0)
  })

  it('lights the hot and hovered markers through feature state, never by redrawing them', () => {
    const badge = markerLayers(INK).find(l => l.id === LAYER.badge) as { paint: Record<string, unknown> }
    expect(JSON.stringify(badge.paint['icon-color'])).toContain('feature-state')
  })

  it('draws the disk as a distance field: solid inside, the edge at .75, room for a ring outside', () => {
    const { image, options } = diskImage(2)
    expect(options).toEqual({ sdf: true, pixelRatio: 2 })
    const alpha = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3]
    const mid = image.width / 2
    expect(alpha(mid, mid)).toBe(255)
    expect(alpha(0, 0)).toBe(0)
    expect(Math.abs(alpha(mid, mid - 24) - 191)).toBeLessThan(10)
  })
})

describe('the rings', () => {
  const origin = { lat: 43, lon: -87.9 }
  it('draws a ring of the right size, closed', () => {
    const ring = circle(origin, 1)
    expect(ring[0]).toEqual(ring.at(-1))
    expect(ringTop(origin, 1).lat - origin.lat).toBeCloseTo(1 / 69.05)
  })

  it('dims outside a picked radius, draws guide rings, and the miles on the line to the open office', () => {
    const kinds = (f: ReturnType<typeof ringData>) => f.features.map(x => x.properties.kind)
    expect(kinds(ringData({ origin, radius: 2, guides: [], target: { lat: 43.01, lon: -87.9 }, miles: '0.7 mi' }))).toEqual(['origin', 'dim', 'picked', 'reach', 'reach-label'])
    expect(kinds(ringData({ origin, radius: null, guides: [1, 2] }))).toEqual(['origin', 'guide', 'guide'])
    expect(ringData({ origin: null, radius: 2, guides: [1] }).features).toEqual([])
  })
})

describe('letters', () => {
  it('letters the first 26 only: past Z an office has a plain dot', () => {
    expect([0, 25, 26, 999].map(letterAt)).toEqual(['A', 'Z', '', ''])
  })
})
