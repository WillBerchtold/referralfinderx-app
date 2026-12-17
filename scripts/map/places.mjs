#!/usr/bin/env node
/**
 * Builds the place files the search box reads: every U.S. state, county,
 * town (incorporated place or census-designated place) and ZIP Code
 * Tabulation Area, for the 50 states, DC and Puerto Rico, from the U.S.
 * Census Bureau's public files (public domain). In the twelve states where
 * towns and townships are local governments of their own (New England, New
 * Jersey, New York, Pennsylvania, Michigan, Minnesota, Wisconsin), those
 * county subdivisions are towns too: South Kingstown, Rhode Island, is one.
 *
 *   node scripts/map/places.mjs [--cache DIR] [--out DIR] [--fetch]
 *
 *   --cache   where the Census files are read from (default a folder in the
 *             system's temporary folder). Without --fetch, a missing file is
 *             listed with its address and the script stops.
 *   --fetch   download the missing files into --cache first (needs curl)
 *   --out     where the place files go (default map-data/places, which git
 *             ignores; `npm run build:demo` copies it into the demo)
 *
 * It writes, all served from the site's own address under /map/places/:
 *
 *   index.json            names, kinds, populations and points of every
 *                         state, county and town: what the box suggests and
 *                         reads, loaded the first time the box is used
 *   zip-<d>.json          each ZIP area's point, by its first digit
 *   borders/<SS>.json     a state's own border and its counties' borders
 *   borders/<SS>-towns.json   the borders of its towns
 *   borders/zip-<ddd>.json    the ZIP areas' borders, by their first three digits
 *
 * Sources: the Census Bureau's Gazetteer files (names and points), its
 * population estimates (sub-est; the American Community Survey's counts for
 * what the estimates leave out: unincorporated places, Puerto Rico), and its cartographic boundary files at
 * 1:500,000, simplified here. Needs unzip.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { gzipSync } from 'node:zlib'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { STATE_FIPS, readDbf, readShp, toShape } from './outlines.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CENSUS = process.env.RFX_CENSUS_HOST ?? 'https://www2.census.gov'

/** The files read, by name, with where each is published. */
export const SOURCES = {
  'cb_2025_us_state_500k.zip': '/geo/tiger/GENZ2025/shp/',
  'cb_2025_us_county_500k.zip': '/geo/tiger/GENZ2025/shp/',
  'cb_2025_us_place_500k.zip': '/geo/tiger/GENZ2025/shp/',
  'cb_2025_us_cousub_500k.zip': '/geo/tiger/GENZ2025/shp/',
  'cb_2020_us_zcta520_500k.zip': '/geo/tiger/GENZ2020/shp/',
  '2025_Gaz_place_national.zip': '/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/',
  '2025_Gaz_counties_national.zip': '/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/',
  '2025_Gaz_cousubs_national.zip': '/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/',
  '2025_Gaz_zcta_national.zip': '/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/',
  'sub-est2025.csv': '/programs-surveys/popest/datasets/2020-2025/cities/totals/',
  'acsdt5y2024-b01003.dat': '/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/',
}

export const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
}
/** The states whose county subdivisions are working local governments, by state code. */
export const TOWNSHIP_STATES = new Set(['CT', 'ME', 'MA', 'NH', 'RI', 'VT', 'NJ', 'NY', 'PA', 'MI', 'MN', 'WI'].map(p => STATE_FIPS[p]))
const POSTAL = Object.fromEntries(Object.entries(STATE_FIPS).map(([postal, fips]) => [fips, postal]))

/** How far, in degrees, a simplified border may stray: towns and ZIP areas about 80 m, counties 200 m, states 1 km. */
const TOLERANCE = { town: 0.0008, zip: 0.0008, county: 0.002, state: 0.01 }

/** A place's name as people say it: "Cleveland city" is Cleveland, "Bethesda CDP" is Bethesda. */
export function townName(name) {
  const words = name.replace(/\s+CDP$/, '').split(' ')
  // Census names end in a lower-case description ("city", "zona urbana",
  // "metropolitan government (balance)"); the name itself is capitalized.
  while (words.length > 1 && /^([a-z]|\(balance\))/.test(words[words.length - 1])) words.pop()
  return words.join(' ')
}

