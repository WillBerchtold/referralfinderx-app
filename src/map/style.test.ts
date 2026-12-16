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
    const fonts = style.layers.flatMap((l) => ('layout' in l && l.layout && 'text-font' in l.layout ? (l.layout['text-font'] as string[]) : []))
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
    expect(layers.some(l => l.type === 'circle')).toBe(false)
  })

  it('draws a searched place\'s border under every label, from an empty source the overlay fills', () => {
    const { layers, sources } = buildMapStyle('light', OPTS)
    expect(sources[OUTLINE_SOURCE]).toEqual({ type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    const ids = layers.map(l => l.id)
    const firstLabel = layers.findIndex(l => l.type === 'symbol')
    for (const id of ['outline-fill', 'outline-halo', 'outline']) expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('grid'))
    expect(ids.indexOf('outline')).toBeLessThan(firstLabel)
  })

  it('keeps an invisible land layer, which tells the map where the file has streets', () => {
    const land = buildMapStyle('light', OPTS).layers.find(l => l.id === 'cover')
    expect(land).toMatchObject({ type: 'fill', 'source-layer': 'earth', paint: { 'fill-opacity': 0 } })
  })
})

