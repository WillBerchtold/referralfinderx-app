import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  MORE_OUT, MORE_TOWNS, MORE_TOWNS_OUT, OFFICES_PER_MORE_TOWN, OFFICES_PER_TOWN, OUT, TOWNS, boroughOf, files, generate,
  generateMore, moreKey, readPlaces, render,
} from './sample-data.mjs'

const committed = readFileSync(OUT, 'utf8')
const first = JSON.parse(committed)
const more = JSON.parse(readFileSync(MORE_OUT, 'utf8'))
const moreTowns = JSON.parse(readFileSync(MORE_TOWNS_OUT, 'utf8'))
/** Every office, both parts: the checks below hold for all 52 cities. */
const data = { ...first, offices: [...first.offices, ...more.offices] }
const PHONE = /^\((\d{3})\) 555-01\d\d$/
const places = readPlaces()

/** Words a sample street must never carry: care, institution and saint
 *  words, so no street reads as a medical site or a hospital's own road. */
const DENIED_STREET_WORDS = /\b(hospital|medical|medicine|clinics?|health|healthcare|hospice|infirmary|sanitarium|sanatorium|doctors?|physicians?|nurses?|surgical|surgery|wellness|care|mercy|baptist|methodist|presbyterian|lutheran|memorial|veterans|samaritan|adventist|university|college|campus|saint|sainte|sacred|heart|cross|trinity)\b/i
const SAINT_FIRST = /^(?:(?:North|South|East|West|N|S|E|W)\s+)?(?:St\.?|Ste|Saint|Sainte|San|Santa|Santo)\s/

