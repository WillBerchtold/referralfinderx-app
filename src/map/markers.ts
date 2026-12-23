import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl'
import { building, type Candidate, type Position } from './directory'

/**
 * The offices on the map, drawn by the map engine itself: one GeoJSON source
 * for the lettered offices (and the open one), one clustered source for the
 * rest, and symbol layers that place letters and names with the engine's own
 * collision, so they move with the map in the same frame, never overlap, and
 * the base map's names give way to them.
 *
 *  - Offices at one address, or at exactly one point, share one marker; a
 *    click on it opens the list of them (BuildingList).
 *  - The 26 lettered offices get a lettered badge. Where a badge would cover
 *    another one placed first (open, then list order), it gives way to a dot.
 *  - The other offices are dots, counted where they crowd together.
 *  - A lettered office's whole name goes beside its badge, wrapped, never cut,
 *    where it has room.
 */

export const OFFICE_SOURCE = 'offices'
export const CROWD_SOURCE = 'crowd'
export const RING_SOURCE = 'rings'
export const SEARCHED_SOURCE = 'searched'

export const LAYER = {
  name: 'office-name',
  crowdDot: 'crowd-dot',
  crowdCount: 'crowd-count',
  dot: 'office-dot',
  badge: 'office-badge',
  reachLabel: 'reach-label',
  selectedName: 'office-selected-name',
  selected: 'office-selected',
  searched: 'searched-town',
  origin: 'origin-room',
} as const

/** The open office's name: its badge's radius in ems, for the side its name takes. */
export const OPEN_RADIUS = 1.7

/**
 * Where a name may go around its badge, in the order tried: beside it on
 * `side` first ('left' anchors the text's left edge, so the name reads to the
 * right of the badge), then the other side, then above and below.
 */
export function anchorOffsets(radius: number, side: 'left' | 'right' = 'left'): ExpressionSpecification {
  const left = ['left', [radius, 0]], right = ['right', [-radius, 0]]
  return ['literal', [...(side === 'left' ? [...left, ...right] : [...right, ...left]), 'top', [0, radius * .85], 'bottom', [0, -radius * .85]]]
}

/** The layers a click or the mouse can land on, top first. */
export const HIT_LAYERS = [LAYER.selected, LAYER.badge, LAYER.crowdCount, LAYER.dot, LAYER.crowdDot] as const

/** Marker diameters in CSS pixels: a lettered badge, a plain dot, the open office. */
export const BADGE = 26
export const DOT = 11
export const SELECTED = 34
/** The disk image every marker is drawn from (signed distance field, scaled per marker). */
export const DISK = 'mx-disk'
const DISK_SIZE = 24
/** Below this zoom a lettered office's name gives its town (a region's view); from it on, the office. */
export const REGION_ZOOM = 10.5

/** A group of offices at one point: the marker that stands for them. */
export interface Group {
  /** The first office's id: the marker's id on the map. */
  key: number
  rows: Candidate[]
  point: Position
  letter: string
  /** Its place in the list: lower is placed first. */
  rank: number
}

/** Whether a row has one of the 26 letters. Past Z an office has none. */
export function lettered(row: Candidate) {
  return /^[A-Z]$/.test(row.letter)
}

/** Offices at one address, or at exactly one point, in list order. */
export function groupsOf(rows: readonly Candidate[], selected?: number): Group[] {
  const groups: Group[] = []
  const at = new Map<string, Group>()
  rows.forEach((row, rank) => {
    if (!row.point) return
    const street = building(row)
    const keys = [street ? 'b:' + street + '|' + row.office.location : '', 'p:' + row.point.lat.toFixed(6) + ',' + row.point.lon.toFixed(6)].filter(Boolean)
    const found = keys.map(k => at.get(k)).find(Boolean)
    if (found) found.rows.push(row)
    else groups.push({ key: row.office.id, rows: [row], point: row.point, letter: '', rank })
    const group = found ?? groups[groups.length - 1]
    for (const k of keys) if (!at.has(k)) at.set(k, group)
  })
  for (const g of groups) {
    const open = g.rows.find(r => r.office.id === selected)
    if (open) { g.key = open.office.id; g.point = open.point! }
    // The open office's own letter, when it has one: the map and its card then say the same.
    g.letter = (open && lettered(open) ? open : g.rows.find(lettered))?.letter ?? ''
  }
  return groups
}

