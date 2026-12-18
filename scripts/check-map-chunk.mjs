#!/usr/bin/env node
/**
 * check-map-chunk.mjs -- the build guard that the map engine stays out of first paint: maplibre-gl and
 * pmtiles load only with the map, never in the main bundle. Run in `npm run build` after Vite.
 *
 * Reads the built index.html for the entry script and its modulepreloads, follows the entry's static imports,
 * and fails when maplibre-gl or pmtiles is in any of those chunks: everything the browser fetches before the
 * first paint. Each package is found by a sentence of its own that minifying leaves as it is (MAP_MARKERS). It
 * also fails when no built chunk holds a package at all, since then the markers have moved and the check
 * would pass while seeing nothing.
 *
 * It also fails when the build holds a basemap file (`.pmtiles`): the sample map is served by the development
 * server only, and a team hosts its own file apart from the app.
 *
 * With `--demo` (the public demo's build, `npm run build:demo`) it also fails when any built file holds the
 * Supabase client: the demo signs no one in, and its first load stays small (vite.plugins.ts, demoBuild).
 *
 * Prints the main chunk's size, each map chunk's size, and what the page loads first (scripts and styles,
 * with their gzipped sizes).
 *
 *   node scripts/check-map-chunk.mjs                 check dist/
 *   node scripts/check-map-chunk.mjs <dir>           check another built folder
 *   node scripts/check-map-chunk.mjs <dir> --demo    and refuse the Supabase client
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, posix, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { MARKERS as SIGN_IN_MARKERS } from './check-sign-in-build.mjs'

export const MAP_MARKERS = {
  'maplibre-gl': 'Module worker not supported, falling back to classic worker',
  pmtiles: 'Wrong magic number for PMTiles archive',
}

const STATIC_IMPORT = /\b(?:import|export)\s*(?:[^"'();]*?\bfrom\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g

/** A built page's address for a file, relative to the build folder: the base path (`/map/`) is not a folder. */
const underBase = (ref) => (ref.includes('assets/') ? ref.slice(ref.indexOf('assets/')) : ref.replace(/^\//, ''))

function htmlRefs(html) {
  const entries = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+\.js)"/g)].map((m) => underBase(m[1]))
  const preloads = [...html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+\.js)"/g)].map((m) => underBase(m[1]))
  const styles = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+\.css)"/g)].map((m) => underBase(m[1]))
  return { entries, preloads, styles }
}

/** The entry chunk and every chunk loaded before first paint, as paths relative to `root`. */
function firstPaintChunks(root, html) {
  const { entries, preloads } = htmlRefs(html)
  const seen = new Set()
  const queue = [...entries, ...preloads]
  while (queue.length) {
    const file = queue.shift()
    if (seen.has(file) || !existsSync(join(root, file))) continue
    seen.add(file)
    const source = readFileSync(join(root, file), 'utf8')
    for (const m of source.matchAll(STATIC_IMPORT)) queue.push(posix.normalize(posix.join(posix.dirname(file), m[1])))
  }
  return { entry: entries[0] ?? null, chunks: [...seen] }
}

function jsFiles(root) {
  const dir = join(root, 'assets')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => /\.m?js$/.test(f)).map((f) => `assets/${f}`)
}

/** Every .pmtiles file anywhere under `root`, as paths relative to it. */
function tileFiles(root, dir = root) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = join(dir, d.name)
    if (d.isDirectory()) return tileFiles(root, path)
    return d.name.endsWith('.pmtiles') ? [relative(root, path).split('\\').join('/')] : []
  })
}

