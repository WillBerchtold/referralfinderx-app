import { useEffect, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import type { Map as MapLibreMap, Marker, StyleSpecification } from 'maplibre-gl'
import type { ThemeKey } from '../lib/themes'
import { loadMapEngine } from './engine'
import { buildMapStyle } from './style'
import { OVERVIEW } from './view'
import { sitePath } from '../lib/site'

import { STEP_PX, nudged, type Spot } from './nudge'

export type { Spot }

export interface PlacePinPanelProps {
  theme: ThemeKey
  /** The basemap file (`VITE_MAP_TILES_URL`); empty draws plain ground. */
  tilesUrl: string
  /** Where the map opens: a street (close in), a town (the town), or null (the country). */
  start: { lat: number; lon: number; near: 'street' | 'town' } | null
  /** The pin as the drawer holds it; null before the person puts one down. */
  pin: Spot | null
  onPin: (spot: Spot) => void
  onFail: () => void
  /** The map's accessible name: what it is for and how to use it. */
  label: string
}

/** The zoom a street opens at, and a town. */
const STREET_ZOOM = 16
const TOWN_ZOOM = 12
const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
}

/** No basemap: the map's own paper, and the pin on it. */
function plainStyle(theme: ThemeKey): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: 'paper', type: 'background', paint: { 'background-color': theme === 'dark' ? '#1c283c' : '#efede6' } }],
  }
}

function styleFor(theme: ThemeKey, tilesUrl: string): StyleSpecification {
  if (!tilesUrl) return plainStyle(theme)
  return buildMapStyle(theme, { tilesUrl, glyphsBase: window.location.origin + sitePath('/map/glyphs') })
}

/**
 * The map a person places one office on (lazy: reached only through
 * `import()` from PlaceOfficeDrawer, like MapPanel from the stage). A click
 * puts the pin there; the pin drags; with the map focused, the arrow keys move
 * the pin (Shift: further), never the map, so a keyboard alone can place it.
 */
export default function PlacePinPanel(props: PlacePinPanelProps) {
  const { theme, tilesUrl } = props
  const holder = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const latest = useRef(props)
  useLayoutEffect(() => { latest.current = props })

  useEffect(() => {
    let disposed = false
    loadMapEngine().then(({ maplibregl }) => {
      if (disposed || !holder.current) return
      const { start, pin } = latest.current
      const at = pin ?? start
      const map = new maplibregl.Map({
        container: holder.current,
        style: styleFor(theme, tilesUrl),
        ...(at
          ? { center: [at.lon, at.lat] as [number, number], zoom: pin || start?.near === 'street' ? STREET_ZOOM : TOWN_ZOOM }
          : { bounds: OVERVIEW, fitBoundsOptions: { padding: 24 } }),
        attributionControl: false,
        maplibreLogo: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxPitch: 0,
        maxZoom: 19,
        // The arrow keys move the pin, not the map (onKeyDown below).
        keyboard: false,
      })
      mapRef.current = map
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--ds-color-accent').trim() || '#1f7a45'
      const marker = new maplibregl.Marker({ draggable: true, color: accent })
      markerRef.current = marker
      const put = (spot: Spot) => {
        marker.setLngLat([spot.lon, spot.lat])
        if (!marker.getElement().isConnected) marker.addTo(map)
      }
      if (pin) put(pin)
      marker.on('dragend', () => {
        const ll = marker.getLngLat()
        latest.current.onPin({ lat: ll.lat, lon: ll.lng })
      })
      map.on('click', (e) => {
        const spot = { lat: e.lngLat.lat, lon: e.lngLat.lng }
        put(spot)
        latest.current.onPin(spot)
      })
      map.on('error', (e) => {
        // A tile that fails costs a square of street map; only a broken style or engine fails the whole map.
        if ((e as { tile?: unknown }).tile) return
        latest.current.onFail()
      })
      map.on('webglcontextlost', () => latest.current.onFail())
    }).catch(() => { if (!disposed) latest.current.onFail() })
    return () => {
      disposed = true
      markerRef.current?.remove()
      mapRef.current?.remove()
      markerRef.current = null
      mapRef.current = null
    }
  }, [theme, tilesUrl])

  // A pin set from outside (an arrow press) follows onto the marker.
  useEffect(() => {
    const map = mapRef.current, marker = markerRef.current
    if (!map || !marker || !props.pin) return
    marker.setLngLat([props.pin.lon, props.pin.lat])
    if (!marker.getElement().isConnected) marker.addTo(map)
  }, [props.pin])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = ARROWS[e.key]
    const map = mapRef.current
    if (!step || !map) return
    e.preventDefault()
    const c = map.getCenter()
    const from = latest.current.pin ?? { lat: c.lat, lon: c.lng }
    const far = e.shiftKey ? 5 : 1
    const spot = latest.current.pin ? nudged(map, from, step[0] * STEP_PX * far, step[1] * STEP_PX * far) : from
    latest.current.onPin(spot)
    // Keep the pin in view: the map follows once it reaches the edge.
    const p = map.project([spot.lon, spot.lat])
    const box = map.getContainer().getBoundingClientRect()
    if (p.x < 24 || p.y < 24 || p.x > box.width - 24 || p.y > box.height - 24) map.panTo([spot.lon, spot.lat], { duration: 0 })
  }

  return (
    <div
      ref={holder}
      role="application"
      aria-label={props.label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-place-map
      className="relative h-[min(420px,52dvh)] min-h-[260px] w-full overflow-hidden rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-canvas)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ds-color-accent)]"
    />
  )
}
