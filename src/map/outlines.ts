import { isIndexId } from './placeIndex'
import type { ViewBounds } from './view'
import { sitePath } from '../lib/site'

/**
 * The town and county outlines the map draws when a search is filtered by a
 * town or county: one JSON file from the app's own origin, cut from the
 * Census Bureau's boundary files by scripts/map/outlines.mjs. Fetched once,
 * the first time an outline is wanted; a missing or broken file means no
 * outline, and the map works as before.
 */
export const OUTLINES_URL = sitePath('/map/outlines.json')

/** The map style's source for the searched town's or county's border (style.ts), filled by the overlay. */
export const OUTLINE_SOURCE = 'outline'

type Ring = [number, number][]
export interface Outline { name: string; bbox: [number, number, number, number]; shape: Ring[][] }
export interface OutlineFile {
  counties: Record<string, Outline>
  towns: Record<string, Outline>
  places: Record<string, Outline>
}

let pending: Promise<OutlineFile | null> | undefined

export function loadOutlines(fetcher: typeof fetch = fetch): Promise<OutlineFile | null> {
  const load = pending ??= fetcher(OUTLINES_URL, { credentials: 'omit' })
    .then(r => (r.ok ? r.json() : null))
    .then(data => (data && typeof data === 'object' && data.counties && data.towns && data.places ? data as OutlineFile : null))
    .catch(() => null)
  // A failed load is tried again the next time an outline is wanted.
  load.then(file => { if (!file && pending === load) pending = undefined })
  return load
}

/** Tests only: fetch again on the next call. */
export function resetOutlinesForTests() {
  pending = undefined
}

/** The ids of a search's locations the map outlines: its towns and counties, and any U.S. state, town or ZIP area (placeIndex.ts). */
export function outlineIds(locations: readonly string[]): string[] {
  return locations.filter(id => /^(town:\d{10}|county:\d{5})$/.test(id) || isIndexId(id))
}

/** One location's outline: a county by its code; a town by its full id, else its place (state + place code). */
export function outlineOf(file: OutlineFile, id: string): Outline | undefined {
  if (!id.startsWith('town:') && !id.startsWith('county:')) return undefined
  if (id.startsWith('county:')) return file.counties[id.slice(7)]
  const code = id.slice(5)
  return file.towns[code] ?? file.places[code.slice(0, 2) + code.slice(5)]
}

export interface OutlineFeatures {
  type: 'FeatureCollection'
  features: { type: 'Feature'; properties: { id: string; bbox?: Outline['bbox'] }; geometry: { type: 'MultiPolygon'; coordinates: Ring[][] } }[]
}

/** The id of the shape that covers the world outside the borders: the map dims it (style.ts). */
export const OUTSIDE = 'outside'
const WORLD: Ring = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]

export const NO_OUTLINES: OutlineFeatures = { type: 'FeatureCollection', features: [] }

/** The outlines to draw for these ids, and the box that frames them all (null when none is known). */
export function outlinesFor(file: OutlineFile | null, ids: readonly string[], more: Readonly<Record<string, Outline>> = {}): { features: OutlineFeatures; bounds: ViewBounds | null } {
  if (!file && !Object.keys(more).length) return { features: NO_OUTLINES, bounds: null }
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  const features: OutlineFeatures['features'] = []
  for (const id of ids) {
    const outline = more[id] ?? (file ? outlineOf(file, id) : undefined)
    if (!outline) continue
    features.push({ type: 'Feature', properties: { id, bbox: outline.bbox }, geometry: { type: 'MultiPolygon', coordinates: outline.shape } })
    w = Math.min(w, outline.bbox[0]); s = Math.min(s, outline.bbox[1])
    e = Math.max(e, outline.bbox[2]); n = Math.max(n, outline.bbox[3])
  }
  if (!features.length) return { features: NO_OUTLINES, bounds: null }
  // One border: everything outside it, as the world with a hole for each of
  // its parts, for the map to dim, and each hole inside it (land that is not
  // the town's) dimmed the same. Several borders may touch one another, and
  // touching holes cannot be filled cleanly: they are drawn without the dim.
  if (features.length === 1) {
    const parts = features[0].geometry.coordinates
    const enclaves = parts.flatMap(polygon => polygon.slice(1).map(ring => [ring]))
    features.push({ type: 'Feature', properties: { id: OUTSIDE }, geometry: { type: 'MultiPolygon', coordinates: [[WORLD, ...parts.map(polygon => polygon[0])], ...enclaves] } })
  }
  return { features: { type: 'FeatureCollection', features }, bounds: [[w, s], [e, n]] }
}
