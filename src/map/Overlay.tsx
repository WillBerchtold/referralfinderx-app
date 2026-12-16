import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type Candidate, type Position, building } from './directory'
import { place, type Box, type XY } from './placement'
import { Icon } from './Icon'
import { frame, type ViewBounds } from './view'
import { useOutline } from './useOutline'

export interface Scene {
  town: string
  /** The towns and counties the search is filtered by: their borders are drawn and framed (outlines.ts). */
  outlines?: readonly string[]
  pending: boolean
  rows: Candidate[]
  selected?: Candidate
  suites?: Candidate[]
  street: boolean
  custom: boolean
  /** Said when distances start from the middle of the results. */
  note?: string
  /** The page holds only part of the matches: no rings to pick, no map-area search. */
  capped?: boolean
  origin: Position | null
  from: string
  radius: number | null
  hot: number | null
  onArea: (area: ViewBounds) => void
  onRadius: (miles: number) => void
  onHover: (id: number | null) => void
  onOpen: (rows: Candidate[], trigger: HTMLElement) => void
  onMove: (point: Position | null, preview: boolean) => void
}

function position({ x, y }: XY) {
  return { left: Math.round(x), top: Math.round(y) }
}

function measure(value: string) {
  const context = measureContext ??= document.createElement('canvas').getContext('2d')
  if (!context) return value.length * 8
  context.font = '600 13px "Familjen Grotesk", sans-serif'
  return context.measureText(value).width
}
let measureContext: CanvasRenderingContext2D | null

function coordinate(map: MapLibreMap, x: number, y: number) {
  const { lat, lng } = map.unproject([x, y])
  return { lat, lon: lng }
}

