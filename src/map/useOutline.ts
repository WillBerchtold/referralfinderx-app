import { useEffect, useState } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { NO_OUTLINES, OUTLINE_SOURCE, OUTSIDE, loadOutlines, outlinesFor, type OutlineFeatures } from './outlines'
import type { ViewBounds } from './view'

/**
 * Draws the borders of the towns and counties a search is filtered by, once
 * their file has loaded, and gives back the box that frames them (null while
 * loading, or when none is known). Drawn again after a theme change
 * (`styleVersion`), which brings the style's empty source back.
 */
/** Below this many pixels across at the zoom step, a border is not drawn: it would be a speck. */
export const SPECK = 24

export function useOutline(map: Pick<MapLibreMap, 'getSource'>, ids: readonly string[], styleVersion: number, step = Infinity): ViewBounds | null {
  const key = ids.join(',')
  const [shapes, setShapes] = useState<{ key: string; features: OutlineFeatures; bounds: ViewBounds | null }>()
  const shown = shapes?.key === key ? shapes : undefined
  useEffect(() => {
    if (!key) return undefined
    let live = true
    loadOutlines().then(file => { if (live) setShapes({ key, ...outlinesFor(file, key.split(',')) }) })
    return () => { live = false }
  }, [key])
  const across = (bbox: [number, number, number, number]) => Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) / 360 * 512 * 2 ** step
  const specks = shown?.features.features.filter(f => f.properties.bbox && across(f.properties.bbox) < SPECK).map(f => f.properties.id) ?? []
  const speckKey = specks.join(',')
  useEffect(() => {
    const all = shown?.features ?? NO_OUTLINES
    const hidden = new Set(speckKey ? speckKey.split(',') : [])
    // A border too small to see goes, and with a single one, its dim.
    const features = hidden.size ? all.features.filter(f => !hidden.has(f.properties.id) && !(f.properties.id === OUTSIDE && all.features.length === 2)) : all.features
    ;(map.getSource(OUTLINE_SOURCE) as GeoJSONSource | undefined)?.setData({ ...all, features })
  }, [map, shown, styleVersion, speckKey])
  return shown?.bounds ?? null
}
