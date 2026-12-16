import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Scene } from './Overlay'
import type { OfficePoint } from '../lib/types'

/** The map's first view: `[[west, south], [east, north]]` in degrees. */
export type ViewBounds = [[number, number], [number, number]]

/** The lower 48 states, while no search has pins. */
export const OVERVIEW: ViewBounds = [[-124.8, 24.4], [-66.9, 49.4]]

/** The box around the pins, or null when there are none. */
export function boundsOf(points: readonly OfficePoint[]): ViewBounds | null {
  if (points.length === 0) return null
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const p of points) {
    w = Math.min(w, p.lon); e = Math.max(e, p.lon)
    s = Math.min(s, p.lat); n = Math.max(n, p.lat)
  }
  return [[w, s], [e, n]]
}

/**
 * Fit visible offices, leaving an empty search at the last camera position.
 * With a town or county border drawn (`outline`), the whole border is framed
 * with them, unless a card has the map on one office.
 */
export function frame(map: MapLibreMap, scene: Pick<Scene, 'origin' | 'rows' | 'selected' | 'suites' | 'street'>, all = false, outline: ViewBounds | null = null) {
  const selected = !all && (scene.selected?.point ?? scene.suites?.[0]?.point)
  const points = selected ? [selected] : scene.rows.flatMap(r => r.point ? [r.point] : [])
  const street = selected && (scene.street || scene.suites)
  if (scene.origin && !street && points.length) points.push({ ...scene.origin, id: -1 })
  if (outline && !selected) points.push({ id: -2, lon: outline[0][0], lat: outline[0][1] }, { id: -3, lon: outline[1][0], lat: outline[1][1] })
  const bounds = boundsOf(points)
  if (!bounds) return
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  if (!height || !width) return
  const edge = width < 500 ? 36 : 64
  const top = Math.min(height / 3, height < 330 ? 76 : 94)
  const bottom = Math.min(height / 4, height < 330 ? 38 : 103)
  map.fitBounds(bounds, {
    padding: { left: edge, right: edge, top, bottom },
    duration: 0, maxZoom: street ? 17 : selected ? 13.4 : 12.75,
  })
}
