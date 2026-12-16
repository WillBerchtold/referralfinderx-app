import type { Marker, Layout } from './placement'
import type { Position } from './directory'

/**
 * The room the markers and their names take on the map, given to the map
 * engine as invisible boxes in a symbol layer above the base map's names
 * (style.ts). The engine places names around them exactly as it places its
 * own, so a street, park or place name never runs through an office's.
 */
export const ROOM_SOURCE = 'room'
export const ROOM_LAYER = 'room'
/** Boxes are empty images named by their size, made when the engine asks for one. */
export const ROOM_IMAGE = /^room-(\d+)x(\d+)$/

interface Feature {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: { box: string; offset: [number, number] }
}
export interface RoomFeatures { type: 'FeatureCollection'; features: Feature[] }

const box = (width: number, height: number) => `room-${Math.ceil(width)}x${Math.ceil(height)}`

function feature(p: Position, width: number, height: number, dx = 0, dy = 0): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { box: box(width, height), offset: [Math.round(dx), Math.round(dy)] } }
}

/** Every marker, its name, and the searched town's own name, as boxes at their points. */
export function roomFor(markers: readonly Marker[], city?: Position, cityBox?: Layout['city']): RoomFeatures {
  const features: Feature[] = []
  for (const m of markers) {
    features.push(feature(m.point, m.size + 4, m.size + 4))
    if (m.label) features.push(feature(m.point, m.label.width, m.label.height, m.label.dx, m.label.dy))
  }
  if (city && cityBox) features.push(feature(city, cityBox.width, cityBox.height, cityBox.dx, cityBox.dy))
  return { type: 'FeatureCollection', features }
}

/** An empty image of the size a box name asks for, or null for any other name. */
export function roomImage(id: string) {
  const size = ROOM_IMAGE.exec(id)
  if (!size) return null
  const width = Number(size[1]), height = Number(size[2])
  return { width, height, data: new Uint8Array(width * height * 4) }
}