interface Feature {
  type: 'Feature'
  id: number
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: Record<string, string | number | boolean>
}
export interface Features { type: 'FeatureCollection'; features: Feature[] }

const point = (p: Position): Feature['geometry'] => ({ type: 'Point', coordinates: [p.lon, p.lat] })
const collection = (features: Feature[]): Features => ({ type: 'FeatureCollection', features })

function townOf(row: Candidate) {
  return row.office.location.replace(/,\s*[A-Z]{2}$/, '')
}

/**
 * The two sources' data: lettered groups and the open one in `offices`, the
 * rest in `crowd`. A feature's id is its group's key, for hover and hot state.
 */
export function markerData(groups: readonly Group[], selected?: number, wide = false) {
  const region = new Set(groups.flatMap(g => g.rows.map(r => r.office.location))).size > 1
  const offices: Feature[] = [], crowd: Feature[] = []
  for (const g of groups) {
    const open = g.rows.some(r => r.office.id === selected)
    const first = g.rows.find(r => r.office.id === selected) ?? g.rows[0]
    const stack = g.rows.length > 1 && !open
    const name = stack ? building(g.rows[0]) || g.rows.length + ' offices' : first.office.provider_name
    const sub = stack ? g.rows.length + ' offices here' : open && Number.isFinite(first.distance) && !wide ? first.distance.toFixed(1) + ' mi' : ''
    const feature: Feature = {
      type: 'Feature', id: g.key, geometry: point(g.point),
      properties: { key: g.key, letter: g.letter, count: g.rows.length, name, sub, town: region && !open ? townOf(first) : name, rank: g.rank, open },
    }
    if (g.letter || open) offices.push(feature)
    else crowd.push(feature)
  }
  return { offices: collection(offices), crowd: collection(crowd) }
}

/** Points along a circle of `miles` around a point, closed. */
export function circle(center: Position, miles: number, steps = 96): [number, number][] {
  const dLat = miles / 69.05, dLon = dLat / Math.cos(center.lat * Math.PI / 180)
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = i / steps * 2 * Math.PI
    return [center.lon + dLon * Math.cos(a), center.lat + dLat * Math.sin(a)] as [number, number]
  })
}

/** Where a ring's miles button sits: the top of the ring. */
export function ringTop(center: Position, miles: number): Position {
  return { lat: center.lat + miles / 69.05, lon: center.lon }
}

/**
 * The starting point's rings, the dimmed land outside a picked radius, the
 * line to the open office and its miles at the middle of that line.
 */
export function ringData({ origin, radius, guides, target, miles }: {
  origin: Position | null
  radius: number | null
  guides: readonly number[]
  target?: Position
  miles?: string
}) {
  const features: { type: 'Feature'; geometry: object; properties: Record<string, string> }[] = []
  if (origin) {
    features.push({ type: 'Feature', properties: { kind: 'origin' }, geometry: { type: 'Point', coordinates: [origin.lon, origin.lat] } })
    if (radius) {
      const ring = circle(origin, radius)
      features.push({ type: 'Feature', properties: { kind: 'dim' },
        geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], [...ring].reverse()] } })
      features.push({ type: 'Feature', properties: { kind: 'picked' }, geometry: { type: 'LineString', coordinates: ring } })
    }
    for (const r of guides) features.push({ type: 'Feature', properties: { kind: 'guide' }, geometry: { type: 'LineString', coordinates: circle(origin, r) } })
    if (target) {
      features.push({ type: 'Feature', properties: { kind: 'reach' }, geometry: { type: 'LineString', coordinates: [[origin.lon, origin.lat], [target.lon, target.lat]] } })
      if (miles) features.push({ type: 'Feature', properties: { kind: 'reach-label', label: miles },
        geometry: { type: 'Point', coordinates: [(origin.lon + target.lon) / 2, (origin.lat + target.lat) / 2] } })
    }
  }
  return { type: 'FeatureCollection' as const, features }
}

/** The searched town's own name, as a label at its point. */
export function searchedData(town?: Position & { name: string }) {
  return { type: 'FeatureCollection' as const, features: town
    ? [{ type: 'Feature' as const, geometry: point(town), properties: { name: town.name } }] : [] }
}

