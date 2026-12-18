import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { ThemeKey } from '../lib/themes'
import type { OfficePoint } from '../lib/types'
import { type ViewBounds, boundsOf, openingView, rememberView, rememberedView, touchFirst } from './view'
import { loadMapEngine } from './engine'
import { BASEMAP_SOURCE, buildMapStyle } from './style'
import { RETRY_AFTER_MS, createTileHealth, isTileEvent, tileOf } from './tileHealth'
import Overlay, { type Scene } from './Overlay'
import { viewCovered } from './cover'
import { EMBED, sitePath } from '../lib/site'

export type MapFailure = 'engine' | 'error'

export interface MapPanelProps {
  points: readonly OfficePoint[]
  fitKey: string
  theme: ThemeKey
  tilesUrl: string
  onFail: (cause: MapFailure) => void
  onDrawn?: (count: number) => void
  /** Whether the basemap file has anything to draw in view, after each move (cover.ts). */
  onCover?: (covered: boolean) => void
  scene?: Scene
  /** The area of the clinic's own offices, where the map opens with no search (`GET /offices/home`); undefined
   *  while it is being read, null when there is none. */
  home?: ViewBounds | null
}

/** An error event for a glyph range: its request address or message names `/map/glyphs/`. */
/** The glyph ranges in public/map/glyphs/, for both weights. */
const SHIPPED_GLYPHS = new Set(['0-255', '256-511', '512-767', '8192-8447'])

/** A glyph range that failed: `shipped` when it is one the app serves. */
function missingGlyphs(event: unknown): { shipped: boolean } | null {
  const error = (event as { error?: { url?: unknown; message?: unknown } }).error
  const text = `${error?.url ?? ''} ${error?.message ?? ''}`
  if (!/\/map\/glyphs\//.test(text)) return null
  const range = /(\d+-\d+)\.pbf/.exec(text)?.[1]
  return { shipped: !!range && SHIPPED_GLYPHS.has(range) }
}

function style(theme: ThemeKey, tilesUrl: string) {
  return buildMapStyle(theme, { tilesUrl, glyphsBase: window.location.origin + sitePath('/map/glyphs') })
}

export default function MapPanel(props: MapPanelProps) {
  const { points, fitKey, theme, tilesUrl, scene } = props
  const holder = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap>()
  const latest = useRef(props)
  useLayoutEffect(() => { latest.current = props })
  const shownTheme = useRef(theme)
  // Counts theme changes, once the new style has drawn: the overlay puts back
  // what it adds to the style (the searched place's border).
  const [styleVersion, setStyleVersion] = useState(0)
  const fitted = useRef('')
  // The person moved the map themselves: the opening area no longer moves it.
  const moved = useRef(false)

  useEffect(() => {
    let instance: MapLibreMap | undefined
    let disposed = false
    const retries = new Set<ReturnType<typeof setTimeout>>()
    const remove = () => {
      disposed = true
      for (const timer of retries) clearTimeout(timer)
      instance?.remove()
    }
    const fail = (cause: MapFailure) => {
      if (disposed) return
      latest.current.onFail(cause)
      remove()
    }
    loadMapEngine().then(({ maplibregl }) => {
      if (disposed || !holder.current) return
      const now = latest.current
      const first = boundsOf(now.points)
      instance = new maplibregl.Map({
        container: holder.current,
        style: style(now.theme, tilesUrl),
        bounds: openingView(first, now.home),
        fitBoundsOptions: { padding: 40, maxZoom: 13 },
        attributionControl: false,
        maplibreLogo: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxPitch: 0,
        maxZoom: 18,
        // The world goes round, so Alaska can stand in the middle of the map.
        renderWorldCopies: true,
        // In a frame on another page (the demo, ?embed=1), a wheel scrolls
        // that page and zooming takes Ctrl. On a touch screen one finger
        // moves the map, as people expect of a map; the page still scrolls
        // from anywhere outside it.
        cooperativeGestures: EMBED && !touchFirst(),
      })
      shownTheme.current = now.theme
      fitted.current = first ? now.fitKey : ''
      let loaded = false
      const tiles = createTileHealth()
      instance.on('load', () => { loaded = true })
      instance.on('data', (e) => { if (isTileEvent(e)) tiles.loaded() })
      instance.on('error', (e) => {
        // A label in a script the shipped glyph ranges do not cover asks for a
        // range that is not there: that costs one label, not the map, before
        // the first load as after it. A shipped range that fails before the
        // first load means the glyphs are not being served: the map fails.
        const glyphs = missingGlyphs(e)
        if (glyphs && (loaded || !glyphs.shipped)) return
        // One tile that fails costs one square, asked for again once; only
        // tiles that keep failing take the map away (tileHealth.ts). An error
        // that names no tile (the style, the tile file itself) still does.
        if (isTileEvent(e)) {
          const verdict = tiles.failed(tileOf(e), Date.now())
          if (verdict.kind === 'fail') fail('error')
          else if (verdict.kind === 'retry') {
            const source = (e as { sourceId?: string }).sourceId ?? BASEMAP_SOURCE
            const timer = setTimeout(() => {
              retries.delete(timer)
              if (disposed) return
              try { instance?.refreshTiles(source, [verdict.tile]) } catch { /* the source is gone: nothing to retry */ }
            }, RETRY_AFTER_MS)
            retries.add(timer)
          }
          return
        }
        fail('error')
      })
      instance.on('webglcontextlost', () => fail('engine'))
      // A view the person moved to (a drag, a wheel, a pinch, a key): kept while the app is open (view.ts).
      instance.on('moveend', (e) => {
        if (disposed || !instance || !(e as { originalEvent?: unknown }).originalEvent) return
        moved.current = true
        const b = instance.getBounds()
        rememberView([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]])
      })
      instance.on('idle', () => {
        if (disposed || !instance) return
        latest.current.onCover?.(viewCovered(instance))
        latest.current.onDrawn?.(latest.current.points.length)
      })
      setMap(instance)
    }).catch(() => fail('engine'))
    return () => { if (!disposed) remove() }
  }, [tilesUrl])

  useEffect(() => {
    if (!map || shownTheme.current === theme) return
    shownTheme.current = theme
    map.setStyle(style(theme, tilesUrl))
    map.once('idle', () => setStyleVersion(v => v + 1))
  }, [map, theme, tilesUrl])

  // The clinic's area read after the map opened: the map moves there once, while no search has pins and the
  // person has not moved it, and has no view of their own.
  const homed = useRef(false)
  useEffect(() => {
    if (!map || !props.home || homed.current) return
    homed.current = true
    if (moved.current || points.length || rememberedView()) return
    map.fitBounds(props.home, { padding: 40, maxZoom: 13, duration: 0 })
  }, [map, props.home, points.length])

  useEffect(() => {
    if (!map || scene || fitted.current === fitKey) return
    fitted.current = fitKey
    const bounds = boundsOf(points)
    if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 13, duration: 0 })
  }, [points, fitKey, map, scene])

  return <>
    {map && scene && <Overlay map={map} scene={scene} fitKey={fitKey} styleVersion={styleVersion} />}
    <div ref={holder} className="mapx-canvas" data-map-canvas />
  </>
}
