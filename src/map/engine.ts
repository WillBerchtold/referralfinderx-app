import type * as MapLibre from 'maplibre-gl'

/**
 * The map engine, fetched on first use: maplibre-gl, its stylesheet and its
 * worker, and the PMTiles protocol. This file is the only one that names
 * either package, and only inside `import()`, so neither reaches the main
 * bundle (`src/map/lazy.test.ts`; `scripts/check-map-chunk.mjs` reads the
 * build).
 *
 * The worker comes from our own origin: maplibre 6 is one ESM build with its
 * worker as a separate module file, which it starts with
 * `new Worker(url, {type: 'module'})` when the address is same-origin, and
 * from a `blob:` only when it is not. Vite builds the file as a worker entry
 * (`?worker&url`, ES format, see vite.config.ts) and emits it into `/assets/`,
 * and `setWorkerUrl` names it, so the policy needs `worker-src 'self'` and no
 * `blob:` or `unsafe-eval` for scripts.
 */

export interface MapEngine {
  maplibregl: typeof MapLibre
}

let loading: Promise<MapEngine> | null = null

export function loadMapEngine(): Promise<MapEngine> {
  loading ??= (async () => {
    const [maplibregl, pmtiles, worker] = await Promise.all([
      import('maplibre-gl'),
      import('pmtiles'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ])
    maplibregl.setWorkerUrl(new URL(worker.default, window.location.href).href)
    maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile)
    return { maplibregl }
  })()
  // A failed load is not kept: the next time the map is opened (a new page
  // visit) it may load. Nothing here tries again by itself.
  loading.catch(() => { loading = null })
  return loading
}

/** Tests only: forget the loaded engine, so each test starts from a cold load. */
export function resetMapEngineForTests(): void {
  loading = null
}
