import { useRef, useState } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Position } from './directory'
import { ringTop } from './markers'
import { useAnchor } from './useAnchor'

function coordinate(map: MapLibreMap, x: number, y: number): Position {
  const { lat, lng } = map.unproject([x, y])
  return { lat, lon: lng }
}

/**
 * The starting point: dragged with a finger or the mouse, moved with the
 * arrow keys. A drag previews the new distances; letting go sets it.
 */
export function OriginHandle({ map, origin, onMove }: { map: MapLibreMap; origin: Position; onMove: (point: Position | null, preview: boolean) => void }) {
  const [element, setElement] = useState<HTMLButtonElement | null>(null)
  const drag = useRef<number | null>(null)
  useAnchor(map, origin, element, { hideOutside: 0 })
  function pointer(e: React.PointerEvent) {
    const box = map.getContainer().getBoundingClientRect()
    return coordinate(map, Math.min(box.width - 12, Math.max(12, e.clientX - box.left)), Math.min(box.height - 12, Math.max(12, e.clientY - box.top)))
  }
  return <button ref={setElement} className="mx-origin" aria-label="Move starting point with arrow keys"
    onPointerDown={e => { drag.current = e.pointerId; e.currentTarget.setPointerCapture?.(e.pointerId) }}
    onPointerMove={e => { if (drag.current === e.pointerId) onMove(pointer(e), true) }}
    onPointerCancel={() => { drag.current = null; onMove(null, true) }}
    onPointerUp={e => { if (drag.current === e.pointerId) { drag.current = null; onMove(pointer(e), false) } }}
    onKeyDown={e => {
      const directions: Record<string, number[]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
      const delta = directions[e.key]
      if (!delta) return
      e.preventDefault()
      e.stopPropagation()
      const at = map.project([origin.lon, origin.lat])
      onMove(coordinate(map, at.x + delta[0], at.y + delta[1]), false)
    }} />
}

/** A ring's miles, on the top of the ring: picks that radius. */
export function MileButton({ map, origin, miles, pressed, onRadius }: { map: MapLibreMap; origin: Position; miles: number; pressed: boolean; onRadius: (miles: number) => void }) {
  const [element, setElement] = useState<HTMLButtonElement | null>(null)
  useAnchor(map, ringTop(origin, miles), element, { hideOutside: -16 })
  return <button ref={setElement} className="mx-mile" aria-pressed={pressed} aria-label={'Within ' + miles + ' mi'}
    onClick={() => onRadius(miles)}>{miles} mi</button>
}
