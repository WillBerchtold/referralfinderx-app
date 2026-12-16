#!/usr/bin/env node
/**
 * Cuts the town and county outlines the map draws when a search is filtered
 * by a town or county, from the U.S. Census Bureau's cartographic boundary
 * files (public domain), into one small JSON file the app serves from its own
 * origin.
 *
 *   node scripts/map/outlines.mjs --states WI,OH [--only FILE] [--out FILE]
 *        [--year 2025] [--cache DIR] [--tolerance 0.0008]
 *
 *   --states   the states to cut, by postal code or FIPS code
 *   --only     a file of the ids to keep, one per line (town:<10 digits>,
 *              county:<5 digits>), each town followed by its name; without
 *              it, every county, county subdivision and place in those
 *              states is kept
 *   --out      where the file goes (default public/map/outlines.json)
 *   --year     the boundary files' year (default 2025)
 *   --cache    where downloaded files are kept between runs (default a
 *              folder in the system's temporary folder)
 *   --tolerance  how far, in degrees, a simplified border may stray from the
 *              original (default 0.0008, about 80 m)
 *
 * A town id is state (2 digits) + county (3) + a place or county subdivision
 * code (5), the form the place picker's typed ids take. The file keeps county
 * subdivisions by that full id and places by state + place code, and the app
 * looks a town up in that order (src/map/outlines.ts). A town in the --only
 * list whose code matches neither is found by its name: the place of that
 * name in its state, else the county subdivision of that name in its county,
 * and is kept under its full id. Needs curl and unzip.
 * The sample's file is cut with:
 *
 *   node scripts/map/outlines.mjs --states WI,OH,CO,CA,TX,NC,OR,NM,VA,NE,AZ,MN \
 *        --only scripts/map/sample-outlines.txt
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const BASE = process.env.RFX_CENSUS_URL ?? 'https://www2.census.gov/geo/tiger'

export const STATE_FIPS = {
  AL: '01', AK: '02', AZ: '04', AR: '05', CA: '06', CO: '08', CT: '09', DE: '10', DC: '11', FL: '12', GA: '13',
  HI: '15', ID: '16', IL: '17', IN: '18', IA: '19', KS: '20', KY: '21', LA: '22', ME: '23', MD: '24', MA: '25',
  MI: '26', MN: '27', MS: '28', MO: '29', MT: '30', NE: '31', NV: '32', NH: '33', NJ: '34', NM: '35', NY: '36',
  NC: '37', ND: '38', OH: '39', OK: '40', OR: '41', PA: '42', RI: '44', SC: '45', SD: '46', TN: '47', TX: '48',
  UT: '49', VT: '50', VA: '51', WA: '53', WV: '54', WI: '55', WY: '56', PR: '72',
}

/** A state's FIPS code from its postal code or its code. */
export function stateCode(text) {
  const t = String(text).trim().toUpperCase()
  if (/^\d{2}$/.test(t) && Object.values(STATE_FIPS).includes(t)) return t
  const code = STATE_FIPS[t]
  if (!code) throw new Error(`no state "${text}"`)
  return code
}

/** The polygons of a shapefile (.shp bytes): one list of rings per record, each ring a list of [lon, lat]. */
export function readShp(buf) {
  const out = []
  let at = 100
  while (at + 8 <= buf.length) {
    const words = buf.readInt32BE(at + 4)
    const body = at + 8
    const type = buf.readInt32LE(body)
    const rings = []
    if (type === 5 || type === 15 || type === 25) {
      const parts = buf.readInt32LE(body + 36)
      const points = buf.readInt32LE(body + 40)
      const starts = Array.from({ length: parts }, (_, i) => buf.readInt32LE(body + 44 + 4 * i))
      const xy = body + 44 + 4 * parts
      for (let p = 0; p < parts; p++) {
        const end = p + 1 < parts ? starts[p + 1] : points
        const ring = []
        for (let i = starts[p]; i < end; i++) ring.push([buf.readDoubleLE(xy + 16 * i), buf.readDoubleLE(xy + 16 * i + 8)])
        rings.push(ring)
      }
    }
    out.push(rings)
    at = body + words * 2
  }
  return out
}

