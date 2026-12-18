import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GeoJSONSource, MapGeoJSONFeature, Map as MapLibreMap, PointLike } from 'maplibre-gl'
import type { Candidate } from './directory'
import { CROWD_SOURCE, DISK, HIT_LAYERS, LAYER, OFFICE_SOURCE, diskImage, groupsOf, markerData, type Group } from './markers'
import { stillCamera, touchFirst } from './view'

type SourceData = Parameters<GeoJSONSource['setData']>[0]

/** How long the mouse rests on a marker before its card shows, in milliseconds. */
export const PEEK_WAIT = 90

/** Whether this device has a mouse that can rest on a marker: hover cards only there. */
export function canHover() {
  return typeof matchMedia !== 'function' || matchMedia('(hover: hover)').matches
}

/** Adds the marker disk to the style whenever the style lacks it (on load, after a theme change). */
function useDisk(map: MapLibreMap) {
  useEffect(() => {
    const add = () => {
      if (map.hasImage?.(DISK)) return
      const { image, options } = diskImage(Math.max(2, Math.ceil(window.devicePixelRatio || 1)))
      try { map.addImage(DISK, image, options) } catch { /* the style is not ready: the next event adds it */ }
    }
    const missing = (e: { id: string }) => { if (e.id === DISK) add() }
    add()
    map.on('styledata', add)
    map.on('styleimagemissing', missing)
    return () => { map.off('styledata', add); map.off('styleimagemissing', missing) }
  }, [map])
}

interface Options {
  rows: Candidate[]
  selected?: number
  hot: number | null
  names: boolean
  wide?: boolean
  styleVersion: number
  onOpen: (rows: Candidate[], trigger: HTMLElement) => void
  onHover: (id: number | null) => void
  onBadged?: (ids: ReadonlySet<number> | null) => void
}

/**
 * The offices as map layers (markers.ts): fills the sources, keeps the hot
 * and hovered markers lit through feature state, and answers clicks and the
 * mouse. Returns the marker the mouse rests on (for its card) and the shared
 * building whose list is open.
 */
