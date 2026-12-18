import { useEffect, useRef } from 'react'
import type { Map as MapLibreMap, PointLike } from 'maplibre-gl'
import type { Position } from './directory'
import { LAYER, OFFICE_SOURCE, OPEN_RADIUS, anchorOffsets } from './markers'
import { stillCamera } from './view'

/** The page's elements over the map, by class: no office name may show under them. */
const OVER = ['.mx-tools', '.mx-from', '.mx-scope', '.mx-menu', '.mx-scale', '.mapx-credit', '.mapx-outside']

type Box = [[number, number], [number, number]]

/**
 * The map's no-name zones, in its own pixels: its four edges and every
 * control, floating panel or sheet laid over it.
 */
export function labelZones(container: HTMLElement): Box[] {
  const box = container.getBoundingClientRect()
  const { clientWidth: width, clientHeight: height } = container
  const zones: Box[] = [[[0, 0], [1, height]], [[width - 1, 0], [width, height]], [[0, 0], [width, 1]], [[0, height - 1], [width, height]]]
  const holder = container.closest('.mapx-map') ?? container.parentElement
  const stage = container.closest('.mapx-stage')
  const over = [...OVER.flatMap(s => [...holder?.querySelectorAll(s) ?? []]),
    ...[...stage?.querySelectorAll('.mapx-rail, .mx-results, .mx-card') ?? []]]
  for (const el of over) {
    const b = el.getBoundingClientRect()
    const x0 = Math.max(0, b.left - box.left), y0 = Math.max(0, b.top - box.top)
    const x1 = Math.min(width, b.right - box.left), y1 = Math.min(height, b.bottom - box.top)
    if (b.width && b.height && x1 > x0 && y1 > y0 && !(x0 === 0 && y0 === 0 && x1 === width && y1 === height)) zones.push([[x0, y0], [x1, y1]])
  }
  return zones
}

/**
 * Keeps office names clear of the map's controls and edges. After each
 * frame the map moves in, and once it settles, a placed name that touches a
 * zone is hidden through feature state, so no name is ever shown cut. The
 * open office's name always shows whole: it reads toward the side with more
 * room, and where it still meets a zone the map moves it clear.
 */
export function useLabelZones(map: MapLibreMap, open: Position | undefined, styleVersion: number) {
  const masked = useRef(new Set<number>())
  const tries = useRef(0)
  const side = useRef<'left' | 'right'>('left')
  const lat = open?.lat, lon = open?.lon
  useEffect(() => { tries.current = 0 }, [lat, lon])
  useEffect(() => {
    let frame = 0
    const hits = (layer: string, zones: Box[]) => {
      if (!map.getLayer(layer)) return []
      return zones.flatMap(z => map.queryRenderedFeatures(z as [PointLike, PointLike], { layers: [layer] }))
    }
    function check(settled: boolean) {
      frame = 0
      const container = map.getContainer()
      const zones = labelZones(container)
      const now = new Set(hits(LAYER.name, zones).map(f => Number(f.id ?? f.properties?.key)))
      for (const id of masked.current) if (!now.has(id)) map.setFeatureState({ source: OFFICE_SOURCE, id }, { masked: false })
      for (const id of now) if (!masked.current.has(id)) map.setFeatureState({ source: OFFICE_SOURCE, id }, { masked: true })
      masked.current = now
      if (lat === undefined || lon === undefined || !settled) return
      // The open office's name: toward the side with more room, then clear of every zone.
      const at = map.project([lon, lat])
      const want = at.x > container.clientWidth / 2 ? 'right' : 'left'
      if (want !== side.current && map.getLayer(LAYER.selectedName)) {
        side.current = want
        map.setLayoutProperty(LAYER.selectedName, 'text-variable-anchor-offset', anchorOffsets(OPEN_RADIUS, want))
        return
      }
      const hit = zones.find(z => hits(LAYER.selectedName, [z]).length)
      if (!hit || tries.current >= 4) return
      tries.current++
      // Move the office away from the zone it meets, along the zone's short side.
      const [[x0, y0], [x1, y1]] = hit
      const tall = y1 - y0 > x1 - x0
      const away = tall ? Math.sign(at.x - (x0 + x1) / 2) || 1 : Math.sign(at.y - (y0 + y1) / 2) || 1
      const step = tall ? [90 * away, 0] : [0, 60 * away]
      map.panBy([-step[0], -step[1]], { duration: stillCamera() ? 0 : 250 })
    }
    const move = () => { if (!frame) frame = requestAnimationFrame(() => check(false)) }
    const idle = () => { cancelAnimationFrame(frame); check(true) }
    map.on('move', move)
    map.on('idle', idle)
    return () => { cancelAnimationFrame(frame); map.off('move', move); map.off('idle', idle) }
  }, [map, lat, lon, styleVersion])
  // A new style starts with no feature state and the first side.
  useEffect(() => { masked.current = new Set(); side.current = 'left' }, [styleVersion])
}