export function checkMapChunks(root, { demo = false } = {}) {
  const failures = []
  const html = existsSync(join(root, 'index.html')) ? readFileSync(join(root, 'index.html'), 'utf8') : ''
  const { entry, chunks } = firstPaintChunks(root, html)
  if (!entry) failures.push('index.html names no entry script')
  const size = (file) => statSync(join(root, file)).size
  // What the page fetches before its first paint, with the bytes that travel (gzip, as served).
  const firstLoad = [...chunks, ...htmlRefs(html).styles.filter((f) => existsSync(join(root, f)))]
    .map((file) => ({ file, size: size(file), gzip: gzipSync(readFileSync(join(root, file))).length }))
  if (demo) {
    for (const file of jsFiles(root)) {
      const source = readFileSync(join(root, file), 'utf8')
      const word = SIGN_IN_MARKERS.supabase.find((w) => source.includes(w))
      if (word) failures.push(`the demo build holds the Supabase client in ${file} ("${word}"); the demo signs no one in`)
    }
  }
  for (const file of chunks) {
    const source = readFileSync(join(root, file), 'utf8')
    for (const [pkg, marker] of Object.entries(MAP_MARKERS)) {
      if (source.includes(marker)) failures.push(`${pkg} is in ${file}, which loads before first paint`)
    }
  }
  const map = []
  const held = new Set()
  for (const file of jsFiles(root)) {
    const source = readFileSync(join(root, file), 'utf8')
    const pkgs = Object.entries(MAP_MARKERS).filter(([, marker]) => source.includes(marker)).map(([pkg]) => pkg)
    if (pkgs.length === 0) continue
    for (const p of pkgs) held.add(p)
    map.push({ file, size: size(file), packages: pkgs })
  }
  for (const pkg of Object.keys(MAP_MARKERS)) {
    if (!held.has(pkg)) failures.push(`no chunk holds ${pkg}: its marker is not in the build, so this check would see nothing`)
  }
  // maplibre's worker is built twice on purpose: the worker bundle itself, and the tiny module that
  // `?worker&url` makes, which only exports the bundle's address (src/map/engine.ts imports it with the
  // engine). Neither may load before first paint, and the small one must hold nothing but that address.
  const workers = jsFiles(root).filter((f) => /\/maplibre-gl-worker-[^/]+\.js$/.test(f))
    .map((file) => ({ file, size: size(file), source: readFileSync(join(root, file), 'utf8') }))
  const bundle = workers.filter((w) => w.size >= 1024)
  for (const w of workers) {
    if (chunks.includes(w.file)) failures.push(`the map worker file ${w.file} loads before first paint`)
    if (w.size < 1024 && !bundle.some((b) => w.source.includes('/' + b.file)) ) {
      failures.push(`${w.file} is a small worker file that does not name the worker bundle`)
    }
    if (w.size < 1024 && w.source.replace(/["'`][^"'`]*["'`]/g, '').length > 60) {
      failures.push(`${w.file} holds more than the worker bundle's address`)
    }
  }
  if (workers.length && bundle.length !== 1) failures.push(`expected one maplibre worker bundle, found ${bundle.length}`)
  // The sample map (OpenStreetMap data, ODbL) is for the development server only: no basemap file ships.
  for (const file of tileFiles(root)) failures.push(`the build holds a basemap file, ${file}; tile files are hosted on their own, never built in`)
  return { failures, main: entry ? { file: entry, size: size(entry) } : null, firstPaint: chunks, firstLoad, map,
    workers: workers.map(({ file, size: bytes }) => ({ file, size: bytes, role: bytes >= 1024 ? 'worker bundle' : 'its address module' })) }
}

const here = fileURLToPath(import.meta.url)
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2)
  const demo = args.includes('--demo')
  const root = args.find((a) => !a.startsWith('--')) ?? join(dirname(here), '..', 'dist')
  const r = checkMapChunks(root, { demo })
  if (r.main) console.log(`check-map-chunk: main ${r.main.file} ${r.main.size.toLocaleString('en-US')} B`)
  for (const f of r.firstLoad) console.log(`check-map-chunk: first load ${f.file} ${f.size.toLocaleString('en-US')} B (${f.gzip.toLocaleString('en-US')} B gzip)`)
  const total = r.firstLoad.reduce((n, f) => n + f.gzip, 0)
  console.log(`check-map-chunk: first load ${total.toLocaleString('en-US')} B gzip in all`)
  for (const c of r.map) console.log(`check-map-chunk: map ${c.file} ${c.size.toLocaleString('en-US')} B (${c.packages.join(', ')})`)
  for (const w of r.workers) console.log(`check-map-chunk: worker ${w.file} ${w.size.toLocaleString('en-US')} B (${w.role})`)
  if (r.failures.length) {
    for (const f of r.failures) console.error(`check-map-chunk: ${f}`)
    process.exit(1)
  }
  console.log('check-map-chunk: maplibre-gl and pmtiles load only with the map' + (demo ? '; the demo holds no Supabase client' : ''))
}
