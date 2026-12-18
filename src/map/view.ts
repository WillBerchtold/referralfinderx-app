import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Scene } from './Overlay'
import type { OfficePoint } from '../lib/types'
import { BADGE } from './markers'

/** The map's first view: `[[west, south], [east, north]]` in degrees. */
export type ViewBounds = [[number, number], [number, number]]

/** The lower 48 states, while no search has pins. */
export const OVERVIEW: ViewBounds = [[-124.8, 24.4], [-66.9, 49.4]]

/**
 * The last view the person moved the search map to, kept in memory while the
 * app is open (never stored: a view can show where someone lives). With no
 * search, the map opens there rather than on the clinic's area.
 */
let personsView: ViewBounds | null = null
export function rememberView(bounds: ViewBounds | null) { personsView = bounds }
export function rememberedView(): ViewBounds | null { return personsView }

/**
 * Where the search map opens: the search's pins; else the view the person
 * last moved to; else the area of the clinic's own offices (`home`, from
 * `GET /offices/home`); else the whole country.
 */
export function openingView(pins: ViewBounds | null, home: ViewBounds | null | undefined): ViewBounds {
  return pins ?? personsView ?? home ?? OVERVIEW
}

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

/** A resize that only changes the height by less than this (a phone's address bar showing or hiding) never moves the view. */
export function minorResize(before: { width: number; height: number }, after: { width: number; height: number }) {
  return before.width === after.width && Math.abs(before.height - after.height) < Math.max(140, before.height * .25)
}

/** Pixels per mile at a zoom and latitude (512-pixel tiles). */
export function pixelsPerMile(zoom: number, lat: number) {
  return 512 * 2 ** zoom / (24901.46 * Math.cos(lat * Math.PI / 180))
}

/** A device whose main pointer is a finger. */
export function touchFirst() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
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
  // A place with no offices in it: its border alone.
  if (!offices && !(outline && !selected)) return
  const whole = outline && !selected && (!offices || area(outline) <= WHOLE_BORDER * area(offices))
  const bounds = whole ? boundsOf([...points, { id: -2, lon: outline[0][0], lat: outline[0][1] }, { id: -3, lon: outline[1][0], lat: outline[1][1] }])! : offices!
  const clear = controlsClear(map.getContainer())
  const edge = width < 500 ? 36 : 64
  const padding = {
    left: Math.max(edge, clear.left),
    right: Math.max(edge, clear.right),
    top: Math.max(Math.min(height / 3, height < 330 ? 76 : 94), clear.top),
    bottom: Math.max(Math.min(height / 4, height < 330 ? 38 : 103), clear.bottom),
  }
  // On a short or narrow map the controls' room never takes more than 45% of
  // either side: the offices keep the visible middle, as on a tall screen.
  for (const [a, b, side] of [['top', 'bottom', height], ['left', 'right', width]] as const) {
    const over = (padding[a] + padding[b]) / (side * .45)
    if (over > 1) { padding[a] = Math.floor(padding[a] / over); padding[b] = Math.floor(padding[b] / over) }
  }
  const camera = map.cameraForBounds(bounds, { padding, maxZoom: street ? 17 : selected ? 13.4 : 12.75 })
  if (!camera) return
  // At the true zoom that holds them: the markers are placed by the map itself at any zoom.
  const view = { center: camera.center, zoom: camera.zoom ?? map.getZoom(), bearing: 0 }
  if (ease && !stillCamera()) map.easeTo({ ...view, duration: 450 })
  else map.jumpTo(view)
}

/**
 * How far in from each edge a marker must sit to stay clear of the map's own
 * controls (the starting point, the zoom and layer buttons, the scale and the
 * credit), in pixels.
 */
export function controlsClear(container: HTMLElement) {
  const room = BADGE / 2 + 8
  const holder = container.parentElement
  const out = { top: 0, right: 0, bottom: 0, left: 0 }
  if (!holder) return out
  const box = container.getBoundingClientRect()
  const of = (selector: string) => {
    const el = holder.querySelector(selector)
    const b = el?.getBoundingClientRect()
    return b && b.width ? b : null
  }
  const from = of('.mx-from'), tools = of('.mx-tools'), scale = of('.mx-scale'), credit = of('.mapx-credit'), scope = of('.mx-scope')
  // A rail floating over the map (the full map page) hides what lies under it.
  const rail = holder.closest('.mapx-stage')?.querySelector('.mapx-rail')?.getBoundingClientRect()
  if (rail && rail.width && rail.left <= box.left + 40 && rail.right > box.left) out.left = rail.right - box.left + room
  if (from) out.top = from.bottom - box.top + room
  if (tools) out.right = box.right - tools.left + room
  for (const b of [scale, credit, scope]) if (b) out.bottom = Math.max(out.bottom, box.bottom - b.top + room)
  return out
}
