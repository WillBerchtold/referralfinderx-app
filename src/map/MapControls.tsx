import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Position } from './directory'
import { Icon } from './Icon'
import { pixelsPerMile } from './view'

const SCALES = [500, 200, 100, 50, 20, 10, 5, 2, 1, .5, .25, ...[1000, 500, 250, 200, 100, 50, 25].map(ft => ft / 5280)]

/** The scale bar, redrawn from the map's own move events (never through React). */
function Scale({ map }: { map: MapLibreMap }) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const draw = () => {
      const el = bar.current
      if (!el) return
      const ppm = pixelsPerMile(map.getZoom(), map.getCenter().lat)
      const miles = SCALES.find(m => m * ppm < 94) ?? .01
      el.style.width = Math.round(miles * ppm) + 'px'
      el.textContent = miles < .25 ? Math.round(miles * 5280) + ' ft' : miles + ' mi'
    }
    draw()
    map.on('move', draw)
    return () => { map.off('move', draw) }
  }, [map])
  return <div className="mx-scale" ref={bar} />
}

export interface ControlsProps {
  map: MapLibreMap
  scope?: ReactNode
  origin: Position | null
  from: string
  note?: string
  custom: boolean
  capped?: boolean
  names: boolean
  rings: boolean
  canFit: boolean
  expanded?: boolean
  onExpand?: (expanded: boolean) => void
  onNames: (on: boolean) => void
  onRings: (on: boolean) => void
  onZoom: (delta: number) => void
  onFit: () => void
  onArea: () => void
  onCenter: () => void
  onReset: () => void
}

/** The controls over the map: the starting point, layers, expand, zoom, fit and the scale. */
export function MapControls(props: ControlsProps) {
  const { map, origin } = props
  const [menu, setMenu] = useState<'layers' | 'origin' | null>(null)
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return undefined
    function close(e: Event) {
      if (!holder.current?.contains(e.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])
  /** Closes the open menu and gives the focus back to its button. */
  function shut() {
    holder.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus()
    setMenu(null)
  }
  const done = (act: () => void) => () => { act(); shut() }
  return <div className="mx-controls" ref={holder} onKeyDown={e => {
    if (e.key === 'Escape' && menu) { e.stopPropagation(); shut() }
  }}>
    {props.scope}
    <button className="mx-float mx-from" title={props.note} aria-label={origin ? 'From ' + props.from : 'Set starting point'} aria-expanded={menu === 'origin'}
      onClick={() => setMenu(menu === 'origin' ? null : 'origin')}>
      <Icon name="origin" />{origin ? <><span>From</span>{props.from}</> : 'Set starting point'}<Icon name="down" size={14} />
    </button>
    {/* Right after its button, so the next Tab enters it. */}
    {menu === 'origin' && <div className="mx-menu mx-float mx-menu-origin">
      <p>{props.note ?? 'Distances are straight-line miles.'}{origin && ' Drag the dot or use its arrow keys.'}</p>
      <button onClick={done(props.onCenter)}>Use map center</button>
      {props.custom && <button onClick={done(props.onReset)}>Reset starting point</button>}
    </div>}
    <div className="mx-tools">
      <button className="mx-float mx-icon" aria-label="Map layers" aria-expanded={menu === 'layers'} onClick={() => setMenu(menu === 'layers' ? null : 'layers')}><Icon name="layers" /></button>
      {props.onExpand && <button className="mx-float mx-icon mx-expand" aria-label={props.expanded ? 'Shrink map' : 'Expand map'}
        aria-pressed={!!props.expanded} onClick={() => props.onExpand!(!props.expanded)}><Icon name={props.expanded ? 'shrink' : 'expand'} /></button>}
      <div className="mx-float mx-zoom">
        <button className="mx-icon" aria-label="Zoom in" onClick={() => props.onZoom(1)}><Icon name="plus" /></button>
        <button className="mx-icon mx-minus" aria-label="Zoom out" onClick={() => props.onZoom(-1)}><Icon name="minus" /></button>
      </div>
      <button className="mx-float mx-icon mx-fit" aria-label="Fit results" disabled={!props.canFit} onClick={props.onFit}><Icon name="fit" /></button>
    </div>
    {menu === 'layers' && <div className="mx-menu mx-float mx-menu-layers">
      <button aria-pressed={props.names} onClick={() => props.onNames(!props.names)}>Office names {props.names && <Icon name="check" />}</button>
      <button aria-pressed={props.rings} onClick={() => props.onRings(!props.rings)}>Distance rings {props.rings && <Icon name="check" />}</button>
      {!props.capped && <button onClick={done(props.onArea)}>Search this map area</button>}
    </div>}
    <Scale map={map} />
  </div>
}
