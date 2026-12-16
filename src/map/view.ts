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

/** How much larger than the offices' area a border may be and still be shown whole. */
export const WHOLE_BORDER = 1.4

function area([[w, s], [e, n]]: ViewBounds) {
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))
  return Math.max(e - w, 1e-6) * Math.max(y(n) - y(s), 1e-6) * 180 / Math.PI
}

/** Whether people would rather not see the camera move (no easing then). */
export function stillCamera() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Fit the offices and the starting point, leaving an empty search at the
 * last camera position. A searched town's or county's border (`outline`) may
 * run off the edge; it is shown whole only when it is at most WHOLE_BORDER
 * times the offices' area, and never while a card has the map on one office.
 * `ease` moves the camera there instead of jumping (not with reduced motion).
 */
export function frame(map: MapLibreMap, scene: Pick<Scene, 'origin' | 'rows' | 'selected' | 'suites' | 'street'> & { radius?: number | null }, all = false, outline: ViewBounds | null = null, ease = false) {
  const selected = !all && (scene.selected?.point ?? scene.suites?.[0]?.point)
  const points = selected ? [selected] : scene.rows.flatMap(r => r.point ? [r.point] : [])
  const street = selected && (scene.street || scene.suites)
  if (scene.origin && !street && points.length) points.push({ ...scene.origin, id: -1 })
  // A radius the person picked is shown whole, with its ring.
  if (scene.origin && scene.radius && !selected) {
    const { lat, lon } = scene.origin, dLat = scene.radius / 69.05, dLon = dLat / Math.cos(lat * Math.PI / 180)
    points.push({ id: -4, lat: lat - dLat, lon: lon - dLon }, { id: -5, lat: lat + dLat, lon: lon + dLon })
  }
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  if (!height || !width) return
  const offices = boundsOf(points)
  if (!offices) return
  const whole = outline && !selected && area(outline) <= WHOLE_BORDER * area(offices)
  const bounds = whole ? boundsOf([...points, { id: -2, lon: outline[0][0], lat: outline[0][1] }, { id: -3, lon: outline[1][0], lat: outline[1][1] }])! : offices
  const edge = width < 500 ? 36 : 64
  const top = Math.min(height / 3, height < 330 ? 76 : 94)
  const bottom = Math.min(height / 4, height < 330 ? 38 : 103)
  map.fitBounds(bounds, {
    padding: { left: edge, right: edge, top, bottom },
    duration: ease && !stillCamera() ? 450 : 0, maxZoom: street ? 17 : selected ? 13.4 : 12.75,
  })
}