export function useMarkerLayer(map: MapLibreMap, { rows, selected, hot, names, wide, styleVersion, onOpen, onHover, onBadged }: Options) {
  useDisk(map)
  const groups = useMemo(() => groupsOf(rows, selected), [rows, selected])
  const data = useMemo(() => markerData(groups, selected, wide), [groups, selected, wide])
  const byKey = useMemo(() => new Map(groups.map(g => [g.key, g])), [groups])
  const groupOf = useMemo(() => {
    const of = new Map<number, Group>()
    for (const g of groups) for (const r of g.rows) of.set(r.office.id, g)
    return of
  }, [groups])
  const sourceOf = useCallback((g: Group) => g.letter || g.rows.some(r => r.office.id === selected) ? OFFICE_SOURCE : CROWD_SOURCE, [selected])

  useLayoutEffect(() => {
    (map.getSource(OFFICE_SOURCE) as GeoJSONSource | undefined)?.setData(data.offices as SourceData)
    ;(map.getSource(CROWD_SOURCE) as GeoJSONSource | undefined)?.setData(data.crowd as SourceData)
  }, [map, data, styleVersion])

  useEffect(() => {
    if (map.getLayer(LAYER.name)) map.setLayoutProperty(LAYER.name, 'visibility', names ? 'visible' : 'none')
  }, [map, names, styleVersion])

  // The office pointed at in the list: its marker lit, through feature state.
  useEffect(() => {
    const g = hot === null ? undefined : groupOf.get(hot)
    if (!g) return undefined
    const target = { source: sourceOf(g), id: g.key }
    map.setFeatureState(target, { hot: true })
    return () => { if (map.getSource(target.source)) map.setFeatureState(target, { hot: false }) }
  }, [map, hot, groupOf, sourceOf, data, styleVersion])

  // The marker the mouse is on: lit at once, its card after a moment, and at
  // once when the mouse goes from one marker to the next.
  const [peek, setPeek] = useState<number | null>(null)
  const [list, setList] = useState<number | null>(null)
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const left = useRef(0)
  const aimed = useRef<Group | null>(null)
  const latest = useRef({ byKey, onOpen, onHover, sourceOf })
  useLayoutEffect(() => { latest.current = { byKey, onOpen, onHover, sourceOf } })

  useEffect(() => {
    const layers = () => HIT_LAYERS.filter(id => map.getLayer(id))
    const at = (p: { x: number; y: number }, pad: number) => {
      const box: [PointLike, PointLike] = [[p.x - pad, p.y - pad], [p.x + pad, p.y + pad]]
      const ids = layers()
      return ids.length ? map.queryRenderedFeatures(box, { layers: ids }) : []
    }
    const lit = (g: Group | null, on: boolean) => {
      if (g && map.getSource(latest.current.sourceOf(g))) map.setFeatureState({ source: latest.current.sourceOf(g), id: g.key }, { hover: on })
    }
    const release = () => {
      clearTimeout(wait.current)
      if (aimed.current) { left.current = Date.now(); lit(aimed.current, false); latest.current.onHover(null) }
      aimed.current = null
      setPeek(null)
    }
    const hit = (features: MapGeoJSONFeature[]) => {
      const f = features[0]
      if (!f) return null
      if (f.properties?.cluster) return { cluster: f }
      const g = latest.current.byKey.get(Number(f.properties?.key ?? f.id))
      return g ? { group: g } : null
    }
    function click(e: { point: { x: number; y: number } }) {
      const found = hit(at(e.point, touchFirst() ? 14 : 5))
      if (!found) return
      clearTimeout(wait.current)
      setPeek(null)
      if ('cluster' in found && found.cluster) {
        const f = found.cluster
        const source = map.getSource(CROWD_SOURCE) as GeoJSONSource | undefined
        void source?.getClusterExpansionZoom(Number(f.properties?.cluster_id)).then(zoom => {
          const [lon, lat] = (f.geometry as { coordinates: number[] }).coordinates
          map.easeTo({ center: [lon, lat], zoom: Math.min(zoom + .5, 16), duration: stillCamera() ? 0 : 400 })
        }, () => undefined)
        return
      }
      const g = found.group
      if (g.rows.length > 1 && !g.rows.some(r => r.office.id === selected)) setList(list => list === g.key ? null : g.key)
      else latest.current.onOpen([g.rows.find(r => r.office.id === selected) ?? g.rows[0]], map.getCanvas())
    }
    function move(e: { point: { x: number; y: number } }) {
      const found = hit(at(e.point, 3))
      const canvas = map.getCanvas()
      canvas.style.cursor = found ? 'pointer' : ''
      const g = found && 'group' in found ? found.group : null
      if (g === aimed.current) return
      release()
      if (!g || !canHover()) return
      aimed.current = g
      lit(g, true)
      latest.current.onHover(g.rows[0].office.id)
      wait.current = setTimeout(() => setPeek(g.key), Date.now() - left.current < 250 ? 0 : PEEK_WAIT)
    }
    map.on('click', click)
    map.on('mousemove', move)
    map.on('mouseout', release)
    // A moving map takes the card away: its marker is leaving the mouse.
    map.on('movestart', release)
    return () => {
      clearTimeout(wait.current)
      map.off('click', click); map.off('mousemove', move); map.off('mouseout', release); map.off('movestart', release)
    }
  }, [map, selected])

  // Which letters the map shows, once it has settled after new results or a
  // new zoom: a lettered office whose badge gave way to a dot shows a dot in
  // the list too. Offices out of view keep their letters.
  const badgedKey = useRef('')
  const report = useRef(onBadged)
  useLayoutEffect(() => { report.current = onBadged })
  useEffect(() => {
    let due = true
    const zoomed = () => { due = true }
    function settle() {
      if (!due) return
      due = false
      const ids = [LAYER.badge, LAYER.selected].filter(id => map.getLayer(id))
      const shown = new Set((ids.length ? map.queryRenderedFeatures({ layers: ids }) : []).map(f => Number(f.properties?.key ?? f.id)))
      const { clientWidth: width, clientHeight: height } = map.getContainer()
      const badged = new Set<number>()
      for (const g of groups) {
        if (!g.letter) continue
        const { x, y } = map.project([g.point.lon, g.point.lat])
        const inView = x >= 0 && y >= 0 && x <= width && y <= height
        if (!inView || shown.has(g.key) || !shown.size) for (const r of g.rows) badged.add(r.office.id)
      }
      const key = [...badged].sort((a, b) => a - b).join(',')
      if (key === badgedKey.current) return
      badgedKey.current = key
      report.current?.(badged)
    }
    map.on('zoomend', zoomed)
    map.on('idle', settle)
    return () => { map.off('zoomend', zoomed); map.off('idle', settle) }
  }, [map, groups])
  useEffect(() => () => report.current?.(null), [])

  const listed = list === null ? undefined : byKey.get(list)
  return { groups, byKey, peek: peek === null ? undefined : byKey.get(peek), listed, setList }
}
