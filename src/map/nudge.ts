export interface Spot { lat: number; lon: number }

/** Screen pixels one arrow press moves the pin; with Shift, five times as far. */
export const STEP_PX = 8
/** The point `dx`, `dy` screen pixels from `spot` on `map`, wrapped onto the world. */
/** What `nudged` needs of a map: screen pixels to and from longitude and latitude. */
export interface Projector {
  project(lngLat: [number, number]): { x: number; y: number }
  unproject(point: [number, number]): { lng: number; lat: number }
}

export function nudged(map: Projector, spot: Spot, dx: number, dy: number): Spot {
  const p = map.project([spot.lon, spot.lat])
  const ll = map.unproject([p.x + dx, p.y + dy])
  const lon = ((ll.lng + 540) % 360) - 180
  return { lat: Math.max(-85, Math.min(85, ll.lat)), lon }
}