export default function Overlay({ map, scene, fitKey, styleVersion = 0 }: { map: MapLibreMap; scene: Scene; fitKey: string; styleVersion?: number }) {
  const [menu, setMenu] = useState<'layers' | 'origin' | null>(null)
  const [city, setCity] = useState<Position & { name: string }>()
  const [names, setNames] = useState(true)
  const [rings, setRings] = useState(true)
  const [, refresh] = useReducer(n => n + 1, 0)
  const prior = useRef<{ center: [number, number]; zoom: number } | null>(null)
  const latest = useRef(scene)
  const [controls, setControls] = useState<HTMLDivElement | null>(null)
  const drag = useRef<number | null>(null)
  const { rows, selected, origin, radius, onHover, onOpen, onMove } = scene
  const showingSuites = !!scene.suites
  const openId = selected?.office.id ?? scene.suites?.[0]?.office.id
  const container = map.getContainer()
  const { width, height, top, left: start } = container.getBoundingClientRect()
  const small = width < 480
  const centerX = width / 2
  const zoom = map.getZoom()

  // The searched towns' and counties' borders, framed with the offices.
  const outline = useOutline(map, scene.outlines ?? [], styleVersion)
  const outlineBounds = useRef<ViewBounds | null>(null)
  useLayoutEffect(() => { outlineBounds.current = outline })

  useLayoutEffect(() => { latest.current = scene })
  useLayoutEffect(() => {
    map.on('move', refresh)
    const resize = new ResizeObserver(() => {
      map.resize()
      if (!latest.current.pending) frame(map, latest.current, false, outlineBounds.current)
      refresh()
    })
    resize.observe(container)
    return () => { resize.disconnect(); map.off('move', refresh) }
  }, [map, container])

  useLayoutEffect(() => {
    map.resize()
    if (openId !== undefined) {
      prior.current ??= { center: map.getCenter().toArray(), zoom: map.getZoom() }
      frame(map, latest.current, false, outlineBounds.current)
    } else if (prior.current) {
      if (latest.current.rows.length) map.jumpTo(prior.current)
      prior.current = null
    } else frame(map, latest.current, false, outlineBounds.current)
  }, [map, fitKey, openId, scene.street, showingSuites, outline])

  useEffect(() => {
    if (!menu) return
    function close(e: Event) {
      if (!controls?.contains(e.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu, controls])

  // Reserve the searched locality alongside the other projected labels.
  // Suppress only the tile label that has a visible replacement.
  useEffect(() => {
    function locate() {
      if (!scene.town || !map.isStyleLoaded()) return
      const feature = map.querySourceFeatures('basemap', { sourceLayer: 'places',
        filter: ['all', ['==', ['get', 'kind'], 'locality'], ['==', ['get', 'name'], scene.town]] })[0]
      if (feature?.geometry.type !== 'Point') return
      const [lon, lat] = feature.geometry.coordinates
      setCity(current => current?.name === scene.town && current.lon === lon && current.lat === lat
        ? current : { name: scene.town, lon, lat })
    }
    map.on('idle', locate)
    locate()
    return () => { map.off('idle', locate) }
  }, [map, scene.town])

  const project = (p: Position) => map.project([p.lon, p.lat])
  const home = origin && project(origin)
  const target = selected?.point && project(selected.point)
  const ppm = 512 * 2 ** zoom / (24901.46 * Math.cos((origin?.lat ?? map.getCenter().lat) * Math.PI / 180))
  const unit = ppm > 350 ? .5 : ppm < (small ? 44 : 66) ? 2 : 1
  const guides = rings && !scene.capped && zoom >= 9.2 && zoom < 15.2
    ? Array.from({ length: small ? 2 : 4 }, (_, i) => (i + 1) * unit) : []
  const scale = [500, 200, 100, 50, 20, 10, 5, 2, 1, .5, .25, ...[1000, 500, 250, 200, 100, 50, 25].map(ft => ft / 5280)].find(m => m * ppm < 94) ?? .01
  const obstacles: Box[] = []
  for (const el of controls?.querySelectorAll('.float, .mx-scale') ?? []) {
    const b = el.getBoundingClientRect()
    if (b.width) obstacles.push({ x: b.left - start + b.width / 2, y: b.top - top + b.height / 2, width: b.width + 14, height: b.height + 12 })
  }
  obstacles.push({ x: width - 94, y: height - 12, width: 188, height: 24 })
  const unplaced = container.parentElement?.querySelector('.mapx-unplaced')?.getBoundingClientRect()
  if (unplaced) obstacles.push({ x: unplaced.left - start + unplaced.width / 2, y: unplaced.top - top + unplaced.height / 2,
    width: unplaced.width + 10, height: unplaced.height + 10 })
  const visible = rows.flatMap(row => {
    if (!row.point) return []
    const { x, y } = project(row.point)
    return x >= 0 && x <= width && y >= 0 && y <= height ? [{ x, y, row }] : []
  }).sort((a, b) => Number(b.row === selected) - Number(a.row === selected) || a.row.distance - b.row.distance)
  const { pins, labels, town } = place({
    city: city && city.name === scene.town ? { ...project(city), name: city.name } : undefined, width, height, left: 0, zoom, origin: home ?? undefined, visible, obstacles,
    radii: guides, ppm, selected: selected?.office.id, names, measure })
  const displayed = town && city?.name
  useEffect(() => {
    function sync() {
      if (!map.getLayer('town')) return
      map.setFilter('town', ['all', ['==', ['get', 'kind'], 'locality'], ['<=', ['get', 'min_zoom'], 10],
        ['has', 'name'], ['!=', ['get', 'name'], displayed ?? '']])
    }
    sync()
    map.on('style.load', sync)
    return () => { map.off('style.load', sync) }
  }, [map, displayed])

  function zoomBy(delta: number, x = centerX, y = height / 2) {
    map.easeTo({ center: map.unproject([x, y]), zoom: zoom + delta, duration: 250 })
  }
  function area() {
    const sw = map.unproject([0, height]), ne = map.unproject([width, 0])
    scene.onArea([[sw.lng, sw.lat], [ne.lng, ne.lat]])
    setMenu(null)
  }
  function pointer(e: React.PointerEvent) {
    return coordinate(map, Math.min(width - 12, Math.max(12, e.clientX - start)),
      Math.min(height - 12, Math.max(12, e.clientY - top)))
  }
  return <>
    <div className="mx-controls" ref={setControls} onKeyDown={e => {
      if (e.key === 'Escape' && menu) { e.stopPropagation(); setMenu(null) }
    }}>
      <button className="float mx-from" title={scene.note} aria-label={origin ? 'From ' + scene.from : 'Set starting point'} aria-expanded={menu === 'origin'} onClick={() => setMenu(menu === 'origin' ? null : 'origin')}>
        <Icon name="origin" />{origin ? <><span>From</span>{scene.from}</> : 'Set starting point'}<Icon name="down" size={14} />
      </button>
      <div className="mx-tools">
        <button className="float icon" aria-label="Map layers" aria-expanded={menu === 'layers'} onClick={() => setMenu(menu === 'layers' ? null : 'layers')}><Icon name="layers" /></button>
        <div className="float">
          <button className="icon" aria-label="Zoom in" onClick={() => zoomBy(1)}><Icon name="plus" /></button>
          <button className="icon mx-minus" aria-label="Zoom out" onClick={() => zoomBy(-1)}><Icon name="minus" /></button>
        </div>
        <button className="float icon" aria-label="Fit results" disabled={!rows.some(row => row.point)} onClick={() => frame(map, scene, true, outlineBounds.current)}><Icon name="fit" /></button>
      </div>
      {menu && <div className={'mx-menu float ' + menu}>
        {menu === 'layers' ? <>
          <button aria-pressed={names} onClick={() => setNames(!names)}>Office names {names && <Icon name="check" />}</button>
          <button aria-pressed={rings} onClick={() => setRings(!rings)}>Distance rings {rings && <Icon name="check" />}</button>
          {!scene.capped && <button onClick={area}>Search this map area</button>}
        </> : <>
          <p>{scene.note ?? 'Distances are straight-line miles.'}{origin && ' Drag the dot or use its arrow keys.'}</p>
          <button onClick={() => { onMove(coordinate(map, centerX, height / 2), false); setMenu(null) }}>Use map center</button>
          {scene.custom && <button onClick={() => { onMove(null, false); setMenu(null) }}>Reset starting point</button>}
        </>}
      </div>}
      <div className="mx-scale" style={{ width: scale * ppm }}>{scale < .25 ? Math.round(scale * 5280) + ' ft' : scale + ' mi'}</div>
    </div>
    <svg className="mx-rings" width="100%" height="100%" aria-hidden="true">
      {home && <>
        {radius && <circle cx={home.x} cy={home.y} r={radius * ppm} fill="var(--ring)" fillOpacity=".075" stroke="var(--ring)" strokeWidth="2.2" />}
        {guides.map(r => <circle key={r} cx={home.x} cy={home.y} r={r * ppm} fill="none" stroke="var(--ring)" strokeWidth="1.7" strokeDasharray="6 5" />)}
        {target && ['var(--paper)', 'var(--ring)'].map((color, i) =>
          <line key={color} x1={home.x} y1={home.y} x2={target.x} y2={target.y} stroke={color} strokeWidth={i ? 3 : 6} />)}
      </>}
      {pins.map(p => Math.hypot(p.u - p.x, p.v - p.y) > 3 && <g key={p.rows[0].office.id}>
        <line x1={p.x} y1={p.y} x2={p.u} y2={p.v} stroke="var(--pin)" strokeWidth="1.8" />
        <circle cx={p.x} cy={p.y} r="4.5" fill="var(--pin)" stroke="var(--paper)" strokeWidth="2" />
      </g>)}
    </svg>
    <div className="mx-markers">
      {town && <span className="city" style={position(town)}>{displayed}</span>}
      {home && ((home.x > 0 && home.x < width && home.y > 0 && home.y < height)) &&
        <button className="home" aria-label="Move starting point with arrow keys" style={position(home)}
          onPointerDown={e => { drag.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (drag.current === e.pointerId) onMove(pointer(e), true) }}
          onPointerCancel={() => { drag.current = null; onMove(null, true) }}
          onPointerUp={e => { if (drag.current === e.pointerId) { drag.current = null; onMove(pointer(e), false) } }}
          onKeyDown={e => {
            const directions: Record<string, number[]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
            const delta = directions[e.key]
            if (!delta) return
            e.preventDefault()
            e.stopPropagation()
            onMove(coordinate(map, home.x + delta[0], home.y + delta[1]), false)
          }} />}
      {!scene.capped && labels.map(label => <button key={label.radius} className="mile" style={position(label)} aria-pressed={radius === label.radius}
        aria-label={'Within ' + label.radius + ' mi'} onClick={() => scene.onRadius(label.radius)}>{label.radius} mi</button>)}
      {pins.map(p => {
        const { office, letter, distance } = p.rows[0]
        const hot = p.rows.some(r => r.office.id === scene.hot)
        const title = p.rows.map(r => r.office.provider_name).join(', ')
        const label = p.stack ? p.rows.length + ' suites at ' + building(p.rows[0]) + ', ' + title : p.cluster ? p.rows.length + ' offices, ' + title :
          letter + ', ' + office.provider_name + (Number.isFinite(distance) ? ', ' + distance.toFixed(1) + ' miles' : '')
        return <button key={office.id} title={title} aria-label={label} data-pin={office.id}
          className={['pin', p.active && 'sel', p.cluster && 'count', p.stack && 'stack', p.bare && 'bare', hot && 'hot'].filter(Boolean).join(' ')}
          style={position({ x: p.u, y: p.v })}
          onMouseEnter={() => onHover(office.id)} onMouseLeave={() => onHover(null)}
          onFocus={() => onHover(office.id)} onBlur={() => onHover(null)}
          onClick={e => {
            if (p.cluster && zoom < 17.9) zoomBy(zoom < 11 ? 3 : 1.8, p.x, p.y)
            else onOpen(p.active ? [p.rows[0]] : p.rows, e.currentTarget)
          }}>
          {!p.bare && <span className="letter">{p.stack && <Icon name="group" size={15} />}{p.cluster ? p.rows.length + ' offices' : p.stack ? p.rows.length : letter}</span>}
          {p.tag && <em>{p.tag}</em>}
        </button>
      })}
    </div>
  </>
}
