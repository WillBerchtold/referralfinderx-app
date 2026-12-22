import { useEffect, useState } from 'react'
import { api, isNoMap } from '../lib/api'
import type { OfficePoint } from '../lib/types'
import type { Position } from './directory'
import { isIndexId, loadPlaceIndex, loadZips, placeById } from './placeIndex'

export interface PlaceCenter {
  point: Position
  /** Only the middle of the place's offices, where nobody records the place's own center. */
  middle: boolean
}

/** A place's center from the points of its own offices: the town's recorded center, else the middle of them. */
export function centerOf(id: string, points: readonly OfficePoint[]): PlaceCenter | null {
  if (!points.length) return null
  // A point carries its town's center: the place's own only when the place is that town.
  const center = /^(town|own):/.test(id) ? points.find(p => p.townCenter)?.townCenter : undefined
  if (center) return { point: center, middle: false }
  const mean = (of: 'lat' | 'lon') => points.reduce((sum, p) => sum + p[of], 0) / points.length
  return { point: { lat: mean('lat'), lon: mean('lon') }, middle: true }
}

function known(id: string): PlaceCenter | null {
  const place = isIndexId(id) ? placeById(id) : null
  return place && { point: { lat: place.lat, lon: place.lon }, middle: false }
}

async function find(id: string): Promise<PlaceCenter | null> {
  // Only the place index knows where a city or a ZIP area is.
  if (id.startsWith('zip:')) await loadZips(id[4])
  else if (id.startsWith('city:')) await loadPlaceIndex()
  else {
    const answer = await api.listOfficePoints({ locations: [id], include_closed: true })
    return isNoMap(answer) ? null : centerOf(id, answer.points)
  }
  return known(id)
}

/**
 * Where the distance from a picked town, county or ZIP area is measured
 * from. Undefined while it is being found, null when nothing says. '' asks
 * for nothing.
 */
export function usePlaceCenter(id: string): PlaceCenter | null | undefined {
  const [found, setFound] = useState<{ id: string; center: PlaceCenter | null } | null>(null)
  const held = found?.id === id
  useEffect(() => {
    if (!id || held || known(id)) return undefined
    let current = true
    find(id).catch(() => null).then(center => { if (current) setFound({ id, center }) })
    return () => { current = false }
  }, [id, held])
  if (!id) return null
  return held ? found.center : known(id) ?? undefined
}
