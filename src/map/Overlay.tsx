import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Candidate, Position } from './directory'
import { RING_SOURCE, SEARCHED_SOURCE, ringData, searchedData } from './markers'
import { frame, minorResize, pixelsPerMile, stillCamera, type ViewBounds } from './view'
import { useOutline } from './useOutline'
import { useMarkerLayer } from './useMarkerLayer'
import { useLabelZones } from './useLabelZones'
import { MapControls } from './MapControls'
import { HoverCard } from './HoverCard'
import { BuildingList } from './BuildingList'
import { MileButton, OriginHandle } from './OriginHandle'

type SourceData = Parameters<GeoJSONSource['setData']>[0]
const NO_PLANS: readonly string[] = []

export interface Scene {
  /** The full map page's All offices / Taking new patients switch, at the map's foot. */
  scope?: ReactNode
  town: string
  /** The towns and counties the search is filtered by: their borders are drawn and framed (outlines.ts). */
  outlines?: readonly string[]
  pending: boolean
  rows: Candidate[]
  /** The plans the search is filtered by: the cards beside a marker say where each office stands on them. */
  plans?: readonly string[]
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
   * The offices whose lettered badge the map shows (a shared building's
   * badge counts for all its offices): their rows show the letter, the rest
   * a plain dot. Told once the map settles after new results or a new zoom,
   * never while panning or hovering.
   */
  onBadged?: (ids: ReadonlySet<number> | null) => void
  /** On a phone: the map fills the page, with its zoom buttons. */
  expanded?: boolean
  onExpand?: (expanded: boolean) => void
}

/** Where the results panel covers the map: the hover card and the building list keep clear of it. */
function panelCover(container: HTMLElement) {
  const { height, top, left } = container.getBoundingClientRect()
  const panel = container.closest('.mx')?.querySelector('.mx-results, .mx-card')?.getBoundingClientRect()
  const beneath = !!panel && panel.width > 0 && panel.top - top > height / 2
  const inset = panel && panel.width && !beneath && panel.left - left < 40 ? Math.round(panel.right - left) : 0
  // On narrow screens the results sit under the map, their top edge over its foot.
  const foot = beneath ? Math.max(30, Math.round(top + height - panel.top) + 8) : 30
  return { inset, foot }
}