/**
 * A round marker as a signed distance field (alpha .75 on the edge, falling
 * 1/8 per CSS pixel outward), so one image takes any color and ring through
 * icon-color and icon-halo, both of which follow the hover and hot state.
 */
export function diskImage(pixelRatio = 2) {
  const radius = DISK_SIZE / 2 * pixelRatio, buffer = 3 * pixelRatio
  const size = 2 * (radius + buffer)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const outside = (Math.hypot(x + .5 - size / 2, y + .5 - size / 2) - radius) / pixelRatio
    const alpha = Math.max(0, Math.min(1, .75 - outside / 8))
    const i = (y * size + x) * 4
    data[i] = data[i + 1] = data[i + 2] = 255
    data[i + 3] = Math.round(alpha * 255)
  }
  return { image: { width: size, height: size, data }, options: { sdf: true, pixelRatio } }
}

export const EMPTY = { type: 'FeatureCollection', features: [] } as const

/** The sources the markers, rings and the searched town's name are drawn from, empty until the map fills them. */
export function markerSources(): Record<string, SourceSpecification> {
  return {
    [OFFICE_SOURCE]: { type: 'geojson', data: EMPTY },
    [CROWD_SOURCE]: { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 38, clusterMaxZoom: 13, clusterMinPoints: 4 },
    [RING_SOURCE]: { type: 'geojson', data: EMPTY },
    [SEARCHED_SOURCE]: { type: 'geojson', data: EMPTY },
  }
}

export interface Ink {
  pin: string
  strong: string
  on: string
  tint: string
  label: string
  halo: string
  ring: string
  dim: string
  regular: string
  medium: string
}

const state = (key: string): ExpressionSpecification => ['boolean', ['feature-state', key], false]
const lit: ExpressionSpecification = ['any', state('hot'), state('hover')]

/** The rings, under the base map's names. */
export function ringLayers(ink: Ink): LayerSpecification[] {
  const kind = (k: string): ExpressionSpecification => ['==', ['get', 'kind'], k]
  return [
    { id: 'ring-dim', type: 'fill', source: RING_SOURCE, filter: kind('dim'), paint: { 'fill-color': ink.dim, 'fill-opacity': .5 } },
    { id: 'ring-guide', type: 'line', source: RING_SOURCE, filter: kind('guide'),
      paint: { 'line-color': ink.pin, 'line-opacity': .6, 'line-width': 1.4, 'line-dasharray': [3, 3] } },
    { id: 'ring-picked', type: 'line', source: RING_SOURCE, filter: kind('picked'), paint: { 'line-color': ink.pin, 'line-width': 2.2 } },
    { id: 'reach', type: 'line', source: RING_SOURCE, filter: kind('reach'), layout: { 'line-cap': 'round' },
      paint: { 'line-color': ink.pin, 'line-width': 1.8 } },
  ]
}

