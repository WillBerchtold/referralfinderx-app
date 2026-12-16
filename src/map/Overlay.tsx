import { Fragment, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { FilterSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { type Candidate, type Position, building } from './directory'
import { CITY_FONT, DENSE, NAME_FONT, clear, layout, linesOver, zoomStep, namePlace, type Box, type Label, type XY } from './placement'
import { Icon } from './Icon'
import { frame, stillCamera, type ViewBounds } from './view'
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
  /** On a phone: the map fills the page, with its zoom buttons. */
  expanded?: boolean
  onExpand?: (expanded: boolean) => void
}

function position({ x, y }: XY) {
  return { left: Math.round(x), top: Math.round(y) }
}

function measure(value: string, font = NAME_FONT) {
  const context = measureContext ??= document.createElement('canvas').getContext('2d')
  if (!context) return value.length * (font === CITY_FONT ? 9.5 : 7)
  context.font = font
  return context.measureText(value).width
}
let measureContext: CanvasRenderingContext2D | null

/**
 * The base map's names that give way to the markers and office names
 * (style.ts draws them): each layer's kinds, its text size as
 * [zoom, size, zoom, size], and a rough width per letter for its font.
 */
const GIVE_WAY: { layer: string; source: string; kinds: string[]; extra: unknown[]; size: number[]; wide: number; minzoom: number }[] = [
  { layer: 'hood', source: 'places', kinds: ['neighbourhood', 'macrohood'], extra: [], size: [12, 10, 15, 13], wide: .8, minzoom: 11.8 },
  { layer: 'town', source: 'places', kinds: ['locality'], extra: [['<=', ['get', 'min_zoom'], 10]], size: [8, 11, 13, 16], wide: .58, minzoom: 7 },
  { layer: 'green-label', source: 'pois', kinds: ['park', 'cemetery', 'zoo'], extra: [], size: [13, 12, 16, 12], wide: .58, minzoom: 13.6 },
  { layer: 'campus', source: 'pois', kinds: ['college', 'university', 'hospital'], extra: [], size: [13, 12, 16, 14], wide: .58, minzoom: 13.2 },
]

function coordinate(map: MapLibreMap, x: number, y: number) {
  const { lat, lng } = map.unproject([x, y])
  return { lat, lon: lng }
}

export default function Overlay({ map, scene, fitKey, styleVersion = 0 }: { map: MapLibreMap; scene: Scene; fitKey: string; styleVersion?: number }) {
  const [menu, setMenu] = useState<'layers' | 'origin' | null>(null)
  const [city, setCity] = useState<Position & { name: string }>()
  const [names, setNames] = useState(true)
  const [rings, setRings] = useState<boolean | null>(null)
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
      frame(map, latest.current, false, outlineBounds.current, true)
    } else if (prior.current) {
      if (latest.current.rows.length) map.easeTo({ ...prior.current, duration: stillCamera() ? 0 : 450 })
      prior.current = null
    } else frame(map, latest.current, false, outlineBounds.current)
  }, [map, fitKey, openId, scene.street, showingSuites, outline, radius])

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
  // Rings are off while a border is drawn (every row has its miles); the layers menu turns them on.
  const ringsOn = rings ?? !outline
  const guides = ringsOn && !radius && !scene.capped && zoom >= 9.2 && zoom < 15.2 ? [unit, 2 * unit] : []
  const scale = [500, 200, 100, 50, 20, 10, 5, 2, 1, .5, .25, ...[1000, 500, 250, 200, 100, 50, 25].map(ft => ft / 5280)].find(m => m * ppm < 94) ?? .01
  const obstacles: Box[] = []
  for (const el of controls?.querySelectorAll('.float, .mx-scale') ?? []) {
    const b = el.getBoundingClientRect()
    if (b.width) obstacles.push({ x: b.left - start + b.width / 2, y: b.top - top + b.height / 2, width: b.width + 14, height: b.height + 12 })
  }
  obstacles.push({ x: width - 94, y: height - 12, width: 188, height: 24 })
  obstacles.push(...linesOver(container))
  const inView = ({ x, y }: XY, margin = 0) => x >= -margin && x <= width + margin && y >= -margin && y <= height + margin
  const placed = rows.filter(row => row.point)
  const dense = placed.filter(row => inView(project(row.point!))).length > DENSE
  const step = zoomStep(zoom)
  const named = city && city.name === scene.town ? city : undefined
  const { markers, city: cityBox } = useMemo(() => layout({ rows: placed, zoom: step, selected: selected?.office.id, hot: scene.hot,
    names, dense, origin, city: named, measure }),
  // Decided per zoom step: panning alone never changes it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, step, selected, scene.hot, names, dense, origin, named])
  const townAt = named && cityBox && project(named)
  const town = townAt && { x: townAt.x + cityBox.dx, y: townAt.y + cityBox.dy }
  const displayed = town && clear({ ...town, width: cityBox.width, height: cityBox.height }, width, height, obstacles) ? named.name : undefined
  // Neighborhood and town names give way to the markers, the office names and
  // the searched town's own name: a basemap name over any of them is hidden.
  const nameAt = (label: Label, at: XY) => namePlace(label, at, width)
  const drawn: Box[] = []
  for (const m of markers) {
    const at = project(m.point)
    drawn.push({ ...at, width: m.size + 6, height: m.size + 6 })
    if (m.label) drawn.push({ ...nameAt(m.label, at), width: m.label.width, height: m.label.height })
  }
  if (displayed && town) drawn.push({ ...town, width: cityBox.width, height: cityBox.height })
  // The selected office's miles, on the line to it, where they cover no marker or name.
  const reach = home && target && selected && Number.isFinite(selected.distance) && Math.hypot(target.x - home.x, target.y - home.y) > 90
    ? [.5, .4, .6, .3, .7].map(t => ({ x: home.x + (target.x - home.x) * t, y: home.y + (target.y - home.y) * t }))
      .find(p => clear({ ...p, width: 44, height: 18 }, width, height, [...obstacles, ...drawn])) : undefined
  const latestDrawn = useRef(drawn)
  useLayoutEffect(() => { latestDrawn.current = drawn })
  const hiddenKey = useRef('')
  useEffect(() => {
    hiddenKey.current = ''
    function sync() {
      if (!GIVE_WAY.every(g => map.getLayer(g.layer))) return
      const z = map.getZoom()
      const hidden = GIVE_WAY.map(g => new Set<string>(g.layer === 'town' ? [displayed ?? ''] : []))
      GIVE_WAY.forEach((g, i) => {
        if (z < g.minzoom) return
        const size = Math.min(g.size[3], Math.max(g.size[1], g.size[1] + (z - g.size[0]) * (g.size[3] - g.size[1]) / (g.size[2] - g.size[0])))
        for (const f of map.querySourceFeatures('basemap', { sourceLayer: g.source })) {
          const name = f.properties?.name
          if (typeof name !== 'string' || f.geometry.type !== 'Point' || !g.kinds.includes(f.properties?.kind)) continue
          const [lon, lat] = f.geometry.coordinates
          const box = { ...map.project([lon, lat]), width: name.length * size * g.wide, height: size * 1.3 }
          if (latestDrawn.current.some(d => Math.abs(d.x - box.x) * 2 < d.width + box.width && Math.abs(d.y - box.y) * 2 < d.height + box.height)) {
            hidden[i].add(name)
          }
        }
      })
      const key = hidden.map(h => [...h].sort().join('|')).join('#')
      if (key === hiddenKey.current) return
      hiddenKey.current = key
      GIVE_WAY.forEach((g, i) => map.setFilter(g.layer, ['all', ['in', ['get', 'kind'], ['literal', g.kinds]], ...g.extra, ['has', 'name'],
        ['!', ['in', ['get', 'name'], ['literal', [...hidden[i]]]]]] as FilterSpecification))
    }
    const reset = () => { hiddenKey.current = '' }
    sync()
    map.on('idle', sync)
    map.on('style.load', reset)
    return () => { map.off('idle', sync); map.off('style.load', reset) }
  }, [map, displayed, markers, step])

  // A shared building's list, open at its marker.
  const [stack, setStack] = useState<number | null>(null)
  const listed = markers.find(m => m.key === stack && m.rows.length > 1)
  const pop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!listed) return undefined
    pop.current?.querySelector('button')?.focus({ preventScroll: true })
    function close(e: Event) {
      if (!pop.current?.contains(e.target as Node)) setStack(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [listed])

  function zoomBy(delta: number, x = centerX, y = height / 2) {
    map.easeTo({ center: map.unproject([x, y]), zoom: zoom + delta, duration: stillCamera() ? 0 : 250 })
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
        {scene.onExpand && <button className="float icon mx-expand" aria-label={scene.expanded ? 'Shrink map' : 'Expand map'}
          aria-pressed={!!scene.expanded} onClick={() => scene.onExpand!(!scene.expanded)}><Icon name={scene.expanded ? 'shrink' : 'expand'} /></button>}
        <div className="float mx-zoom">
          <button className="icon" aria-label="Zoom in" onClick={() => zoomBy(1)}><Icon name="plus" /></button>
          <button className="icon mx-minus" aria-label="Zoom out" onClick={() => zoomBy(-1)}><Icon name="minus" /></button>
        </div>
        <button className="float icon mx-fit" aria-label="Fit results" disabled={!rows.some(row => row.point)} onClick={() => frame(map, scene, true, outlineBounds.current, true)}><Icon name="fit" /></button>
      </div>
      {menu && <div className={'mx-menu float ' + menu}>
        {menu === 'layers' ? <>
          <button aria-pressed={names} onClick={() => setNames(!names)}>Office names {names && <Icon name="check" />}</button>
          <button aria-pressed={ringsOn} onClick={() => setRings(!ringsOn)}>Distance rings {ringsOn && <Icon name="check" />}</button>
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
        {radius && <>
          <path className="dim" fillRule="evenodd" d={`M-10 -10H${width + 10}V${height + 10}H-10Z M${home.x - radius * ppm} ${home.y}a${radius * ppm} ${radius * ppm} 0 1 0 ${2 * radius * ppm} 0a${radius * ppm} ${radius * ppm} 0 1 0 ${-2 * radius * ppm} 0Z`} />
          <circle className="picked" cx={home.x} cy={home.y} r={radius * ppm} />
        </>}
        {guides.map(r => <circle key={r} className="guide" cx={home.x} cy={home.y} r={r * ppm} />)}
        {target && <line className="reach" x1={home.x} y1={home.y} x2={target.x} y2={target.y} />}
      </>}
    </svg>
    <div className="mx-markers">
      {displayed && town && <span className="city" style={position(town)}>{displayed}</span>}
      {home && inView(home) &&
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
      {home && !scene.capped && (radius ? [radius] : guides).map(r => {
        const at = { x: home.x, y: home.y - r * ppm }
        return clear({ ...at, width: 40, height: 20 }, width, height, obstacles) &&
          <button key={r} className="mile" style={position(at)} aria-pressed={radius === r}
            aria-label={'Within ' + r + ' mi'} onClick={() => scene.onRadius(r)}>{r} mi</button>
      })}
      {reach && <span className="reach" style={position(reach)}>{selected!.distance.toFixed(1)} mi</span>}
      {markers.map(m => {
        const at = project(m.point)
        if (!inView(at, 30)) return null
        const first = m.rows[0]
        const { office, distance } = first
        const title = m.rows.map(r => r.office.provider_name).join(', ')
        const label = m.kind === 'count' ? m.rows.length + ' offices here. Zoom in' : m.rows.length > 1
          ? m.rows.length + ' offices at ' + (building(first) || 'one point') + ': ' + title
          : (first.letter ? first.letter + ', ' : '') + office.provider_name + (Number.isFinite(distance) ? ', ' + distance.toFixed(1) + ' miles' : '')
        const name = m.label && nameAt(m.label, at)
        const shown = name && m.label && listed !== m && (m.label.plate || clear({ ...name, width: m.label.width, height: m.label.height }, width, height, obstacles))
        return <Fragment key={m.key}>
          <button tabIndex={-1} title={title} aria-label={label} data-pin={m.key} aria-expanded={m.rows.length > 1 && m.kind !== 'count' ? listed === m : undefined}
            className={['pin', m.kind, m.active && 'sel', m.hot && 'hot'].filter(Boolean).join(' ')}
            style={{ ...position(at), width: m.size, height: m.size }}
            onMouseEnter={() => m.kind !== 'count' && onHover(m.key)} onMouseLeave={() => onHover(null)}
            onClick={e => {
              if (m.kind === 'count') zoomBy(2, at.x, at.y)
              else if (m.rows.length > 1) setStack(listed === m ? null : m.key)
              else onOpen([first], e.currentTarget)
            }}>
            {m.kind === 'count' ? (m.rows.length < 1000 ? m.rows.length : (m.rows.length / 1000).toFixed(1) + 'k')
              : m.kind === 'badge' && m.letter}
            {m.kind === 'badge' && m.rows.length > 1 && <i>{m.rows.length}</i>}
          </button>
          {shown && <span className={'mx-name' + (m.label!.plate ? ' plate' : '')} aria-hidden="true"
            style={{ ...position(name), width: m.label!.width, height: m.label!.height }}>{m.label!.lines.map(l => <span key={l}>{l}</span>)}</span>}
        </Fragment>
      })}
      {listed && (() => {
        const at = project(listed.point), half = Math.min(160, (width - 20) / 2)
        return <div ref={pop} className="mx-pop float" role="dialog" aria-label={listed.rows.length + ' offices at ' + (building(listed.rows[0]) || 'one point')}
          style={{ left: Math.round(Math.max(half + 10, Math.min(at.x, width - half - (width > 600 ? 70 : 10)))), top: Math.round(at.y) }}
          data-below={at.y < 220 ? '' : undefined}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setStack(null) } }}>
          <p>{building(listed.rows[0])}</p>
          {listed.rows.map(row => <button key={row.office.id} data-pin={listed.key} onClick={e => { setStack(null); onOpen([row], e.currentTarget) }}
            onMouseEnter={() => onHover(row.office.id)} onMouseLeave={() => onHover(null)}>
            <span className={'letter' + (row.letter ? '' : ' dot')}>{row.letter}</span>
            <span><b>{row.office.provider_name}</b><small>{row.office.specialty}</small></span>
          </button>)}
        </div>
      })()}
    </div>
  </>
}