export default function Overlay({ map, scene, fitKey, styleVersion = 0 }: { map: MapLibreMap; scene: Scene; fitKey: string; styleVersion?: number }) {
  const [names, setNames] = useState(true)
  const [rings, setRings] = useState<boolean | null>(null)
  const prior = useRef<{ center: [number, number]; zoom: number } | null>(null)
  const latest = useRef(scene)
  const { rows, selected, radius, onHover, onOpen, plans = NO_PLANS } = scene
  // Over a country-wide answer the page says distances mean little: no starting dot.
  const origin = scene.wide ? null : scene.origin
  // A starting point dropped with a radius on: the view moves once to the new ring.
  const [dropped, setDropped] = useState(0)
  const onMove = (point: Position | null, preview: boolean) => {
    scene.onMove(point, preview)
    if (!preview && radius) setDropped(n => n + 1)
  }
  const showingSuites = !!scene.suites
  const openId = selected?.office.id ?? scene.suites?.[0]?.office.id
  const container = map.getContainer()
  // The zoom, as of the last zoom the map finished: rings and their miles follow it.
  const [zoom, setZoom] = useState(() => map.getZoom())
  useEffect(() => {
    const done = () => setZoom(map.getZoom())
    map.on('zoomend', done)
    return () => { map.off('zoomend', done) }
  }, [map])

  // The searched towns' and counties' borders, framed with the offices.
  const outline = useOutline(map, scene.outlines ?? [], styleVersion, Math.floor(zoom * 2) / 2)
  const outlineBounds = useRef<ViewBounds | null>(null)
  useLayoutEffect(() => { outlineBounds.current = outline })
  useLayoutEffect(() => { latest.current = scene })

  // Whether the person moved the map since it was last fitted: a resize
  // then leaves their view alone.
  const movedSinceFit = useRef(false)
  const fit = useCallback((all = false, ease = false) => {
    frame(map, latest.current, all, outlineBounds.current, ease)
    movedSinceFit.current = false
  }, [map])
  useEffect(() => {
    const user = (e: { originalEvent?: unknown }) => { if (e.originalEvent) movedSinceFit.current = true }
    map.on('movestart', user)
    return () => { map.off('movestart', user) }
  }, [map])
  useLayoutEffect(() => {
    let size = { width: container.clientWidth, height: container.clientHeight }
    const resize = new ResizeObserver(() => {
      const now = { width: container.clientWidth, height: container.clientHeight }
      const minor = minorResize(size, now)
      size = now
      map.resize()
      if (!minor && !movedSinceFit.current && !latest.current.pending) fit()
    })
    resize.observe(container)
    return () => resize.disconnect()
  }, [map, container, fit])

  useLayoutEffect(() => {
    map.resize()
    if (openId !== undefined) {
      prior.current ??= { center: map.getCenter().toArray(), zoom: map.getZoom() }
      fit(false, true)
    } else if (prior.current) {
      if (latest.current.rows.length) map.easeTo({ ...prior.current, duration: stillCamera() ? 0 : 450 })
      prior.current = null
    } else fit()
  }, [map, fitKey, openId, scene.street, showingSuites, outline, radius, dropped, fit])

  useLabelZones(map, selected?.point, styleVersion)
  const { peek, listed, setList } = useMarkerLayer(map, {
    rows, selected: selected?.office.id, hot: scene.hot, names, wide: scene.wide, styleVersion, onOpen, onHover, onBadged: scene.onBadged,
  })

  // Rings are off while a border is drawn (every row has its miles); the layers menu turns them on.
  const ringsOn = rings ?? !outline
  const ppm = pixelsPerMile(zoom, origin?.lat ?? map.getCenter().lat)
  const unit = ppm > 350 ? .5 : ppm < (container.clientWidth < 480 ? 44 : 66) ? 2 : 1
  const guides = useMemo(() => origin && ringsOn && !radius && !scene.capped && zoom >= 9.2 && zoom < 15.2 ? [unit, 2 * unit] : [],
    [origin, ringsOn, radius, scene.capped, zoom, unit])
  const target = selected?.point
  const miles = selected && Number.isFinite(selected.distance) ? selected.distance.toFixed(1) + ' mi' : undefined
  useEffect(() => {
    (map.getSource(RING_SOURCE) as GeoJSONSource | undefined)?.setData(ringData({ origin, radius, guides, target: origin ? target : undefined, miles }) as SourceData)
  }, [map, origin, radius, guides, target, miles, styleVersion])

  // The searched town's own name, drawn by the map in place of the base map's.
  const [city, setCity] = useState<Position & { name: string }>()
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
  const named = city && city.name === scene.town ? city : undefined
  useEffect(() => {
    (map.getSource(SEARCHED_SOURCE) as GeoJSONSource | undefined)?.setData(searchedData(named) as SourceData)
    if (map.getLayer('town')) {
      map.setFilter('town', ['all', ['in', ['get', 'kind'], ['literal', ['locality']]], ['<=', ['get', 'min_zoom'], 10],
        ['!=', ['get', 'name'], named?.name ?? '']] as FilterSpecification)
    }
  }, [map, named, styleVersion])

  function zoomBy(delta: number) {
    movedSinceFit.current = true
    map.easeTo({ zoom: map.getZoom() + delta, duration: stillCamera() ? 0 : 250 })
  }
  function area() {
    const { clientWidth: width, clientHeight: height } = container
    const sw = map.unproject([0, height]), ne = map.unproject([width, 0])
    scene.onArea([[sw.lng, sw.lat], [ne.lng, ne.lat]])
  }
  const cover = peek || listed ? panelCover(container) : { inset: 0, foot: 30 }
  return <>
    <MapControls map={map} scope={scene.scope} origin={scene.origin} from={scene.from} note={scene.note} custom={scene.custom} capped={scene.capped}
      names={names} rings={ringsOn} canFit={rows.some(row => row.point)} expanded={scene.expanded} onExpand={scene.onExpand}
      onNames={setNames} onRings={setRings} onZoom={zoomBy} onFit={() => fit(true, true)} onArea={area}
      onCenter={() => { const c = map.getCenter(); onMove({ lat: c.lat, lon: c.lng }, false) }} onReset={() => onMove(null, false)} />
    <div className="mx-markers">
      {origin && !scene.capped && (radius ? [radius] : guides).map(r =>
        <MileButton key={r} map={map} origin={origin} miles={r} pressed={radius === r} onRadius={scene.onRadius} />)}
      {origin && <OriginHandle map={map} origin={origin} onMove={onMove} />}
      {peek && !listed && !peek.rows.some(r => r.office.id === openId) &&
        <HoverCard map={map} group={peek} plans={plans} wide={scene.wide} foot={cover.foot} inset={cover.inset} />}
      {listed && <BuildingList key={listed.key} map={map} group={listed} plans={plans} foot={cover.foot} inset={cover.inset}
        onClose={() => setList(null)} onOpen={onOpen} onHover={onHover} />}
    </div>
  </>
}
