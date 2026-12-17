import { describe, expect, it } from 'vitest'
import { fixtureApi, fixturePointOf } from './fixtureApi'
import { MORE_FIRST_ID, enableMoreSample, offices } from './fixtureData'
import firstPart from './sampleData/offices.json'
import more from './sampleData/more-offices.json'
import places from './sampleData/places.json'
import type { OfficeFilters, OfficePage, OfficePointsPage, PlaceOption } from '../lib/types'

/**
 * The public demo's later cities: forty more, one in every other state, DC and
 * Puerto Rico. Their towns join the place lists when the demo turns them on;
 * their offices load after the first map draws, or as soon as a search could
 * find one. A state, county, Census place, town government or ZIP lists the
 * sample offices inside it.
 */

const list = (filters: OfficeFilters) => fixtureApi.listOffices!({ ...filters, limit: 5000 }) as Promise<OfficePage>
const total = async (location: string) => (await list({ locations: [location] })).total
const placeOptions = async () => ((await fixtureApi.listPlaces!()) as { options: PlaceOption[] }).options
const placeOf = new Map(places.map((p) => [p.ref, p]))

describe('fixture: the later cities', () => {
  it('turns on, counts the later towns before their offices load, then loads them only when a search needs them', async () => {
    const before = offices.length
    const firstIds = offices.map((o) => o.id)
    enableMoreSample()
    // The place list counts the later towns from their places rows, with no office loaded yet.
    const options = await placeOptions()
    expect(options.find((p) => p.id === 'town:4400759000')).toMatchObject({ label: 'Providence', state: 'RI', count: 30 })
    expect(options.find((p) => p.id === 'town:2300560545')).toMatchObject({ label: 'Portland', state: 'ME', count: 30 })
    expect(options.find((p) => p.id === 'town:4105159000')).toMatchObject({ label: 'Portland', state: 'OR', count: 40 })
    expect(options.find((p) => p.id === 'county:36047')).toMatchObject({ label: 'Kings County', count: 15 })
    expect(offices).toHaveLength(before)
    // A search in a first city's state does not wait for them.
    expect(await total('town:5507953000')).toBe(40)
    expect(offices).toHaveLength(before)
    // A search in a later city's state does.
    expect(await total('state:44')).toBe(30)
    expect(offices).toHaveLength(before + 1200)
    // Every earlier office keeps its id; the later ones start at 10,000, ref by ref.
    expect(offices.slice(0, before).map((o) => o.id)).toEqual(firstIds)
    const later = offices.slice(before)
    expect(Math.min(...later.map((o) => o.id))).toBeGreaterThanOrEqual(MORE_FIRST_ID)
    expect(new Set(offices.map((o) => o.id)).size).toBe(offices.length)
    expect(later.map((o) => o.provider_name)).toEqual(more.offices.map((s) => s.name))
  })

  it('lists the offices inside a state, a county, a Census place, a town government and a ZIP', async () => {
    enableMoreSample()
    // A state: the later city's, and a first state with its hand-written towns too (Wisconsin).
    expect(await total('state:17')).toBe(30)
    const wisconsin = (await list({ locations: ['state:55'] })).rows
    expect(wisconsin.some((o) => o.location === 'Milwaukee, WI')).toBe(true)
    expect(wisconsin.some((o) => o.location === 'Caledonia')).toBe(true)
    expect(wisconsin.every((o) => o.location === 'Milwaukee, WI' || !o.location.includes(','))).toBe(true)
    // Counties: Cook; New York's two boroughs, each its own county.
    expect(await total('county:17031')).toBe(30)
    expect(await total('county:36061')).toBe(15)
    expect(await total('county:36047')).toBe(15)
    // Census places (7 digits) and town governments (10): Providence; Brooklyn by its own code.
    expect(await total('city:4459000')).toBe(30)
    expect(await total('city:3604710022')).toBe(15)
    // A ZIP: the offices whose street is in it, in either part of the sample.
    const zip = more.offices.find((o) => o.town === 'Providence')!.zip
    const inZip = [...firstPart.offices, ...more.offices].filter((o) => o.zip === zip).length
    expect(await total(`zip:${zip}`)).toBe(inZip)
    expect(await total('state:56')).toBe(30)
    // A place with none: nothing.
    expect(await total('zip:59001')).toBe(0)
  })

  it('tells two cities of one name apart, and pins every later office at its own places row', async () => {
    enableMoreSample()
    const maine = (await list({ locations: ['town:2300560545'] })).rows
    expect(maine).toHaveLength(30)
    expect(new Set(maine.map((o) => o.location))).toEqual(new Set(['Portland, ME']))
    expect(new Set((await list({ locations: ['town:5403914600'] })).rows.map((o) => o.location))).toEqual(new Set(['Charleston, WV']))
    const pins = (await fixtureApi.listOfficePoints!({ locations: ['state:44'] })) as OfficePointsPage
    expect(pins.points).toHaveLength(30)
    const byName = new Map(more.offices.map((s) => [s.name, s]))
    for (const p of pins.points) {
      const office = offices.find((o) => o.id === p.id)!
      const row = placeOf.get(byName.get(office.provider_name)!.ref)!
      expect(fixturePointOf(p.id)).toEqual({ id: p.id, lat: row.lat, lon: row.lon })
    }
    // A whole-country specialty search reaches every city.
    const derm = await list({ specialty: 'Dermatology' })
    expect(new Set(derm.rows.map((o) => o.location.split(', ')[1]).filter(Boolean)).size).toBeGreaterThan(40)
    const one = await fixtureApi.getOffice!(derm.rows.find((o) => o.id >= MORE_FIRST_ID)!.id)
    expect(one.address_line).toMatch(/^\d+ /)
  })
})
