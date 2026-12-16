import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * Whether the basemap file has anything to draw where the map is looking. A
 * file cut for one area (the sample's city, a team's own states) is empty
 * elsewhere close in, and empty tiles draw as plain paper: pins on nothing.
 * Five spots of the view are asked for the land or water drawn under them;
 * when two or more have neither, the view is outside the file. Zoomed out
 * past `COVER_FROM_ZOOM` every cut holds the whole country, so the answer is
 * yes.
 */
export const COVER_FROM_ZOOM = 6
export const COVER_LAYERS = ['cover', 'water']
const SPOTS: [number, number][] = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]]

export function viewCovered(map: Pick<MapLibreMap, 'getZoom' | 'getContainer' | 'queryRenderedFeatures'>): boolean {
  if (map.getZoom() < COVER_FROM_ZOOM) return true
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  if (!w || !h) return true
  const bare = SPOTS.filter(([fx, fy]) => map.queryRenderedFeatures([fx * w, fy * h], { layers: COVER_LAYERS }).length === 0).length
  return bare < 2
}
