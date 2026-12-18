import type { ExpressionSpecification, FilterSpecification, LayerSpecification, LineLayerSpecification, StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import { OUTLINE_SOURCE, OUTSIDE } from './outlines'
import { markerLayers, markerSources, ringLayers, type Ink } from './markers'
import type { ThemeKey } from '../lib/themes'

export const MAP_FONT_STACKS = ['Familjen Grotesk Regular', 'Familjen Grotesk Medium'] as const
export const BASEMAP_SOURCE = 'basemap'

interface MapStyleOptions {
  tilesUrl: string
  glyphsBase: string
}

/** A pmtiles:// address for the tile setting: a path on this site becomes a full URL. */
export function pmtilesUrl(tilesUrl: string, origin: string): string {
  return `pmtiles://${new URL(tilesUrl, origin).href}`
}

type Size = number | ExpressionSpecification

// Stops use CSS pixels at 512-pixel tile zoom.
const at = (...stops: number[]): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], ...stops]
const get = (key: string): ExpressionSpecification => ['get', key]
const kind = (...names: string[]): ExpressionSpecification => ['in', get('kind'), ['literal', names]]
const geom = (type: string): ExpressionSpecification => ['==', ['geometry-type'], type]

export function buildMapStyle(theme: ThemeKey, opts: MapStyleOptions): StyleSpecification {
  const ink = (day: string, night: string) => theme === 'dark' ? night : day
  const land = ink('#efede6', '#1c283c'), sea = ink('#93cfec', '#08182e'),
    shore = ink('#77b9da', '#32638b'), park = ink('#a9dbb6', '#205043'),
    label = ink('#434d5d', '#d4dfef'), halo = ink('#faf9f5', '#152031')
  const [regular, medium] = MAP_FONT_STACKS
  const marks: Ink = {
    pin: ink('#11763c', '#77c86d'), strong: ink('#0c6231', '#8bd77f'), on: ink('#f5fff7', '#0d1b10'),
    tint: ink('#dcf1e2', '#1d3522'), label: ink('#1f2a37', '#eef3fa'), halo: ink('#ffffff', '#152031'),
    ring: ink('#ffffff', '#101a29'), dim: ink('#faf9f5', '#000000'), regular, medium,
  }
  const layers: LayerSpecification[] = [{ id: 'paper', type: 'background', paint: { 'background-color': land } }]
  function fill(id: string, src: string, filter: FilterSpecification, minzoom: number, color: string, opacity: Size = 1) {
    layers.push({
      id, type: 'fill', source: BASEMAP_SOURCE, 'source-layer': src, filter, minzoom,
      paint: { 'fill-color': color, 'fill-opacity': opacity }
    })
  }
  function line(id: string, src: string, filter: FilterSpecification, minzoom: number,
    color: string, width: Size, extra: LineLayerSpecification['paint'] = {}) {
    layers.push({
      id, type: 'line', source: BASEMAP_SOURCE, 'source-layer': src, filter, minzoom,
      paint: { 'line-color': color, 'line-width': width, ...extra },
      layout: { 'line-cap': 'round', 'line-join': 'round' }
    })
  }
  // Land, never painted (the paper is the land): the map asks it whether the
  // file has anything to draw in view (cover.ts).
  fill('cover', 'earth', geom('Polygon'), 0, land, 0)
  fill('woods', 'landuse', kind('forest', 'nature_reserve', 'wood', 'national_park', 'protected_area'), 5, ink('#bedfc2', '#25453e'), at(8, .22, 11, .45, 13, .86))
  fill('lawn', 'landuse', kind('cemetery', 'grass', 'golf_course', 'recreation_ground', 'meadow', 'pitch'), 10, ink('#cbe5c7', '#26463e'))
  fill('commons', 'landuse', kind('park', 'playground', 'garden', 'zoo', 'dog_park'), 8, park)
  fill('academic', 'landuse', kind('college', 'university', 'school'), 12, ink('#e3dfd5', '#262e42'))
  fill('medical', 'landuse', kind('hospital', 'clinic'), 11, ink('#f5dcd9', '#493042'))
  fill('sand', 'landuse', kind('sand', 'beach'), 10, ink('#ffedcf', '#3e3c3b'))
  fill('water', 'water', geom('Polygon'), 0, sea)
  line('coast', 'water', geom('Polygon'), 8, shore, at(8, .5, 14, 1, 17, 2))
  line('streams', 'water', geom('LineString'), 10, sea, at(10, .6, 14, 2, 17, 5))
  line('state-line', 'boundaries', kind('region', 'country'), 3, ink('#9e98ae', '#8790af'), 1.6, { 'line-dasharray': [4, 3] })
  const block = kind('building')
  fill('building', 'buildings', block, 13, ink('#d9d6cd', '#303f54'), at(13, .2, 15, .96, 17, 1))
  line('footprint', 'buildings', block, 15, ink('#c7c4bd', '#42536a'), .7)
  line('train', 'roads', kind('rail'), 12, ink('#c3c1c0', '#445367'), at(12, .8, 16, 2), { 'line-dasharray': [4, 3] })
  line('walk', 'roads', kind('path'), 15, ink('#cac3b4', '#516074'), at(15, 1, 18, 2), { 'line-dasharray': [2, 2] })
  const service: ExpressionSpecification = ['==', get('kind_detail'), 'service']
  const edge = ink('#d5d4d0', '#132031'), local = ink('#fff', '#36465c')
  // At night the freeway is a muted, slightly warm slate, lighter than every street.
  const freeway = ink('#ffdf99', '#8c8a8e'), freewayEdge = ink('#dfbf86', '#262c38')
  const link: ExpressionSpecification = ['==', get('is_link'), true]
  const roadTypes: [string, FilterSpecification, number, string, string, number[]][] = [
    ['drive', ['all', kind('minor_road'), service], 15, local, edge, [0, 0, 0, 0, 0, 2, 6, 12]],
    ['grid', ['all', kind('minor_road'), ['!', service]], 11, local, edge, [0, 0, .4, 1.1, 1.95, 4, 10, 21]],
    ['avenue', kind('major_road'), 8, ink('#fffefa', '#566882'), ink('#d1ccc2', '#121c2c'), [.4, 1.1, 2, 3.5, 5, 8, 16, 33]],
    // Ramps narrower than the freeway they leave, so interchanges read as lines, not blobs.
    ['ramp', ['all', kind('highway'), link], 10, freeway, freewayEdge, [0, .6, 1, 1.4, 1.9, 2.5, 6, 13]],
    ['express', ['all', kind('highway'), ['!', link]], 5, freeway, freewayEdge, [1, 2.1, 2.9, 3.7, 5, 7, 15, 32]]
  ]
  // Paint all casings before the corresponding fills, from paths up to motorways.
  const roadZooms = [7, 10, 11, 12, 13, 14, 16, 18]
  const casingWidths = [.6, .9, 1, 1.2, 1.5, 1.8, 2, 2.6]
  for (const casing of [true, false]) {
    for (const [id, filter, z, color, border, widths] of roadTypes) {
      const width = at(...roadZooms.flatMap((zoom, i) => [zoom, widths[i] + (casing ? casingWidths[i] : 0)]))
      const start = casing && id === 'grid' ? 13.4 : z
      line(casing ? id + '-case' : id, 'roads', filter, start, casing ? border : color, width, {
        'line-opacity': at(z, 0, z + 1, 1),
      })
    }
  }

  function text(id: string, src: string, filter: ExpressionSpecification, minzoom: number,
    size: Size, color: string, extra: SymbolLayerSpecification['layout'] = {}, maxzoom = 24, back = halo, weight: string | ExpressionSpecification = regular) {
    const field = id === 'address' ? 'addr_housenumber' : id === 'interstate' ? 'shield_text' : 'name'
    layers.push({
      id, type: 'symbol', source: BASEMAP_SOURCE, 'source-layer': src, minzoom, maxzoom,
      filter: ['all', filter, ['has', field]],
      // A crisp halo, no blur: labels read sharp at every pixel ratio.
      paint: { 'text-color': color, 'text-halo-color': back, 'text-halo-width': 1.6, 'text-halo-blur': 0 },
      layout: {
        'text-font': typeof weight === 'string' ? [weight] : weight as unknown as string[], 'text-field': get(field), 'text-size': size,
        'text-padding': 5, 'text-max-width': 9, ...extra
      },
    })
  }
  // The searched town's or county's border, under every label: what lies
  // outside it is dimmed, and the line has a thin casing in the map's color.
  const border = ink('#1f6b4b', '#86d1a8')
  const outside: FilterSpecification = ['==', get('id'), OUTSIDE]
  const inside: FilterSpecification = ['!=', get('id'), OUTSIDE]
  layers.push(
    { id: 'outline-dim', type: 'fill', source: OUTLINE_SOURCE, filter: outside,
      paint: { 'fill-color': ink('#faf9f5', '#000000'), 'fill-opacity': theme === 'dark' ? .4 : .55 } },
    { id: 'outline-halo', type: 'line', source: OUTLINE_SOURCE, filter: inside, layout: { 'line-join': 'round' },
      paint: { 'line-color': land, 'line-width': 4, 'line-opacity': .9 } },
    { id: 'outline', type: 'line', source: OUTLINE_SOURCE, filter: inside, layout: { 'line-join': 'round' },
      paint: { 'line-color': border, 'line-width': 1.5 } },
  )
  // The starting point's rings and the line to the open office, under every label.
  layers.push(...ringLayers(marks))
  const rank = ['coalesce', get('population_rank'), 0] as ExpressionSpecification
  // Major places in the medium weight, the rest regular.
  const placeWeight = (major: number): ExpressionSpecification => ['case', ['>=', rank, major], ['literal', [medium]], ['literal', [regular]]]
  text('address', 'buildings', kind('address'), 17.5, 11, ink('#73716a', '#acbaca'))
  text('street', 'roads', kind('minor_road'), 14.25, at(14, 10, 16, 13, 19, 16), label, { 'symbol-placement': 'line', 'symbol-spacing': 285 })
  text('avenues', 'roads', kind('major_road'), 12.45, at(12, 10, 14, 12, 17, 15), label, { 'symbol-placement': 'line', 'symbol-spacing': 395 }, 24, halo, medium)
  text('campus', 'pois', kind('college', 'university', 'hospital'), 13.2, at(13, 12, 16, 14), ink('#816462', '#edbda8'))
  text('green-label', 'pois', kind('park', 'cemetery', 'zoo'), 13.6, 12, ink('#397651', '#84cca4'), {}, 24, ink('#e1f2dc', '#15372e'))
  text('inlet', 'water', geom('Point'), 10, 13, ink('#1c5876', '#6099be'), { 'text-letter-spacing': .08 }, 24, sea)
  text('hood', 'places', kind('neighbourhood', 'macrohood'), 11.8, at(12, 10, 15, 13), ink('#77766f', '#8796ad'),
    { 'text-letter-spacing': .12, 'text-transform': 'uppercase', 'text-max-width': 12, 'text-padding': 20 }, 16)
  // The whole country: states, spaced capitals in a quiet ink, and the big cities, ranked by population.
  text('state', 'places', kind('region'), 3, at(3, 10, 6, 13), ink('#6f6c80', '#9aa6c4'),
    { 'text-letter-spacing': .14, 'text-transform': 'uppercase', 'text-max-width': 7, 'text-padding': 8, 'symbol-sort-key': get('sort_key') }, 7)
  text('city', 'places', ['all', kind('locality'), ['>=', rank, ['-', 16, ['zoom']]]], 3,
    ['interpolate', ['linear'], ['zoom'], 3, ['step', rank, 11, 13, 13], 6.9, ['step', rank, 12, 11, 13.5, 13, 15]], label,
    { 'text-padding': 6, 'symbol-sort-key': get('sort_key') }, 7, halo, placeWeight(12))
  // Place names sit under the markers, quieter than the offices' names, larger towns first.
  text('town', 'places', ['all', kind('locality'), ['<=', get('min_zoom'), 10]], 7,
    ['interpolate', ['linear'], ['zoom'], 7, ['step', rank, 10.5, 10, 12.5], 11, ['step', rank, 13, 10, 15], 13, ['step', rank, 15, 10, 17]],
    ink('#4b5464', '#c9d4e6'), { 'text-padding': 18, 'symbol-sort-key': get('sort_key') }, 14.5, halo, placeWeight(10))
  text('interstate', 'roads', ['all', kind('highway'), ['==', get('network'), 'US:I']], 8, 10.5, '#fff',
    {
      'symbol-placement': 'line', 'text-rotation-alignment': 'viewport', 'symbol-spacing': 410,
      'text-padding': 14
    }, 16, '#42618d', medium)
  // On top, so placed first: the base map's names give way to the offices and their names (markers.ts).
  layers.push(...markerLayers(marks))

  return {
    version: 8,
    name: `Office atlas (${theme})`,
    glyphs: `${opts.glyphsBase}/{fontstack}/{range}.pbf`,
    sources: {
      [BASEMAP_SOURCE]: { type: 'vector', url: pmtilesUrl(opts.tilesUrl, new URL(opts.glyphsBase).origin) },
      // Not simplified: a hole simplified away leaves a sliver across the dimmed world.
      [OUTLINE_SOURCE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0 },
      ...markerSources(),
    },
    layers,
  }
}
