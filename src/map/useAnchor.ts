import { useLayoutEffect } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Position } from './directory'

/**
 * Keeps a DOM element on a point of the map: its transform is set from the
 * map's own move events, in the frame the map draws, so it never trails the
 * map and React does not render on every frame. `dx`, `dy` move it off the
 * point in pixels. With `hideOutside`, it is hidden while its point is out
 * of view (by that many pixels of margin).
 */
export function useAnchor(map: MapLibreMap, at: Position | null | undefined, element: HTMLElement | null,
  { dx = 0, dy = 0, hideOutside }: { dx?: number; dy?: number; hideOutside?: number } = {}) {
  const lat = at?.lat, lon = at?.lon
  useLayoutEffect(() => {
    if (!element || lat === undefined || lon === undefined) return undefined
    const place = () => {
      const { x, y } = map.project([lon, lat])
      // oxlint-disable-next-line react/immutability -- the element is the DOM node this hook places; writing its style is the point
      element.style.transform = `translate(${Math.round(x + dx)}px, ${Math.round(y + dy)}px)`
      if (hideOutside !== undefined) {
        const box = map.getContainer()
        const out = x < -hideOutside || y < -hideOutside || x > box.clientWidth + hideOutside || y > box.clientHeight + hideOutside
        element.style.visibility = out ? 'hidden' : ''
      }
    }
    place()
    map.on('move', place)
    map.on('resize', place)
    return () => { map.off('move', place); map.off('resize', place) }
  }, [map, element, lat, lon, dx, dy, hideOutside])
}
