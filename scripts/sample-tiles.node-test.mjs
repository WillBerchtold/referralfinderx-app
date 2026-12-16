// Tests for scripts/map/sample-tiles.sh, run with `npm run test:scripts`.
// curl and pmtiles are stand-ins on PATH, so nothing reaches the network.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const script = join(repo, 'scripts', 'map', 'sample-tiles.sh')

/** A folder of stand-in commands. curl answers only for the build named in
 *  BUILD_OK; pmtiles records its arguments and writes a small file. */
function stubs() {
  const bin = mkdtempSync(join(tmpdir(), 'sample-tiles-bin-'))
  const log = join(bin, 'calls.log')
  writeFileSync(join(bin, 'curl'), `#!/bin/sh
echo "curl $*" >> "${log}"
for a in "$@"; do case "$a" in *"/$BUILD_OK.pmtiles") exit 0 ;; esac; done
exit 22
`)
  writeFileSync(join(bin, 'pmtiles'), `#!/bin/sh
echo "pmtiles $*" >> "${log}"
case " $* " in *" --dry-run "*) echo "would fetch 3 tiles"; exit 0 ;; esac
if [ "$1" = merge ]; then for last in "$@"; do :; done; printf 'PMTiles merged' > "$last"; exit 0; fi
printf 'PMTiles stand-in' > "$3"
echo "Extract transferred 16 B"
`)
  chmodSync(join(bin, 'curl'), 0o755)
  chmodSync(join(bin, 'pmtiles'), 0o755)
  return { bin, log }
}

function run(args, { buildOk = '', bin } = {}) {
  const env = { ...process.env, BUILD_OK: buildOk, RFX_MAP_BUILDS_URL: 'https://builds.example' }
  if (bin) env.PATH = `${bin}:${process.env.PATH}`
  return spawnSync('sh', [script, ...args], { env, encoding: 'utf8' })
}

const today = () => new Date().toISOString().slice(0, 10).replace(/-/g, '')
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10).replace(/-/g, '')

describe('sample-tiles.sh', () => {
  it('refuses to run without being told where the file goes', () => {
    const { bin } = stubs()
    const r = run([], { bin, buildOk: today() })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /--into-repo .* or --out DIR/)
  })

  it('refuses an --out folder inside the repository', () => {
    const { bin } = stubs()
    const r = run(['--out', join(repo, 'public', 'map')], { bin, buildOk: today() })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /inside this repository/)
  })

  it('finds the newest build of the last 8 days and cuts the sample places to zoom 15', () => {
    const { bin, log } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const r = run(['--out', out], { bin, buildOk: daysAgo(2) })
    assert.equal(r.status, 0, r.stderr)
    const calls = readFileSync(log, 'utf8')
    assert.match(calls, new RegExp(`curl -sfI .*${today()}\\.pmtiles`))
    assert.match(calls, new RegExp(`pmtiles extract https://builds\\.example/${daysAgo(2)}\\.pmtiles \\S+ --region=.+/scripts/map/sample-places\\.geojson --maxzoom=15 --download-threads=1`))
    assert.ok(existsSync(join(out, 'sample.pmtiles')))
    const note = readFileSync(join(out, 'sample.pmtiles.txt'), 'utf8')
    assert.match(note, new RegExp(`Protomaps daily build ${daysAgo(2)}`))
    assert.match(note, /SHA-256: [0-9a-f]{64}/)
    assert.match(note, /Open Database\nLicense \(ODbL\) 1\.0/)
    assert.match(note, /© OpenStreetMap contributors/)
    assert.match(note, /not licensed under Apache-2\.0/)
  })

  it('stops at zoom 14 with --small, and cuts only the named places with --only', () => {
    const { bin, log } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const r = run(['--out', out, '--small', '--only', 'columbus,madras', '--name', 'two.pmtiles'], { bin, buildOk: today() })
    assert.equal(r.status, 0, r.stderr)
    assert.match(readFileSync(log, 'utf8'), /--maxzoom=14/)
    assert.ok(existsSync(join(out, 'two.pmtiles')))
    assert.match(readFileSync(join(out, 'two.pmtiles.txt'), 'utf8'), /region sample-places\.geojson \(features: columbus,madras\)/)
  })

  it('cuts the city sample in tiers with --plan, one zoom range per area, and merges them into one file', () => {
    const { bin, log } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const plan = join(repo, 'scripts', 'map', 'sample-city.json')
    const r = run(['--out', out, '--plan', plan, '--name', 'city.pmtiles'], { bin, buildOk: today() })
    assert.equal(r.status, 0, r.stderr)
    const calls = readFileSync(log, 'utf8')
    const tiers = JSON.parse(readFileSync(plan, 'utf8'))
    for (const t of tiers) {
      assert.match(calls, new RegExp(`--bbox=${t.bbox.join(',').replace(/\./g, '\\.')} --minzoom=${t.minzoom} --maxzoom=${t.maxzoom} `))
    }
    assert.match(calls, new RegExp(`pmtiles merge( \\S+tier\\d\\.pmtiles){${tiers.length}} \\S+city\\.pmtiles`))
    assert.equal(readFileSync(join(out, 'city.pmtiles'), 'utf8'), 'PMTiles merged')
    assert.match(readFileSync(join(out, 'city.pmtiles.txt'), 'utf8'), /zoom 0 to 14, region sample-city\.json \(tiers\)/)
  })

  it('refuses a plan whose zooms do not follow on from each other', () => {
    const { bin } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const plan = join(out, 'gap.json')
    writeFileSync(plan, JSON.stringify([{ bbox: [-90, 40, -80, 45], minzoom: 0, maxzoom: 5 }, { bbox: [-88, 42, -87, 43], minzoom: 7, maxzoom: 9 }]))
    const r = run(['--out', out, '--plan', plan], { bin, buildOk: today() })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /zooms that follow on/)
    assert.ok(!existsSync(join(out, 'sample.pmtiles')))
  })

  it('names a place the region file does not have', () => {
    const { bin } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const r = run(['--out', out, '--only', 'atlantis'], { bin, buildOk: today() })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /no feature named atlantis/)
  })

  it('says so when no build answers, and writes nothing', () => {
    const { bin } = stubs()
    const out = mkdtempSync(join(tmpdir(), 'sample-tiles-out-'))
    const r = run(['--out', out], { bin, buildOk: '19990101' })
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /no build found/)
    assert.ok(!existsSync(join(out, 'sample.pmtiles')))
  })

  it('every sample place lies inside the region file', () => {
    const region = JSON.parse(readFileSync(join(repo, 'scripts', 'map', 'sample-places.geojson'), 'utf8'))
    const boxes = region.features.map((f) => {
      const ring = f.geometry.coordinates[0]
      const lons = ring.map((p) => p[0]); const lats = ring.map((p) => p[1])
      return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
    })
    const places = JSON.parse(readFileSync(join(repo, 'src', 'dev', 'sampleData', 'places.json'), 'utf8'))
    const outside = places.filter((p) => !boxes.some(([w, s, e, n]) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n))
    assert.deepEqual(outside.map((p) => p.ref), [])
  })
})
