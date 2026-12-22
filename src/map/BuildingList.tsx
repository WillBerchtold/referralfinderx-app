import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { building, type Candidate } from './directory'
import { PlanAnswers } from './OfficeCard'
import type { Group } from './markers'
import { popPlace } from './placement'
import { useAnchor } from './useAnchor'

/**
 * A shared building's offices, listed at its marker and moving with it.
 * Escape or a press outside closes it; focus goes back to the map.
 */
export function BuildingList({ map, group, plans, foot, inset, onClose, onOpen, onHover }: {
  map: MapLibreMap
  group: Group
  /** The plans the search is filtered by. */
  plans: readonly string[]
  foot: number
  inset: number
  onClose: () => void
  onOpen: (rows: Candidate[], trigger: HTMLElement) => void
  onHover: (id: number | null) => void
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  // Placed once, when it opens: above or below its marker, then carried with it.
  const [place] = useState(() => {
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const at = map.project([group.point.lon, group.point.lat])
    const p = popPlace(at, width, height, foot, inset)
    return { ...p, dx: p.left - at.x, dy: p.top - at.y }
  })
  useAnchor(map, group.point, element, { dx: place.dx, dy: place.dy })
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    if (!element) return undefined
    element.querySelector('button')?.focus({ preventScroll: true })
    function outside(e: Event) {
      if (!element?.contains(e.target as Node)) close.current()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [element])
  const where = building(group.rows[0])
  return <div ref={setElement} className="mx-pop mx-float" role="dialog" aria-label={group.rows.length + ' offices at ' + (where || 'one point')}
    style={{ maxHeight: place.maxHeight }} data-below={place.below ? '' : undefined}
    onKeyDown={e => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
      map.getCanvas().focus({ preventScroll: true })
    }}>
    {where && <p>{where}</p>}
    {group.rows.map(row => <button key={row.office.id} onClick={() => { onClose(); onOpen([row], map.getCanvas()) }}
      onMouseEnter={() => onHover(row.office.id)} onMouseLeave={() => onHover(null)}>
      <span className={'mx-letter' + (row.letter ? '' : ' mx-dot')}>{row.letter}</span>
      <span><b>{row.office.provider_name}</b><small>{row.office.specialty}</small><PlanAnswers office={row.office} plans={plans} /></span>
    </button>)}
  </div>
}
