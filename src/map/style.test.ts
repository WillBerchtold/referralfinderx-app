import { describe, expect, it } from 'vitest'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { BASEMAP_SOURCE, MAP_FONT_STACKS, buildMapStyle, pmtilesUrl } from './style'
import { OUTLINE_SOURCE } from './outlines'

/**
 * The style builder's seams: a valid MapLibre style for each theme, the
 * basemap from the tiles setting, glyphs from our own origin in the app's
 * face, no sprite, and no raster markers.
 */

const OPTS = { tilesUrl: '/map/sample.pmtiles', glyphsBase: 'https://app.example/map/glyphs', points: [{ id: 7, lat: 43.04, lon: -87.91 }] }

describe('buildMapStyle', () => {
  it.each(['light', 'dark'] as const)('builds a valid MapLibre style for the %s theme', (theme) => {
    expect(validateStyleMin(buildMapStyle(theme, OPTS))).toEqual([])
  })

  it('reads the basemap from the tiles setting and glyphs from our own origin, with no sprite', () => {
    const style = buildMapStyle('light', OPTS)
    expect((style.sources[BASEMAP_SOURCE] as { url: string }).url).toBe('pmtiles://https://app.example/map/sample.pmtiles')
    expect(style.glyphs).toBe('https://app.example/map/glyphs/{fontstack}/{range}.pbf')
    expect(style.sprite).toBeUndefined()
    // Every face named anywhere in a layer's text-font, plain or chosen by an expression.
    const fonts = style.layers.flatMap((l) => ('layout' in l && l.layout && 'text-font' in l.layout
      ? JSON.stringify(l.layout['text-font']).match(/Familjen[^"]*/g) ?? [] : []))
    expect(fonts.length).toBeGreaterThan(10)
    for (const f of fonts) expect(MAP_FONT_STACKS).toContain(f)
  })

  it('keeps a full tile URL as it is', () => {
    expect(pmtilesUrl('https://tiles.example/sample.pmtiles', 'https://app.example')).toBe('pmtiles://https://tiles.example/sample.pmtiles')
  })

  it('paints road casings before the fills and keeps buildings for the street', () => {
    const { layers } = buildMapStyle('dark', OPTS)
    const ids = layers.map(l => l.id)
    expect(ids.indexOf('express-case')).toBeLessThan(ids.indexOf('grid'))
    expect(layers.find(l => l.id === 'footprint')).toMatchObject({ minzoom: 15 })
  })

  it('draws a searched place\'s border under every label, from an empty source the overlay fills', () => {
    const { layers, sources } = buildMapStyle('light', OPTS)
    expect(sources[OUTLINE_SOURCE]).toEqual({ type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0 })
    const ids = layers.map(l => l.id)
    const firstLabel = layers.findIndex(l => l.type === 'symbol')
    for (const id of ['outline-dim', 'outline-halo', 'outline']) expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('grid'))
    expect(ids.indexOf('outline')).toBeLessThan(firstLabel)
  })

  it('dims what lies outside the border and leaves the inside unpainted, in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const layers = buildMapStyle(theme, OPTS).layers.filter(l => 'source' in l && l.source === OUTLINE_SOURCE)
      expect(layers.map(l => [l.id, l.type])).toEqual([['outline-dim', 'fill'], ['outline-halo', 'line'], ['outline', 'line']])
      expect(layers[0]).toMatchObject({ filter: ['==', ['get', 'id'], 'outside'] })
      for (const line of layers.slice(1)) expect(line).toMatchObject({ filter: ['!=', ['get', 'id'], 'outside'] })
      expect(layers[2]).toMatchObject({ paint: { 'line-width': 1.5 } })
    }
  })

  it('draws ramps narrower than the freeways they leave', () => {
    const layers = buildMapStyle('dark', OPTS).layers
    const width = (id: string) => (layers.find(l => l.id === id) as { paint: { 'line-width': unknown[] } }).paint['line-width']
    const at14 = (stops: unknown[]) => stops[stops.indexOf(14) + 1] as number
    expect(at14(width('ramp'))).toBeLessThan(at14(width('express')) / 2)
    expect(layers.find(l => l.id === 'ramp')).toMatchObject({ filter: ['all', ['in', ['get', 'kind'], ['literal', ['highway']]], ['==', ['get', 'is_link'], true]] })
  })

  it('keeps an invisible land layer, which tells the map where the file has streets', () => {
    const land = buildMapStyle('light', OPTS).layers.find(l => l.id === 'cover')
    expect(land).toMatchObject({ type: 'fill', 'source-layer': 'earth', paint: { 'fill-opacity': 0 } })
  })

  it('ends with the offices, placed first, so the base map\'s names give way to them; the rings sit under every label', () => {
    const { layers, sources } = buildMapStyle('light', OPTS)
    const ids = layers.map(l => l.id)
    expect(ids.at(-1)).toBe('office-selected')
    expect(ids.indexOf('origin-room')).toBeLessThan(ids.indexOf('office-badge'))
    expect(ids.indexOf('origin-room')).toBeGreaterThan(ids.indexOf('office-name'))
    expect(ids.indexOf('office-badge')).toBeGreaterThan(ids.indexOf('town'))
    expect(ids.indexOf('ring-picked')).toBeLessThan(layers.findIndex(l => l.type === 'symbol'))
    expect(sources.crowd).toMatchObject({ type: 'geojson', cluster: true })
    expect(sources.offices).toMatchObject({ type: 'geojson' })
    expect(ids).not.toContain('room')
  })

  it('labels the states and the big cities when zoomed out, ranked by size, in crisp regular and medium weights', () => {
    const layers = buildMapStyle('light', OPTS).layers as { id: string; minzoom?: number; maxzoom?: number; layout?: Record<string, unknown>; paint?: Record<string, unknown> }[]
    const state = layers.find(l => l.id === 'state')!
    expect(state).toMatchObject({ minzoom: 3, maxzoom: 7, 'source-layer': 'places' })
    expect(layers.find(l => l.id === 'city')).toMatchObject({ minzoom: 3, maxzoom: 7 })
    expect(JSON.stringify(layers.find(l => l.id === 'city')!.layout!['text-font'])).toContain('population_rank')
    expect(layers.find(l => l.id === 'street')!.layout!['text-font']).toEqual(['Familjen Grotesk Regular'])
    for (const l of layers.filter(l => l.paint && 'text-halo-blur' in l.paint)) expect(l.paint!['text-halo-blur']).toBe(0)
  })
})