/**
 * Cities whose Census name is not the one people use: joined city-county
 * governments, and a few written with a second name.
 */
const KNOWN_AS = {
  '0622300': 'Paso Robles', '0665042': 'Ventura', 1303440: 'Athens', 1304204: 'Augusta', 1349008: 'Macon', 1571550: 'Honolulu',
  1608830: 'Boise', 2146027: 'Lexington', 2148006: 'Louisville', 3011397: 'Butte', 4752006: 'Nashville',
}
/** New York City's boroughs: whole counties with no government of their own, and places people search for. */
const BOROUGHS = new Set(['3600508510', '3604710022', '3606144919', '3608160323', '3608570915'])
/** Merged cities the Census still lists beside the government that replaced them. */
const REPLACED = new Set(['2071450', '2148000', '2236255'])

/** A Gazetteer table as objects (its header names trimmed); 2025's columns are split by bars, earlier years' by tabs. */
export function readGazetteer(text) {
  const [head, ...lines] = text.split(/\r?\n/).filter(Boolean)
  const mark = head.includes('|') ? '|' : '\t'
  const keys = head.split(mark).map(k => k.trim())
  return lines.map(line => Object.fromEntries(line.split(mark).map((v, i) => [keys[i], v.trim()])))
}

/** A CSV table with plain or quoted fields, as objects. */
export function readCsv(text) {
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue
    const cells = []
    let cell = '', quoted = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++ }
        else if (ch === '"') quoted = false
        else cell += ch
      } else if (ch === '"') quoted = true
      else if (ch === ',') { cells.push(cell); cell = '' }
      else cell += ch
    }
    cells.push(cell)
    rows.push(cells)
  }
  const [keys, ...body] = rows
  return body.map(cells => Object.fromEntries(cells.map((v, i) => [keys[i], v])))
}

/** What a Census name says the place is: "city", "township", "CDP"; empty when it says nothing. */
export function townKind(name) {
  const plainName = townName(name)
  return name.slice(plainName.length).trim().replace(/\s*\(balance\)$/, '')
}

/**
 * Populations by id from the estimates table (the latest year): states `SS`
 * (summary level 040), counties `SSCCC` (050), county subdivisions
 * `SSCCCSSSSS` (061) and places `SSPPPPP` (162). The estimates hold
 * incorporated places and working town governments only.
 */
export function populations(rows) {
  if (!rows.length) return new Map()
  const year = Object.keys(rows[0]).filter(k => /^POPESTIMATE\d{4}$/.test(k)).sort().pop()
  const out = new Map()
  for (const r of rows) {
    const pop = Number(r[year]) || 0
    if (r.SUMLEV === '040') out.set(r.STATE, pop)
    else if (r.SUMLEV === '050') out.set(r.STATE + r.COUNTY, pop)
    else if (r.SUMLEV === '061') out.set(r.STATE + r.COUNTY + r.COUSUB, pop)
    else if (r.SUMLEV === '162') out.set(r.STATE + r.PLACE, Math.max(pop, out.get(r.STATE + r.PLACE) ?? 0))
  }
  return out
}

/** Fills in, from the survey's total-population table, every state, county, place and subdivision `pops` has no count for. */
export function addSurvey(pops, text) {
  for (const line of text.split(/\r?\n/)) {
    const [geo, count] = line.split('|')
    const id = /^(?:040|050|060|160)0000US(\d+)$/.exec(geo)?.[1]
    if (id && !pops.get(id) && Number(count) > 0) pops.set(id, Number(count))
  }
  return pops
}

/** Each incorporated place's county (`SSPPPPP` → `CCC`): where most of its people live (summary level 157). */
export function placeCounties(rows) {
  if (!rows.length) return new Map()
  const year = Object.keys(rows[0]).filter(k => /^POPESTIMATE\d{4}$/.test(k)).sort().pop()
  const best = new Map()
  for (const r of rows) {
    if (r.SUMLEV !== '157' || r.PLACE === '99990') continue
    const pop = Number(r[year]) || 0
    const id = r.STATE + r.PLACE
    if (!best.has(id) || pop > best.get(id)[1]) best.set(id, [r.COUNTY, pop])
  }
  return new Map([...best].map(([id, [county]]) => [id, county]))
}