/** The searched town's name and the offices, on top of everything, in the order the engine places them (top first). */
export function markerLayers(ink: Ink): LayerSpecification[] {
  const isOpen: ExpressionSpecification = ['==', ['get', 'open'], true]
  const name: ExpressionSpecification = ['format', ['get', 'name'], {},
    ['case', ['==', ['get', 'sub'], ''], '', ['concat', '\n', ['get', 'sub']]], { 'font-scale': .86, 'text-font': ['literal', [ink.regular]] }]
  const townFirst: ExpressionSpecification = ['format', ['get', 'town'], {}]
  const nameText = (radius: number): LayerSpecification['layout'] & object => ({
    'text-field': ['step', ['zoom'], townFirst, REGION_ZOOM, name],
    'text-font': [ink.medium],
    'text-size': 13,
    'text-max-width': 9,
    'text-line-height': 1.15,
    'text-justify': 'auto',
    'text-variable-anchor-offset': anchorOffsets(radius),
    'symbol-sort-key': ['get', 'rank'],
    'text-padding': 2,
  })
  const halo = { 'text-halo-color': ink.halo, 'text-halo-width': 1.8, 'text-halo-blur': 0 }
  const disk = (size: number) => ({ 'icon-image': DISK, 'icon-size': size / DISK_SIZE })
  return [
    // Beside the town's point, never on it: the starting point often stands there.
    { id: LAYER.searched, type: 'symbol', source: SEARCHED_SOURCE,
      layout: { 'text-field': ['get', 'name'], 'text-font': [ink.medium], 'text-size': 17, 'text-letter-spacing': .01,
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 1.3, 'text-padding': 6 },
      paint: { 'text-color': ink.label, ...halo, 'text-halo-width': 2 } },
    { id: LAYER.name, type: 'symbol', source: OFFICE_SOURCE, filter: ['!', isOpen], layout: nameText(1.4),
      // A name over the map's own controls or its edge is hidden (useLabelZones.ts): never shown cut.
      paint: { 'text-color': ['case', lit, ink.strong, ink.label], 'text-opacity': ['case', state('masked'), 0, 1], ...halo } },
    // The starting point is drawn by the page (OriginHandle): this invisible disk at its
    // place, placed before the names, keeps every name, the town's too, off it;
    // the markers themselves are placed before it and stay.
    { id: LAYER.origin, type: 'symbol', source: RING_SOURCE, filter: ['==', ['get', 'kind'], 'origin'],
      layout: { ...disk(30), 'icon-allow-overlap': true }, paint: { 'icon-opacity': 0 } },
    { id: LAYER.crowdDot, type: 'symbol', source: CROWD_SOURCE, filter: ['!', ['has', 'point_count']],
      layout: { ...disk(DOT), 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'rank'] },
      paint: { 'icon-color': ink.pin, 'icon-halo-color': ink.ring, 'icon-halo-width': ['case', lit, 4, 1.5] } },
    { id: LAYER.crowdCount, type: 'symbol', source: CROWD_SOURCE, filter: ['has', 'point_count'],
      layout: { 'icon-image': DISK, 'icon-size': ['step', ['get', 'point_count'], 30 / DISK_SIZE, 10, 36 / DISK_SIZE, 100, 44 / DISK_SIZE],
        'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-field': ['get', 'point_count_abbreviated'],
        'text-font': [ink.medium], 'text-size': 12.5 },
      paint: { 'icon-color': ink.tint, 'icon-halo-color': ink.pin, 'icon-halo-width': 1.5, 'text-color': ink.strong } },
    { id: LAYER.dot, type: 'symbol', source: OFFICE_SOURCE, filter: ['!', isOpen],
      layout: { ...disk(DOT), 'icon-allow-overlap': true },
      paint: { 'icon-color': ink.pin, 'icon-halo-color': ink.ring, 'icon-halo-width': 1.5 } },
    { id: LAYER.badge, type: 'symbol', source: OFFICE_SOURCE, filter: ['all', ['!', isOpen], ['!=', ['get', 'letter'], '']],
      layout: { ...disk(BADGE), 'icon-padding': 0, 'text-field': ['get', 'letter'], 'text-font': [ink.medium], 'text-size': 13,
        'text-padding': 0, 'symbol-sort-key': ['get', 'rank'] },
      paint: { 'icon-color': ['case', lit, ink.strong, ink.pin], 'icon-halo-color': ink.ring,
        'icon-halo-width': ['case', lit, 3, 2], 'text-color': ink.on } },
    { id: LAYER.reachLabel, type: 'symbol', source: RING_SOURCE, filter: ['==', ['get', 'kind'], 'reach-label'],
      layout: { 'text-field': ['get', 'label'], 'text-font': [ink.medium], 'text-size': 12, 'text-padding': 4 },
      paint: { 'text-color': ink.strong, ...halo, 'text-halo-width': 2.5 } },
    { id: LAYER.selectedName, type: 'symbol', source: OFFICE_SOURCE, filter: isOpen,
      layout: { ...nameText(OPEN_RADIUS), 'text-size': 14, 'text-allow-overlap': true, 'text-max-width': 11 },
      paint: { 'text-color': ink.strong, ...halo, 'text-halo-width': 2.2 } },
    { id: LAYER.selected, type: 'symbol', source: OFFICE_SOURCE, filter: isOpen,
      layout: { ...disk(SELECTED), 'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-field': ['get', 'letter'],
        'text-font': [ink.medium], 'text-size': 15 },
      paint: { 'icon-color': ink.pin, 'icon-halo-color': ink.ring, 'icon-halo-width': 2.5, 'text-color': ink.on } },
  ]
}
