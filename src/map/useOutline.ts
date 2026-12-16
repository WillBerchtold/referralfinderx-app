import { useEffect, useState } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { NO_OUTLINES, OUTLINE_SOURCE, loadOutlines, outlinesFor, type OutlineFeatures } from './outlines'
import type { ViewBounds } from './view'

/**
 * Draws the borders of the towns and counties a search is filtered by, once
 * their file has loaded, and gives back the box that frames them (null while
 * loading, or when none is known). Drawn again after a theme change
 * (`styleVersion`), which brings the style's empty source back.
 */
export function useOutline(map: Pick<MapLibreMap, 'getSource'>, ids: readonly string[], styleVersion: number): ViewBounds | null {
  const key = ids.join(',')
  const [shapes, setShapes] = useState<{ key: string; features: OutlineFeatures; bounds: ViewBounds | null }>()
  const shown = shapes?.key === key ? shapes : undefined
  useEffect(() => {
    if (!key) return undefined
    let live = true
    loadOutlines().then(file => { if (live) setShapes({ key, ...outlinesFor(file, key.split(',')) }) })
    return () => { live = false }
  }, [key])
  useEffect(() => {
    (map.getSource(OUTLINE_SOURCE) as GeoJSONSource | undefined)?.setData(shown?.features ?? NO_OUTLINES)
  }, [map, shown, styleVersion])
  return shown?.bounds ?? null
}