/** Plain words of a name, to compare them: "Saint-Louis" and "saint louis" are the same. */
const sameName = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** About 15 km: a census-designated place with no county of its own counts as the same-named town this close. */
const NEAR = 0.15
/** Functional status of a working government (A active, B partly, C serves through another); the rest have none. */
const WORKING = new Set(['A', 'B', 'C', ''])

const two = n => Math.round(n * 100) / 100
const three = n => Math.round(n * 1000) / 1000

/**
 * The name index: by state code, the state ([name, postal, population, lon, lat]),
 * its counties ([code, name, population, lon, lat]) and its towns ([code,
 * name, population, lon, lat]); points to about 1 km.
 */
export function buildIndex({ places, counties, cousubs = [], pops, stateShapes, placeCounty = new Map() }) {
  const index = { about: 'U.S. Census Bureau: 2025 Gazetteer files, Vintage 2025 population estimates, 2025 cartographic boundary files. Public domain. Built by scripts/map/places.mjs.', states: {} }
  const state = fips => (index.states[fips] ??= { state: null, counties: [], towns: [] })
  for (const [fips, postal] of Object.entries(POSTAL)) {
    const center = stateShapes?.get(fips)
    state(fips).state = [STATE_NAMES[postal], postal, pops.get(fips) ?? 0, two(center?.[0] ?? 0), two(center?.[1] ?? 0)]
  }
  for (const c of counties) {
    const fips = c.GEOID.slice(0, 2)
    if (!POSTAL[fips]) continue
    state(fips).counties.push([c.GEOID.slice(2), c.NAME, pops.get(c.GEOID) ?? 0, two(+c.INTPTLONG), two(+c.INTPTLAT)])
  }
  // Towns, before they are written: { fips, code, name, kind, county, pop, lon, lat }.
  const towns = new Map()
  for (const p of places) {
    const fips = p.GEOID.slice(0, 2)
    if (!POSTAL[fips] || REPLACED.has(p.GEOID)) continue
    towns.set(p.GEOID, { fips, code: p.GEOID.slice(2), name: KNOWN_AS[p.GEOID] ?? townName(p.NAME), kind: townKind(p.NAME), county: placeCounty.get(p.GEOID) ?? '', pop: pops.get(p.GEOID) ?? 0, lon: +p.INTPTLONG, lat: +p.INTPTLAT })
  }
  // A town government and a place of its name in its county (Boston city and
  // Boston city; Falmouth town and the Falmouth CDP) are one town: the town
  // government's, its whole border.
  const byStateName = new Map()
  for (const t of towns.values()) {
    const key = t.fips + '|' + sameName(t.name)
    byStateName.set(key, [...(byStateName.get(key) ?? []), t])
  }
  for (const c of cousubs) {
    const fips = c.GEOID.slice(0, 2)
    if (!POSTAL[fips] || !TOWNSHIP_STATES.has(fips)) continue
    if (c.GEOID.endsWith('00000') || /not defined|undefined/i.test(c.NAME) || (!WORKING.has(c.FUNCSTAT ?? '') && !BOROUGHS.has(c.GEOID))) continue
    const t = { fips, code: c.GEOID.slice(2), name: townName(c.NAME), kind: townKind(c.NAME), county: c.GEOID.slice(2, 5), pop: pops.get(c.GEOID) ?? 0, lon: +c.INTPTLONG, lat: +c.INTPTLAT }
    const key = fips + '|' + sameName(t.name)
    const same = (byStateName.get(key) ?? []).filter(p => p.code.length === 5 && towns.has(p.fips + p.code) &&
      (p.county ? p.county === t.county : Math.abs(p.lon - t.lon) < NEAR && Math.abs(p.lat - t.lat) < NEAR))
    for (const p of same) {
      t.pop = Math.max(t.pop, p.pop)
      towns.delete(p.fips + p.code)
    }
    towns.set(c.GEOID, t)
    byStateName.set(key, [...(byStateName.get(key) ?? []), t])
  }
  // Same-named towns in one state say which is which: their county, and what each is when the county is shared.
  const countyName = new Map(counties.map(c => [c.GEOID, c.NAME]))
  for (const group of byStateName.values()) {
    const live = group.filter(t => towns.has(t.fips + t.code))
    if (live.length < 2) continue
    for (const t of live) {
      const shared = live.some(o => o !== t && o.county === t.county)
      const county = t.county && countyName.get(t.fips + t.county)
      t.note = [county, (shared || !county) && t.kind].filter(Boolean).join(', ')
    }
  }
  for (const t of towns.values()) {
    const row = [t.code, t.name, t.pop, two(t.lon), two(t.lat)]
    if (t.note) row.push(t.note)
    state(t.fips).towns.push(row)
  }
  for (const s of Object.values(index.states)) {
    s.counties.sort((a, b) => b[2] - a[2])
    s.towns.sort((a, b) => b[2] - a[2])
  }
  return index
}