/** The rows of a dBASE table (.dbf bytes), as objects of trimmed text. */
export function readDbf(buf) {
  const count = buf.readUInt32LE(4)
  const headerLength = buf.readUInt16LE(8)
  const recordLength = buf.readUInt16LE(10)
  const fields = []
  for (let at = 32; buf[at] !== 0x0d; at += 32) {
    fields.push({ name: buf.toString('latin1', at, at + 11).replace(/\0.*$/s, ''), length: buf[at + 16] })
  }
  const rows = []
  for (let r = 0; r < count; r++) {
    let at = headerLength + r * recordLength + 1
    const row = {}
    for (const f of fields) {
      row[f.name] = buf.toString('utf8', at, at + f.length).trim()
      at += f.length
    }
    rows.push(row)
  }
  return rows
}

/** The ring's area in square degrees: positive for a counterclockwise ring, negative for a clockwise one. */
function signedArea(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  return a / 2
}

function inside([x, y], ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** Douglas-Peucker: the ring's points that keep it within `tolerance` of the original. */
export function simplify(ring, tolerance) {
  if (ring.length <= 4) return ring
  const keep = new Uint8Array(ring.length)
  keep[0] = keep[ring.length - 1] = 1
  const stack = [[0, ring.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = ring[a], [bx, by] = ring[b]
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy)
    let far = -1, worst = tolerance
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i]
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
      if (d > worst) { worst = d; far = i }
    }
    if (far !== -1) { keep[far] = 1; stack.push([a, far], [far, b]) }
  }
  return ring.filter((_, i) => keep[i])
}

const round = (n) => Math.round(n * 1e4) / 1e4

/**
 * One record's rings as MultiPolygon coordinates, simplified and rounded to
 * about 10 m: shapefile outer rings run clockwise, holes counterclockwise;
 * each hole joins the outer ring it lies in. Rings smaller than the
 * tolerance allows are dropped.
 */
export function toShape(rings, tolerance) {
  const small = tolerance * tolerance * 4
  const polys = []
  const holes = []
  for (const raw of rings) {
    const ring = simplify(raw, tolerance).map(([x, y]) => [round(x), round(y)])
    if (ring.length < 4 || Math.abs(signedArea(ring)) < small) continue
    if (signedArea(raw) < 0) polys.push([ring])
    else holes.push(ring)
  }
  for (const hole of holes) polys.find((p) => inside(hole[0], p[0]))?.push(hole)
  return polys
}

function bboxOf(shape) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const poly of shape) for (const [x, y] of poly[0]) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y)
  }
  return [w, s, e, n]
}

function fetchShapefile(url, cache) {
  const zip = join(cache, url.split('/').pop())
  if (!existsSync(zip)) {
    console.log(`outlines: fetching ${url}`)
    execFileSync('curl', ['-sSfL', '--max-time', '300', '-o', zip, url])
  }
  const base = zip.replace(/\.zip$/, '').split('/').pop()
  const shp = execFileSync('unzip', ['-p', zip, `${base}.shp`], { maxBuffer: 1 << 30 })
  const dbf = execFileSync('unzip', ['-p', zip, `${base}.dbf`], { maxBuffer: 1 << 30 })
  const shapes = readShp(shp)
  return readDbf(dbf).map((row, i) => ({ row, rings: shapes[i] ?? [] }))
}