describe('the invented sample directory', () => {
  it('regenerates byte for byte from its seed', () => {
    expect(render(generate())).toBe(committed)
    expect(render(generate())).toBe(render(generate()))
    for (const [path, text] of files()) expect(text, path).toBe(readFileSync(path, 'utf8'))
    expect(moreTowns.towns).toEqual(MORE_TOWNS)
  })

  it('draws each later city from its own generator, so one city never moves another', () => {
    const all = generateMore()
    // Dropping the last city changes nothing before it.
    const k = MORE_TOWNS.length - 1
    const last = moreKey(MORE_TOWNS[k])
    const saved = MORE_TOWNS.splice(k, 1)
    try {
      const fewer = generateMore()
      expect(fewer.offices.offices).toEqual(all.offices.offices.filter((o) => !o.ref.startsWith(last + '-')))
    } finally {
      MORE_TOWNS.push(...saved)
    }
  })

  it('gives every office, generated and hand-written, a street and a point from the places file', () => {
    // 480 generated offices plus the 48 hand-written ones (ids 1-36 and 812-823), then 1,200 in the later cities.
    expect(places).toHaveLength(528 + 1200)
    expect(new Set(places.map((p) => p.ref)).size).toBe(1728)
    const storyIds = [...Array.from({ length: 36 }, (_, i) => i + 1), ...Array.from({ length: 12 }, (_, i) => 812 + i)]
    expect(places.filter((p) => p.ref.startsWith('story-')).map((p) => Number(p.ref.slice(6)))).toEqual(storyIds)
    // The first 528 rows come first and the later cities' after them, city by city.
    expect(places.slice(528).map((p) => p.ref)).toEqual(more.offices.map((o) => o.ref))
    for (const [i, p] of places.entries()) {
      expect(p.street).toMatch(/^\d+ \S/)
      expect(p.zip).toMatch(/^\d{5}$/)
      expect(String(p.lat)).toMatch(/^-?\d+\.\d{1,6}$/)
      expect(String(p.lon)).toMatch(/^-?\d+\.\d{1,6}$/)
      if (i < 528) {
        // Inside the lower 48 states, to six decimals at most (about 0.1 m).
        expect(p.lat).toBeGreaterThan(24)
        expect(p.lat).toBeLessThan(50)
        expect(p.lon).toBeGreaterThan(-125)
        expect(p.lon).toBeLessThan(-66)
      }
    }
    // Each later city's pins sit within 40 km of its own Census place's point (Anchorage's lies in the
    // mountains east of the city, 30 km from most pins), so none strays to another city.
    const centers = JSON.parse(readFileSync(new URL('../src/dev/sampleData/town-centers.json', import.meta.url), 'utf8')).towns
    const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180))
    for (const o of more.offices) {
      const c = centers[`${o.town}, ${o.state}`]
      expect(c, o.ref).toBeDefined()
      expect(km(o, c), o.ref).toBeLessThan(40)
    }
    const byRef = new Map(places.map((p) => [p.ref, p]))
    for (const o of data.offices) {
      const p = byRef.get(o.ref)
      expect(p).toBeDefined()
      expect(o.street === p.street || o.street.startsWith(`${p.street}, `)).toBe(true)
      expect([o.zip, o.lat, o.lon]).toEqual([p.zip, p.lat, p.lon])
    }
  })

  it('names no street with a care, institution or saint word, and no address twice', () => {
    for (const p of places) {
      const name = p.street.replace(/^\d+\s+/, '')
      expect(name).not.toMatch(DENIED_STREET_WORDS)
      expect(name).not.toMatch(SAINT_FIRST)
    }
    // One building is shared on purpose, by three Milwaukee offices, so the
    // map's shared-building marker has something to show.
    const shared = new Set(['milwaukee-18', 'milwaukee-25', 'milwaukee-40'])
    const full = places.filter((p) => !shared.has(p.ref) || p.ref === 'milwaukee-40').map((p) => `${p.street}, ${p.zip}`)
    expect(new Set(full).size).toBe(full.length)
    const building = places.filter((p) => shared.has(p.ref)).map((p) => `${p.street}, ${p.zip}, ${p.lat}, ${p.lon}`)
    expect(new Set(building).size).toBe(1)
  })

  it('has 40 offices in each of 12 cities, then 30 in each of 40 more: every state, DC and Puerto Rico', () => {
    expect(TOWNS).toHaveLength(12)
    expect(MORE_TOWNS).toHaveLength(40)
    const states = [...TOWNS, ...MORE_TOWNS].map((t) => t.state)
    expect(new Set(states).size).toBe(52)
    for (const t of TOWNS) {
      expect(data.offices.filter((o) => o.town === t.town && o.state === t.state)).toHaveLength(OFFICES_PER_TOWN)
    }
    for (const t of MORE_TOWNS) {
      const own = more.offices.filter((o) => o.town === t.town && o.state === t.state)
      expect(own).toHaveLength(OFFICES_PER_MORE_TOWN)
      // Refs name the state, so Portland, OR and Portland, ME never share one.
      own.forEach((o, i) => expect(o.ref).toBe(`${moreKey(t)}-${String(i + 1).padStart(2, '0')}`))
      expect(t.geoid.slice(0, 5)).toBe(t.county_fips)
    }
    expect(new Set(data.offices.map((o) => o.ref)).size).toBe(data.offices.length)
    // New York's offices: Manhattan, then Brooklyn, each in its own county.
    const ny = more.offices.filter((o) => o.town === 'New York')
    expect(ny.map((o) => o.county)).toEqual([...Array(15).fill('New York County'), ...Array(15).fill('Kings County')])
  })

  it('uses only fictional phone and fax numbers, unique in each city, in the city’s area code', () => {
    for (const t of [...TOWNS, ...MORE_TOWNS]) {
      const own = data.offices.filter((o) => o.town === t.town && o.state === t.state)
      const numbers = own.flatMap((o) => [o.phone, o.fax])
      for (const n of numbers) expect(n).toMatch(PHONE)
      own.forEach((o, i) => {
        const area = boroughOf(t, i + 1)?.area ?? t.area
        expect(PHONE.exec(o.phone)[1]).toBe(area)
        expect(PHONE.exec(o.fax)[1]).toBe(area)
      })
      expect(new Set(numbers.map((n) => n.slice(-8))).size).toBe(numbers.length)
    }
  })

  it('uses NPIs that cannot be real (a real NPI starts with 1 or 2), never twice', () => {
    const npis = data.offices.flatMap((o) => o.clinicians.map((c) => c.npi))
    expect(npis.length).toBeGreaterThan(100)
    for (const n of npis) expect(n).toMatch(/^9\d{9}$/)
    expect(new Set(npis).size).toBe(npis.length)
  })

  it('puts email only at example.org and websites only under the reserved .example domain', () => {
    for (const o of data.offices) {
      if (o.email) expect(o.email).toMatch(/^[a-z0-9-]+@example\.org$/)
      if (o.website) expect(new URL(o.website).hostname).toMatch(/\.example$/)
    }
  })

  it('names no insurer but the invented ones and the two public programs', () => {
    expect(data.insurers.map((i) => i.name)).toEqual([
      'Ashcombe Health', 'Bramblecote Health Plan', 'Northfield Health Plan', 'Tarnwell Health', 'Upland Crest Health',
      'Medicare', 'Medicaid',
    ])
    for (const o of data.offices) expect(Object.keys(o.insurance)).toEqual(data.insurers.map((i) => i.name))
  })

  it('gives every office a unique name and covers the cases the screens show', () => {
    expect(new Set(data.offices.map((o) => o.name)).size).toBe(data.offices.length)
    const has = (pick) => data.offices.some(pick)
    for (const s of ['accepted', 'declined', 'unknown']) {
      expect(has((o) => o.new_patients === s)).toBe(true)
      expect(has((o) => o.pedi === s)).toBe(true)
    }
    expect(has((o) => o.booking_delay === '')).toBe(true)
    expect(has((o) => o.ages && o.ages.some((r) => r[2]))).toBe(true)
    expect(has((o) => o.ages === null)).toBe(true)
    expect(has((o) => o.languages.length > 1)).toBe(true)
    expect(has((o) => o.also_specialty)).toBe(true)
    expect(has((o) => o.clinicians.length === 0)).toBe(true)
    expect(has((o) => o.notes === '')).toBe(true)
    expect(has((o) => o.verify === 'engine')).toBe(true)
    expect(has((o) => o.verify === 'person')).toBe(true)
    expect(has((o) => !o.website)).toBe(true)
  })
})