/** The full ids of the towns an index keeps (`SSPPPPP`, `SSCCCSSSSS`), so only their borders are cut. */
export function townIds(index) {
  return new Set(Object.entries(index.states).flatMap(([fips, s]) => s.towns.map(t => fips + t[0])))
}

/** Each ZIP area's point, in ten files by first digit. */
export function buildZips(zctas) {
  const files = {}
  for (const z of zctas) (files[z.GEOID[0]] ??= {})[z.GEOID] = [three(+z.INTPTLONG), three(+z.INTPTLAT)]
  return files
}

function bboxOf(shape) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const poly of shape) for (const [x, y] of poly[0]) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y)
  }
  return [w, s, e, n]
}

/** Rings on both sides of the date line (Alaska's islands), drawn on one: the eastern ones move a turn west. */
export function acrossDateLine(rings) {
  const xs = rings.flatMap(ring => ring.map(([x]) => x))
  const east = xs.some(x => x > 100), west = xs.some(x => x < -100)
  return east && west ? rings.map(ring => ring.map(([x, y]) => [x > 0 ? x - 360 : x, y])) : rings
}

const outline = (name, rings, tolerance) => {
  const shape = toShape(acrossDateLine(rings), tolerance)
  return shape.length ? { name, bbox: bboxOf(shape), shape } : null
}

/** The border files: per state its own and its counties' borders, its towns' borders, and ZIP areas by three digits. */
export function buildBorders({ states, counties, places, cousubs = [], zctas, keep }) {
  const files = {}
  const file = name => (files[name] ??= {})
  for (const { row, rings } of states) {
    if (!POSTAL[row.STATEFP]) continue
    const o = outline(row.NAME, rings, TOLERANCE.state)
    if (o) file(`${row.STATEFP}.json`).state = o
  }
  for (const { row, rings } of counties) {
    if (!POSTAL[row.STATEFP]) continue
    const o = outline(row.NAMELSAD || row.NAME, rings, TOLERANCE.county)
    if (o) (file(`${row.STATEFP}.json`).counties ??= {})[row.GEOID] = o
  }
  for (const { row, rings } of [...places, ...cousubs]) {
    if (!POSTAL[row.STATEFP] || (keep && !keep.has(row.GEOID))) continue
    const o = outline(KNOWN_AS[row.GEOID] ?? townName(row.NAMELSAD || row.NAME), rings, TOLERANCE.town)
    if (o) file(`${row.STATEFP}-towns.json`)[row.GEOID] = o
  }
  for (const { row, rings } of zctas) {
    const zip = row.ZCTA5CE20 ?? row.GEOID20 ?? row.GEOID
    const o = outline(zip, rings, TOLERANCE.zip)
    if (o) file(`zip-${zip.slice(0, 3)}.json`)[zip] = o
  }
  return files
}

function need(cache, fetch) {
  const missing = Object.keys(SOURCES).filter(name => !existsSync(join(cache, name)))
  if (!missing.length) return
  if (!fetch) {
    const list = missing.map(name => `  ${CENSUS}${SOURCES[name]}${name}`).join('\n')
    throw new Error(`these Census files are not in ${cache} yet:\n${list}\nPut them there, or run again with --fetch to download them.`)
  }
  for (const name of missing) {
    console.log(`places: fetching ${name}`)
    execFileSync('curl', ['-sSfL', '--max-time', '900', '-o', join(cache, name), CENSUS + SOURCES[name] + name])
  }
}

