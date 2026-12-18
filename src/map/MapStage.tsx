import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type { ThemeKey } from '../lib/themes'
import type { MapFailure, MapPanelProps } from './MapPanel'
import type { MapPins } from './useMapPins'
import type { ViewBounds } from './view'
import { mapTilesUrl } from './config'
import { webglSupported } from './webgl'
import { RETRY_MS } from './recovery'
import { api } from '../lib/api'
import { MAP_NO_WEBGL, MAP_OUTSIDE, MAP_OUTSIDE_SAMPLE, MAP_UNAVAILABLE, OSM_COPYRIGHT_URL, OSM_CREDIT_TEXT, mapLabel } from './words'

/**
 * The map stage: the rail (search, results, card) and the map. Search renders
 * it only for a person whose organization has the map (`access.ts`).
 *
 *  - Order: the rail comes first in the page, so the keyboard meets the
 *    results before the map controls and the map.
 *  - Loading: the panel and the map engine (maplibre, its worker and PMTiles)
 *    are fetched through `import()` as soon as the stage mounts, and only when
 *    a basemap can be drawn: a tile address is set and the browser has WebGL.
 *    The rail stays mounted through loading, theme changes and failures.
 *  - Failure: with no tile address, no WebGL, or a failure after (the code
 *    failing to load, maplibre failing to start, a style or tile error), the
 *    map area is one plain line. The points still arrive, so the rail keeps
 *    its letters and distances. Nothing reaches the error boundary. A failure
 *    is never kept for the visit: the map tries again a few times on its own
 *    (RETRY_MS), whenever the page is shown again or the network comes back,
 *    and on every new mount. The browser taking the drawing context away is
 *    not a failure at all (MapPanel).
 *  - Opening: with no search, the map opens on the area of the clinic's own
 *    offices (`GET /offices/home`, read once per mount), unless the person
 *    moved the map to a view of their own while the app is open (view.ts).
 *  - Credit: whenever a basemap is shown, "© OpenStreetMap contributors"
 *    links to the copyright page, on the map, in both themes. It is never
 *    folded behind a button.
 */

type Blocked = 'nowebgl' | 'unavailable' | null

export interface MapStageProps {
  scene?: MapPanelProps['scene']
  pins: MapPins
  theme: ThemeKey
  /** The search results: the rail. */
  children: ReactNode
  /** Called once the map has drawn the pins it was last given. */
  onDrawn?: (count: number) => void
}

export default function MapStage({ pins, theme, children, onDrawn, scene }: MapStageProps) {
  const tilesUrl = mapTilesUrl()
  // Asked once per mount: neither answer changes while the page is open.
  const [blocked] = useState<Blocked>(() => (!tilesUrl ? 'unavailable' : !webglSupported() ? 'nowebgl' : null))
  const [failed, setFailed] = useState(false)
  const [Panel, setPanel] = useState<ComponentType<MapPanelProps> | null>(null)

  const noMap = pins.status === 'nomap' || pins.status === 'error'
  const canDraw = blocked === null && !failed && !noMap

  // The panel's code and the engine, fetched once, together, and only when a
  // basemap can be drawn. A failed fetch is the quiet line.
  const wanted = blocked === null && !failed && pins.status !== 'nomap'
  useEffect(() => {
    if (!wanted || Panel) return undefined
    let live = true
    Promise.all([import('./MapPanel'), import('./engine').then((e) => e.loadMapEngine())]).then(
      ([m]) => { if (live) setPanel(() => m.default) },
      () => { if (live) setFailed(true) },
    )
    return () => { live = false }
  }, [wanted, Panel])

  // Where the map opens with no search: the area of the clinic's own offices, read once per mount
  // (`GET /offices/home`); null when there is none, the map then opens on the whole country.
  const [home, setHome] = useState<ViewBounds | null | undefined>(undefined)
  useEffect(() => {
    if (!wanted) return undefined
    const controller = new AbortController()
    api.officeHome({ signal: controller.signal }).then((b) => { if (!controller.signal.aborted) setHome(b) })
    return () => controller.abort()
  }, [wanted])

  // How many pins the map last finished drawing, on the region as
  // `data-map-drawn` (screenshot scripts wait on it).
  const [drawn, setDrawn] = useState<number | null>(null)
  const onPanelDrawn = useCallback((count: number) => {
    setDrawn(count)
    onDrawn?.(count)
  }, [onDrawn])

  // Whether the basemap file covers the view (cover.ts); a line says so when not.
  const [covered, setCovered] = useState(true)

  const onFail = useCallback((cause: MapFailure) => {
    void cause
    setFailed(true)
  }, [])

  // A failed map tries again: after a wait, when the page is shown again
  // (a phone brings it back, the browser restores it from its history) and
  // when the network returns.
  const tries = useRef(0)
  useEffect(() => {
    if (!failed) return undefined
    const again = () => { if (document.visibilityState !== 'hidden') setFailed(false) }
    const wait = RETRY_MS[tries.current]
    tries.current++
    const timer = wait === undefined ? undefined : setTimeout(again, wait)
    const shown = () => { if (document.visibilityState === 'visible') again() }
    document.addEventListener('visibilitychange', shown)
    window.addEventListener('pageshow', again)
    window.addEventListener('online', again)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('pageshow', again)
      window.removeEventListener('online', again)
    }
  }, [failed])

  const line = blocked === 'nowebgl' ? MAP_NO_WEBGL : !canDraw ? MAP_UNAVAILABLE : null
  const shown = pins.points.length

  return (
    <div className="mapx-stage" data-map-stage data-unavailable={line ? true : undefined}>
      <div className="mapx-rail" data-map-rail>
        {children}
      </div>
      <section
        className="mapx-map"
        aria-label={line ? 'Map' : mapLabel(shown)}
        data-map-state={line ? 'off' : Panel ? 'on' : 'loading'}
        data-map-drawn={!line && Panel && drawn !== null ? drawn : undefined}
      >
        {line ? (
          <p className="mapx-line">{line}</p>
        ) : (
          <>
            {Panel ? (
              <Panel scene={scene} points={pins.points} fitKey={pins.key} theme={theme} tilesUrl={tilesUrl} onFail={onFail} onDrawn={onPanelDrawn} onCover={setCovered} home={home} />
            ) : (
              <div className="mapx-canvas" aria-hidden="true" />
            )}
            <p className="mapx-credit" data-map-credit>
              <a href={OSM_COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">{OSM_CREDIT_TEXT}</a>
            </p>
          </>
        )}
        {!line && Panel && !covered && (
          <p className="mapx-outside" role="status">{import.meta.env.MODE === 'sample' ? MAP_OUTSIDE_SAMPLE : MAP_OUTSIDE}</p>
        )}
      </section>
    </div>
  )
}
