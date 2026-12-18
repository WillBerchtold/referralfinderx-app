/**
 * `scripts/check-map-chunk.mjs` fails the build when maplibre-gl or pmtiles reaches the main entry chunk, or
 * any chunk the entry loads before first paint (its static imports, which the built index.html preloads).
 * Runs in the `scripts` project; fixtures are written to a temp folder.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAP_MARKERS, checkMapChunks } from './check-map-chunk.mjs'

const dirs = []
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

/** A built dist/ with an entry, one statically imported chunk and the files in `lazy`. */
function dist({ entry = 'console.log(1)', shared = 'export const x = 1', lazy = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'map-chunk-'))
  dirs.push(root)
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'index.html'), '<!doctype html><script type="module" crossorigin src="/assets/index-AAA.js"></script>' +
    '<link rel="modulepreload" crossorigin href="/assets/shared-BBB.js">')
  writeFileSync(join(root, 'assets', 'index-AAA.js'), `import "./shared-BBB.js";${entry}`)
  writeFileSync(join(root, 'assets', 'shared-BBB.js'), shared)
  for (const [name, body] of Object.entries(lazy)) writeFileSync(join(root, 'assets', name), body)
  return root
}

describe('checkMapChunks', () => {
  it('passes when maplibre and pmtiles sit only in chunks loaded later', () => {
    const root = dist({ lazy: { 'maplibre-CCC.js': `const a="${MAP_MARKERS['maplibre-gl']}"`, 'pmtiles-DDD.js': `throw Error("${MAP_MARKERS.pmtiles}")` } })
    const r = checkMapChunks(root)
    expect(r.failures).toEqual([])
    expect(r.main.file).toBe('assets/index-AAA.js')
    expect(r.map.map((c) => c.file).sort()).toEqual(['assets/maplibre-CCC.js', 'assets/pmtiles-DDD.js'])
  })

  it('names the worker bundle and its address module, and fails when the small one holds more than the address', () => {
    const lazy = { 'maplibre-CCC.js': `const a="${MAP_MARKERS['maplibre-gl']}"`, 'pmtiles-DDD.js': `throw Error("${MAP_MARKERS.pmtiles}")`,
      'maplibre-gl-worker-EEE.js': 'x'.repeat(4000), 'maplibre-gl-worker-FFF.js': 'var e=`/assets/maplibre-gl-worker-EEE.js`;export{e as default};' }
    const r = checkMapChunks(dist({ lazy }))
    expect(r.failures).toEqual([])
    expect(r.workers.map((w) => w.role).sort()).toEqual(['its address module', 'worker bundle'])
    const bad = checkMapChunks(dist({ lazy: { ...lazy, 'maplibre-gl-worker-FFF.js': 'var e=`/assets/maplibre-gl-worker-EEE.js`;self.onmessage=function(m){postMessage(m.data+1)};export{e as default};' } }))
    expect(bad.failures.join('\n')).toContain('more than the worker bundle')
  })

  it.each(['maplibre-gl', 'pmtiles'])('fails when %s is in the main entry chunk', (pkg) => {
    const r = checkMapChunks(dist({ entry: `var z="${MAP_MARKERS[pkg]}"` }))
    expect(r.failures.join('\n')).toContain(pkg)
  })

  it('fails when the build holds a basemap file anywhere', () => {
    const root = dist({ lazy: { 'maplibre-CCC.js': `const a="${MAP_MARKERS['maplibre-gl']}"`, 'pmtiles-DDD.js': `throw Error("${MAP_MARKERS.pmtiles}")` } })
    mkdirSync(join(root, 'sample-map'))
    writeFileSync(join(root, 'sample-map', 'milwaukee.pmtiles'), 'PMTiles')
    expect(checkMapChunks(root).failures).toEqual([expect.stringContaining('sample-map/milwaukee.pmtiles')])
  })

  it('fails when maplibre is in a chunk the entry imports statically (preloaded before first paint)', () => {
    const r = checkMapChunks(dist({ shared: `var z="${MAP_MARKERS['maplibre-gl']}"` }))
    expect(r.failures.join('\n')).toContain('maplibre-gl')
    expect(r.failures.join('\n')).toContain('shared-BBB.js')
  })

  it('fails when the built app has no map chunk at all (the markers moved, so the check would see nothing)', () => {
    const r = checkMapChunks(dist())
    expect(r.failures.join('\n')).toMatch(/no chunk holds maplibre-gl/)
  })

  it('in a demo build, fails when any built file holds the Supabase client, and lists what loads first', () => {
    const lazy = { 'maplibre-CCC.js': `const a="${MAP_MARKERS['maplibre-gl']}"`, 'pmtiles-DDD.js': `throw Error("${MAP_MARKERS.pmtiles}")` }
    const clean = checkMapChunks(dist({ lazy }), { demo: true })
    expect(clean.failures).toEqual([])
    expect(clean.firstLoad.map((f) => f.file).sort()).toEqual(['assets/index-AAA.js', 'assets/shared-BBB.js'])
    expect(clean.firstLoad.every((f) => f.gzip > 0)).toBe(true)
    const stray = checkMapChunks(dist({ lazy: { ...lazy, 'later-GGG.js': 'class GoTrueClient{}' } }), { demo: true })
    expect(stray.failures).toEqual([expect.stringMatching(/demo build holds the Supabase client in assets\/later-GGG\.js/)])
    expect(checkMapChunks(dist({ lazy: { ...lazy, 'later-GGG.js': 'class GoTrueClient{}' } })).failures).toEqual([])
  })
})