const unzipText = (zip) => execFileSync('unzip', ['-p', zip], { maxBuffer: 1 << 30 }).toString('utf8')

function shapefile(zip) {
  const base = zip.replace(/\.zip$/, '').split('/').pop()
  const shp = readShp(execFileSync('unzip', ['-p', zip, `${base}.shp`], { maxBuffer: 2 ** 31 - 1 }))
  return readDbf(execFileSync('unzip', ['-p', zip, `${base}.dbf`], { maxBuffer: 1 << 30 })).map((row, i) => ({ row, rings: shp[i] ?? [] }))
}

function centerOf(rings) {
  // The middle of the largest ring's box: where the map centers a state.
  let best = null, size = -1
  for (const ring of rings) {
    const box = bboxOf([[ring]])
    const s = (box[2] - box[0]) * (box[3] - box[1])
    if (s > size) { size = s; best = box }
  }
  return best && [(best[0] + best[2]) / 2, (best[1] + best[3]) / 2]
}

function main(argv) {
  const arg = (name, fallback) => {
    const i = argv.indexOf(name)
    return i === -1 ? fallback : argv[i + 1]
  }
  const cache = resolve(arg('--cache', join(tmpdir(), 'rfx-places')))
  const out = resolve(arg('--out', join(repo, 'map-data', 'places')))
  mkdirSync(cache, { recursive: true })
  need(cache, argv.includes('--fetch'))
  const at = name => join(cache, name)

  const states = shapefile(at('cb_2025_us_state_500k.zip'))
  const stateShapes = new Map(states.map(({ row, rings }) => [row.STATEFP, centerOf(rings)]))
  const estimates = readCsv(readFileSync(at('sub-est2025.csv'), 'latin1'))
  const index = buildIndex({
    places: readGazetteer(unzipText(at('2025_Gaz_place_national.zip'))),
    counties: readGazetteer(unzipText(at('2025_Gaz_counties_national.zip'))),
    cousubs: readGazetteer(unzipText(at('2025_Gaz_cousubs_national.zip'))),
    pops: addSurvey(populations(estimates), readFileSync(at('acsdt5y2024-b01003.dat'), 'latin1')), placeCounty: placeCounties(estimates), stateShapes,
  })
  const zips = buildZips(readGazetteer(unzipText(at('2025_Gaz_zcta_national.zip'))))
  const borders = buildBorders({
    states,
    counties: shapefile(at('cb_2025_us_county_500k.zip')),
    places: shapefile(at('cb_2025_us_place_500k.zip')),
    cousubs: shapefile(at('cb_2025_us_cousub_500k.zip')),
    keep: townIds(index),
    zctas: shapefile(at('cb_2020_us_zcta520_500k.zip')),
  })

  rmSync(out, { recursive: true, force: true })
  mkdirSync(join(out, 'borders'), { recursive: true })
  const sizes = []
  const write = (path, data) => {
    const text = JSON.stringify(data)
    writeFileSync(join(out, path), text)
    sizes.push([path, text.length])
  }
  write('index.json', index)
  for (const [digit, data] of Object.entries(zips)) write(`zip-${digit}.json`, data)
  for (const [name, data] of Object.entries(borders)) write(`borders/${name}`, data)
  sizes.sort((a, b) => b[1] - a[1])
  const total = sizes.reduce((n, [, s]) => n + s, 0)
  console.log(`places: wrote ${sizes.length} files to ${out}, ${(total / 1e6).toFixed(1)} MB`)
  const gz = gzipSync(readFileSync(join(out, 'index.json'))).length
  console.log(`places: index.json compressed ${(gz / 1e6).toFixed(2)} MB${gz > 1e6 ? ' (over 1 MB)' : ''}`)
  console.log(`places: index.json ${(sizes.find(([p]) => p === 'index.json')[1] / 1e6).toFixed(2)} MB; largest: ${sizes.slice(0, 3).map(([p, s]) => `${p} ${(s / 1e6).toFixed(2)} MB`).join(', ')}`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n?/, '').replace(/^ \* ?/gm, ''))
  } else {
    try { main(process.argv.slice(2)) } catch (e) { console.error(`places: ${e.message}`); process.exit(1) }
  }
}
