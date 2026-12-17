import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { ROOM_SOURCE, roomFor, roomImage } from './room'
import { type Candidate, type Position, building, formatted, intake, street, taking } from './directory'
import { CITY_FONT, DENSE, NAME_FONT, clear, layout, linesOver, zoomStep, namePlace, peekPlace, popPlace, type Box, type Label, type XY } from './placement'
import { Icon } from './Icon'
import { frame, stillCamera, type ViewBounds } from './view'
import { useOutline } from './useOutline'

export interface Scene {
  /** The full map page's All offices / Taking new patients switch, at the map's foot. */
  scope?: ReactNode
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
  /** The offices are spread so wide that distances mean little: the starting point is not drawn. */
  wide?: boolean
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
  /**
   * The offices with a lettered badge on the map at this zoom step (a shared
   * building's badge counts for all its offices): their rows show the letter,
   * the rest a plain dot. Told when the step or the results change, never
   * while panning or hovering.
   */
  onBadged?: (ids: ReadonlySet<number> | null) => void
  /** On a phone: the map fills the page, with its zoom buttons. */
  expanded?: boolean
  onExpand?: (expanded: boolean) => void
}

/** How long the mouse rests on a marker before its card shows, in milliseconds. */
const PEEK_WAIT = 90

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
  const { rows, selected, origin, radius, onHover, onOpen } = scene
  // A starting point dropped with a radius on: the view moves once to the new ring.
  const [dropped, setDropped] = useState(0)
  const onMove = (point: Position | null, preview: boolean) => {
    scene.onMove(point, preview)
    if (!preview && radius) setDropped(n => n + 1)
  }
  const showingSuites = !!scene.suites
  const openId = selected?.office.id ?? scene.suites?.[0]?.office.id
  const container = map.getContainer()
  const { width, height, top, left: start } = container.getBoundingClientRect()
  // The results panel floats over the map's left side; cards keep clear of it.
  const panel = container.closest('.mx')?.querySelector('.mx-results, .mx-card')?.getBoundingClientRect()
  const beneath = !!panel && panel.width > 0 && panel.top - top > height / 2
  const inset = panel && panel.width && !beneath && panel.left - start < 40 ? Math.round(panel.right - start) : 0
  // On narrow screens the results sit under the map, their top edge over its foot.
  const foot = beneath ? Math.max(30, Math.round(top + height - panel.top) + 8) : 30
  const small = width < 480
  const centerX = width / 2
  const zoom = map.getZoom()

  // The searched towns' and counties' borders, framed with the offices.
  const outline = useOutline(map, scene.outlines ?? [], styleVersion, zoomStep(zoom))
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
  }, [map, fitKey, openId, scene.street, showingSuites, outline, radius, dropped])

  useEffect(() => {
    if (!menu) return
    function close(e: Event) {
      if (!controls?.contains(e.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu, controls])

  // Pins slide under a still mouse while the map zooms or pans: that is not
  // pointing at them. Hover is ignored from the moment the map moves until the
  // mouse itself moves again with the map at rest.
  const still = useRef(false)
  useEffect(() => {
    const stop = () => { still.current = true }
    function moved(e: MouseEvent) {
      if (still.current && (e.movementX || e.movementY) && !map.isMoving?.()) still.current = false
    }
    map.on('movestart', stop)
    // In the capture phase: the pin's own handler then sees the mouse has moved.
    document.addEventListener('mousemove', moved, true)
    return () => { map.off('movestart', stop); document.removeEventListener('mousemove', moved, true) }
  }, [map])
  // The marker the mouse is on: its card shows beside it after a moment, and
  // at once when the mouse goes from one marker to the next.
  const [peek, setPeek] = useState<number | null>(null)
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const left = useRef(0)
  const aimed = useRef<number | null>(null)
  const unpoint = useCallback(() => {
    clearTimeout(wait.current)
    if (aimed.current !== null) left.current = Date.now()
    aimed.current = null
    setPeek(null)
    onHover(null)
  }, [onHover])
  function point(key: number) {
    if (still.current || aimed.current === key) return
    aimed.current = key
    onHover(key)
    clearTimeout(wait.current)
    wait.current = setTimeout(() => setPeek(key), Date.now() - left.current < 250 ? 0 : PEEK_WAIT)
  }
  useEffect(() => () => clearTimeout(wait.current), [])
  // A moving map takes the card away: its marker is leaving the mouse.
  useEffect(() => {
    const gone = () => { clearTimeout(wait.current); aimed.current = null; setPeek(null) }
    map.on('movestart', gone)
    return () => { map.off('movestart', gone) }
  }, [map])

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
  // Over a country-wide answer the page says distances mean little: no starting dot.
  const home = origin && !scene.wide && project(origin)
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
  const rail = container.closest('.mapx-stage')?.querySelector('.mapx-rail')?.getBoundingClientRect()
  if (rail && rail.width && rail.left <= start + 40 && rail.right > start) {
    obstacles.push({ x: (rail.left + rail.right) / 2 - start, y: rail.top + rail.height / 2 - top, width: rail.width + 16, height: rail.height + 16 })
  }
  obstacles.push(...linesOver(container))
  const inView = ({ x, y }: XY, margin = 0) => x >= -margin && x <= width + margin && y >= -margin && y <= height + margin
  const placed = rows.filter(row => row.point)
  const dense = placed.filter(row => inView(project(row.point!))).length > DENSE
  const step = zoomStep(zoom)
  const named = city && city.name === scene.town ? city : undefined
  const { markers, city: cityBox } = useMemo(() => layout({ rows: placed, zoom: step, selected: selected?.office.id,
    names, dense, origin, city: named, measure }),
  // Decided per zoom step: panning alone never changes it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, step, selected, names, dense, origin, named])
  // Which letters the map shows, as nobody hovers or opens anything.
  const badged = useMemo(() => new Set(layout({ rows: placed, zoom: step, names: false, dense, measure }).markers
    .filter(m => m.kind === 'badge').flatMap(m => m.rows.map(r => r.office.id))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, step, dense])
  const badgedKey = [...badged].join(',')
  const onBadged = useRef(scene.onBadged)
  useLayoutEffect(() => { onBadged.current = scene.onBadged })
  useLayoutEffect(() => { onBadged.current?.(badged) }, [badgedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => onBadged.current?.(null), [])
  // A shared building's list, open at its marker.
  const [stack, setStack] = useState<number | null>(null)
  const listed = markers.find(m => m.key === stack && m.rows.length > 1)
  const isHot = (m: (typeof markers)[number]) => m.kind !== 'count' && m.rows.some(r => r.office.id === scene.hot)
  // An office pointed at in the list while a count stands for it: a dot on its point.
  const inCount = scene.hot === null ? undefined : markers.find(m => m.kind === 'count' && m.rows.some(r => r.office.id === scene.hot))
    ?.rows.find(r => r.office.id === scene.hot)
  const townAt = named && cityBox && project(named)
  const town = townAt && { x: townAt.x + cityBox.dx, y: townAt.y + cityBox.dy }
  const displayed = town && clear({ ...town, width: cityBox.width, height: cityBox.height }, width, height, obstacles) ? named.name : undefined
  const nameAt = (label: Label, at: XY) => namePlace(label, at, width)
  const drawn: Box[] = []
  // Where each marker's tag shows: beside its point where it is clear of the
  // controls and lines over the map (the open office's always), else nowhere.
  const tags = new Map<number, XY>()
  for (const m of markers) {
    const at = project(m.point)
    drawn.push({ ...at, width: m.size + 6, height: m.size + 6 })
    if (!m.label || listed === m) continue
    const tag = nameAt(m.label, at)
    if (!m.label.plate && !clear({ ...tag, width: m.label.width, height: m.label.height }, width, height, obstacles)) continue
    tags.set(m.key, tag)
    drawn.push({ ...tag, width: m.label.width, height: m.label.height })
  }
  if (displayed && town) drawn.push({ ...town, width: cityBox.width, height: cityBox.height })
  // The selected office's miles, on the line to it, where they cover no marker or name.
  const reach = home && target && selected && Number.isFinite(selected.distance) && Math.hypot(target.x - home.x, target.y - home.y) > 90
    ? [.5, .4, .6, .3, .7].map(t => ({ x: home.x + (target.x - home.x) * t, y: home.y + (target.y - home.y) * t }))
      .find(p => clear({ ...p, width: 44, height: 18 }, width, height, [...obstacles, ...drawn])) : undefined
  // The base map's names give way to the markers and names exactly (room.ts):
  // the engine places them around invisible boxes where these are drawn.
  useEffect(() => {
    const add = (e: { id: string }) => {
      const image = roomImage(e.id)
      if (image && !map.hasImage(e.id)) map.addImage(e.id, image)
    }
    map.on('styleimagemissing', add)
    return () => { map.off('styleimagemissing', add) }
  }, [map])
  useEffect(() => {
    const source = map.getSource(ROOM_SOURCE) as GeoJSONSource | undefined
    source?.setData(roomFor(markers, displayed ? named : undefined, cityBox))
  }, [map, markers, displayed, named, cityBox, styleVersion])
  // The searched town's own name replaces the base map's.
  useEffect(() => {
    if (!map.getLayer('town')) return
    map.setFilter('town', ['all', ['in', ['get', 'kind'], ['literal', ['locality']]], ['<=', ['get', 'min_zoom'], 10],
      ['!=', ['get', 'name'], displayed ?? '']] as FilterSpecification)
  }, [map, displayed, styleVersion])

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
      {scene.scope}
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
      {markers.map(m => {
        const tag = tags.get(m.key)
        if (!tag) return null
        const at = project(m.point)
        return <line key={m.key} className={'leader' + (m.active || isHot(m) ? ' on' : '')} x1={at.x} y1={at.y} x2={tag.x} y2={tag.y} />
      })}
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
      {markers.map((m, i) => {
        const at = project(m.point)
        if (!inView(at, 30)) return null
        const first = m.rows[0]
        const { office, distance } = first
        const title = m.rows.map(r => r.office.provider_name).join(', ')
        const label = m.kind === 'count' ? m.rows.length + ' offices here. Zoom in' : m.rows.length > 1
          ? m.rows.length + ' offices at ' + (building(first) || 'one point') + ': ' + title
          : (first.letter ? first.letter + ', ' : '') + office.provider_name + (Number.isFinite(distance) ? ', ' + distance.toFixed(1) + ' miles' : '')
        const tag = tags.get(m.key)
        const stacked = m.kind === 'badge' && m.rows.length > 1
        return <Fragment key={m.key}>
          {tag && <span className={'mx-point' + (m.active || isHot(m) ? ' on' : '')} style={position(at)} aria-hidden="true" />}
          <button tabIndex={-1} aria-label={label} data-pin={m.key} aria-expanded={m.rows.length > 1 && m.kind !== 'count' ? listed === m : undefined}
            className={['pin', tag ? 'tag' : m.kind, stacked && 'stack', m.active && 'sel', isHot(m) && 'hot'].filter(Boolean).join(' ')}
            style={{ ...position(tag ?? at), ...(tag ? {} : { width: m.size, height: m.size }), zIndex: markers.length - i + (tag ? markers.length : 0) + (m.active || isHot(m) ? 2 * markers.length : 0) }}
            onMouseEnter={() => m.kind !== 'count' && point(m.key)} onMouseMove={() => m.kind !== 'count' && point(m.key)} onMouseLeave={unpoint}
            onClick={e => {
              clearTimeout(wait.current)
              setPeek(null)
              if (m.kind === 'count') zoomBy(2, at.x, at.y)
              else if (m.rows.length > 1) setStack(listed === m ? null : m.key)
              else onOpen([first], e.currentTarget)
            }}>
            {m.kind === 'count' ? (m.rows.length < 1000 ? m.rows.length : (m.rows.length / 1000).toFixed(1) + 'k')
              : tag ? <><span className="letter">{stacked ? <><Icon name="group" size={14} />{m.rows.length}</> : m.letter}</span><em>{m.label!.text}</em></>
              : m.kind === 'badge' && m.letter}
            {!tag && stacked && <i>{m.rows.length}</i>}
          </button>
        </Fragment>
      })}
      {inCount?.point && <span className="mx-point on" style={{ ...position(project(inCount.point)), zIndex: 3 * markers.length }} aria-hidden="true" />}
      {(() => {
        const m = listed ? undefined : markers.find(m => m.key === peek && m.kind !== 'count' && !m.active)
        if (!m) return null
        const place = peekPlace(tags.get(m.key) ?? project(m.point), width, height, foot, inset, m.rows.length > 1 ? 40 + 19 * Math.min(4, m.rows.length) : 112)
        return <div className="mx-peek float" style={{ left: place.left, top: place.top, zIndex: 4 * markers.length + 2 }}
          data-below={place.side === 'below' ? '' : undefined} data-side={place.side === 'left' || place.side === 'right' ? place.side : undefined} aria-hidden="true">
          {m.rows.length > 1 ? <>
            <b>{building(m.rows[0]) || m.rows.length + ' offices'}</b>
            {m.rows.slice(0, 4).map(r => <span key={r.office.id}>{r.office.provider_name}</span>)}
            <small>{m.rows.length > 4 ? (m.rows.length - 4) + ' more. ' : ''}Click to choose one</small>
          </> : <>
            <b>{m.rows[0].office.provider_name}</b>
            <span>{[m.rows[0].office.specialty, Number.isFinite(m.rows[0].distance) && !scene.wide && m.rows[0].distance.toFixed(1) + ' mi'].filter(Boolean).join(' · ')}</span>
            <span>{[street(m.rows[0]).split(', ' + m.rows[0].office.location)[0], m.rows[0].office.location].filter(Boolean).join(', ')}</span>
            <span className="line"><em data-taking={taking(m.rows[0].office) ? '' : undefined}>{intake(m.rows[0].office)}</em>
              {m.rows[0].office.fax && <span>Fax <strong>{formatted(m.rows[0].office.fax)}</strong></span>}</span>
          </>}
        </div>
      })()}
      {listed && (() => {
        const place = popPlace(project(listed.point), width, height, foot, inset)
        return <div ref={pop} className="mx-pop float" role="dialog" aria-label={listed.rows.length + ' offices at ' + (building(listed.rows[0]) || 'one point')}
          style={{ left: place.left, top: place.top, maxHeight: place.maxHeight, zIndex: markers.length + 2 }}
          data-below={place.below ? '' : undefined}
          onKeyDown={e => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            setStack(null)
            // Back to the marker that opened it.
            e.currentTarget.parentElement?.querySelector<HTMLElement>(`.pin[data-pin="${listed.key}"]`)?.focus()
          }}>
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