/** An --only file: typed ids, each town with its name after it; `#` starts a comment. A Map of id to name ('' for a county). */
export function readIdList(text) {
  const only = new Map()
  for (const line of text.split(/\r?\n/)) {
    const [id, ...name] = line.replace(/#.*$/, '').trim().split(/\s+/)
    if (!id) continue
    if (!/^(town:\d{10}|county:\d{5})$/.test(id)) throw new Error(`not a town or county id: ${id}`)
    only.set(id, name.join(' '))
  }
  return only
}

/** Picks and simplifies the outlines. `only` (a Map of typed id to name, from readIdList) limits them. */
export function buildOutlines({ counties, cousubs, places, only, tolerance, year }) {
  const want = (id) => !only || only.has(id)
  const townIds = only ? [...only.keys()].filter((id) => id.startsWith('town:')).map((id) => id.slice(5)) : null
  const out = {
    about: `U.S. Census Bureau, ${year} cartographic boundary files (1:500,000), public domain; simplified. Cut by scripts/map/outlines.mjs.`,
    counties: {}, towns: {}, places: {},
  }
  const add = (table, key, name, rings, tol) => {
    const shape = toShape(rings, tol)
    if (shape.length) table[key] = { name, bbox: bboxOf(shape), shape }
  }
  for (const { row, rings } of counties) {
    if (want(`county:${row.GEOID}`)) add(out.counties, row.GEOID, row.NAMELSAD || row.NAME, rings, tolerance * 2.5)
  }
  for (const { row, rings } of cousubs) {
    if (!townIds || townIds.includes(row.GEOID)) add(out.towns, row.GEOID, row.NAMELSAD || row.NAME, rings, tolerance)
  }
  for (const { row, rings } of places) {
    const wanted = !townIds || townIds.some((id) => !out.towns[id] && id.slice(0, 2) + id.slice(5) === row.GEOID)
    if (wanted) add(out.places, row.GEOID, row.NAMELSAD || row.NAME, rings, tolerance)
  }
  // Towns whose code is not a Census code: by name, a place in the state first.
  for (const id of townIds ?? []) {
    const name = only.get('town:' + id)
    if (!name || out.towns[id] || out.places[id.slice(0, 2) + id.slice(5)]) continue
    const same = (row) => row.NAME.toLowerCase() === name.toLowerCase() && row.STATEFP === id.slice(0, 2)
    const hit = places.find(({ row }) => same(row)) ?? cousubs.find(({ row }) => same(row) && row.COUNTYFP === id.slice(2, 5))
    if (hit) add(out.towns, id, hit.row.NAMELSAD || hit.row.NAME, hit.rings, tolerance)
  }
  const missing = only ? [...only.keys()].filter((id) => {
    if (id.startsWith('county:')) return !out.counties[id.slice(7)]
    const t = id.slice(5)
    return !out.towns[t] && !out.places[t.slice(0, 2) + t.slice(5)]
  }) : []
  return { outlines: out, missing }
}

function main(argv) {
  const arg = (name, fallback) => {
    const i = argv.indexOf(name)
    return i === -1 ? fallback : argv[i + 1]
  }
  const states = (arg('--states', '') || '').split(',').filter(Boolean).map(stateCode)
  if (!states.length) throw new Error('say which states: --states WI,OH (see --help)')
  const year = arg('--year', '2025')
  if (!/^\d{4}$/.test(year)) throw new Error('--year is four digits')
  const tolerance = Number(arg('--tolerance', '0.0008'))
  if (!(tolerance > 0 && tolerance < 0.1)) throw new Error('--tolerance is a small number of degrees, such as 0.0008')
  const out = resolve(arg('--out', join(repo, 'public', 'map', 'outlines.json')))
  const cache = resolve(arg('--cache', join(tmpdir(), 'rfx-outlines')))
  mkdirSync(cache, { recursive: true })
  const onlyFile = arg('--only', '')
  const only = onlyFile ? readIdList(readFileSync(onlyFile, 'utf8')) : null

  const dir = `${BASE}/GENZ${year}/shp`
  const counties = fetchShapefile(`${dir}/cb_${year}_us_county_500k.zip`, cache).filter(({ row }) => states.includes(row.STATEFP))
  const cousubs = states.flatMap((s) => fetchShapefile(`${dir}/cb_${year}_${s}_cousub_500k.zip`, cache))
  const places = states.flatMap((s) => fetchShapefile(`${dir}/cb_${year}_${s}_place_500k.zip`, cache))
  const { outlines, missing } = buildOutlines({ counties, cousubs, places, only, tolerance, year })
  const text = JSON.stringify(outlines)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, text + '\n')
  const n = Object.keys(outlines.counties).length + Object.keys(outlines.towns).length + Object.keys(outlines.places).length
  console.log(`outlines: wrote ${out} (${n} outlines, ${text.length.toLocaleString('en-US')} bytes)`)
  if (missing.length) console.log(`outlines: no Census outline for ${missing.join(', ')}`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n?/, '').replace(/^ \* ?/gm, ''))
  } else {
    try { main(process.argv.slice(2)) } catch (e) { console.error(`outlines: ${e.message}`); process.exit(1) }
  }
}
