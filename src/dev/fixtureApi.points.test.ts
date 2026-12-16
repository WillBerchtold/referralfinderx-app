import { afterEach, describe, expect, it } from 'vitest'
import { fixtureApi, fixturePointOf, fixtureStreetOf } from './fixtureApi'
import { offices, samplePlaceOf, wexmoorPhysicalTherapyCenter } from './fixtureData'
import sampleData from './sampleData/offices.json'
import places from './sampleData/places.json'
import townCenters from './sampleData/town-centers.json'
import { isNoMap } from '../lib/api'
import type { CurrentUser, NoMap, OfficeFilters, OfficePage, OfficePointsPage } from '../lib/types'

/**
 * The sample mode answers `GET /offices/points` as the API does: the list's
 * filters, offices with a point only, the list's total and the unplaced count
 * in the headers' place, a box that narrows the pins and not the counts, and
 * the 404 answer while the map switch is off (`?map=0`). Every point is a
 * row of the places file, on the street the office's record shows.
 */

const points = (filters: OfficeFilters = {}, bbox?: readonly [number, number, number, number]) =>
  fixtureApi.listOfficePoints!(filters, bbox ? { bbox } : {}) as Promise<OfficePointsPage | NoMap>
const list = (filters: OfficeFilters) => fixtureApi.listOffices!({ ...filters, limit: 5000 }) as Promise<OfficePage>
const placed = (a: OfficePointsPage | NoMap): OfficePointsPage => {
  if (isNoMap(a)) throw new Error('expected pins')
  return a
}

afterEach(() => { window.history.replaceState(null, '', '/') })

describe('fixture: office points', () => {
  it('answers the list’s search: the same total, and a pin for every listed office with a street', async () => {
    const filters: OfficeFilters = { specialty: 'Cardiology' }
    const [page, pins] = [await list(filters), placed(await points(filters))]
    expect(pins.total).toBe(page.total)
    const listed = new Set(page.rows.map((o) => o.id))
    for (const p of pins.points) expect(listed.has(p.id)).toBe(true)
    const withStreet = page.rows.filter((o) => fixtureStreetOf(o.id) !== null)
    expect(pins.points).toHaveLength(withStreet.length)
    expect(pins.unplaced).toBe(page.total - withStreet.length)
  })

  it('places every generated office at its row of the sample data, and every hand-written one at its places row', () => {
    const generated = offices.filter((o) => o.id >= 37 && o.id <= 516)
    expect(generated).toHaveLength(sampleData.offices.length)
    generated.forEach((o, i) => {
      const s = sampleData.offices[i]
      expect(fixturePointOf(o.id)).toEqual({ id: o.id, lat: s.lat, lon: s.lon })
    })
    const story = offices.filter((o) => o.id <= 36 || (o.id >= 812 && o.id <= 823))
    expect(story).toHaveLength(48)
    for (const o of story) {
      const p = fixturePointOf(o.id)
      const street = fixtureStreetOf(o.id)
      if (street === null) {
        expect(p).toBeNull()
        continue
      }
      const place = samplePlaceOf(o.id)!
      expect(street.startsWith(place.street)).toBe(true)
      expect(p).toEqual({ id: o.id, lat: place.lat, lon: place.lon })
    }
  })

  it('leaves offices with no street on file unplaced, as the API counts them', async () => {
    expect(fixturePointOf(wexmoorPhysicalTherapyCenter.id)).toBeNull()
    const all = placed(await points({}))
    expect(all.unplaced).toBeGreaterThan(0)
    expect(all.points.length + all.unplaced).toBe(all.total)
  })

  it('narrows the pins to a box and leaves both counts alone', async () => {
    const whole = placed(await points({ specialty: 'Cardiology' }))
    // Milwaukee's sample offices sit inside this box; the other cities do not.
    const box = [-88.07, 42.92, -87.86, 43.19] as const
    const boxed = placed(await points({ specialty: 'Cardiology' }, box))
    expect(boxed.total).toBe(whole.total)
    expect(boxed.unplaced).toBe(whole.unplaced)
    expect(boxed.points.length).toBeGreaterThan(0)
    expect(boxed.points.length).toBeLessThan(whole.points.length)
    for (const p of boxed.points) {
      expect(p.lon).toBeGreaterThanOrEqual(box[0])
      expect(p.lon).toBeLessThanOrEqual(box[2])
      expect(p.lat).toBeGreaterThanOrEqual(box[1])
      expect(p.lat).toBeLessThanOrEqual(box[3])
    }
  })

  it('takes only coordinates from the places file', async () => {
    const known = new Set(places.map((p) => `${p.lat},${p.lon}`))
    for (const p of placed(await points({})).points) expect(known.has(`${p.lat},${p.lon}`)).toBe(true)
  })

  it('with the map switch off (?map=0): /me says so and the points route answers 404', async () => {
    window.history.replaceState(null, '', '/ui-shell?map=0')
    const me = await (fixtureApi.me!() as Promise<CurrentUser>)
    expect(me.map_view).toBe(false)
    expect(isNoMap(await points({}))).toBe(true)
    window.history.replaceState(null, '', '/ui-shell')
    const on = await (fixtureApi.me!() as Promise<CurrentUser>)
    expect(on.map_view).toBe(true)
  })

  it('measures a town from its Census place’s internal point, and a neighborhood with no Census place from nowhere', async () => {
    const all = placed(await points({ limit: 5000 }))
    const byId = new Map(offices.map((o) => [o.id, o.location]))
    const milwaukee = all.points.find((p) => byId.get(p.id) === 'Milwaukee, WI')!
    expect(milwaukee.townCenter).toEqual({ lat: townCenters.towns['Milwaukee, WI'].lat, lon: townCenters.towns['Milwaukee, WI'].lon })
    const whiteaker = all.points.find((p) => byId.get(p.id) === 'Whiteaker')
    if (whiteaker) expect(whiteaker.townCenter).toBeUndefined()
    // Never the middle of the town's own sample offices.
    const own = all.points.filter((p) => byId.get(p.id) === 'Milwaukee, WI')
    const mid = own.reduce((a, p) => a + p.lat, 0) / own.length
    expect(Math.abs(milwaukee.townCenter!.lat - mid)).toBeGreaterThan(1e-4)
  })
})
