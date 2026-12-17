import { afterEach, describe, expect, it, vi } from 'vitest'
import { FILLER } from '../lib/phrase'
import { buildPlaceIndex, findPlace, loadBorder, loadPlaceIndex, placeById, placeLabel, plain, resetPlacesForTests, setZipsForTests, suggestPlaces } from './placeIndex'

/** A few real places, their points rounded; populations rounded. */
const SAMPLE_INDEX = {
  states: {
    39: { state: ['Ohio', 'OH', 11900000, -82.67, 40.19], counties: [['035', 'Cuyahoga County', 1230000, -81.66, 41.42]], towns: [['18000', 'Columbus', 913000, -82.99, 39.99], ['16000', 'Cleveland', 362000, -81.68, 41.48]] },
    47: { state: ['Tennessee', 'TN', 7200000, -86.35, 35.86], counties: [], towns: [['15400', 'Cleveland', 47000, -84.88, 35.18]] },
    25: { state: ['Massachusetts', 'MA', 7100000, -71.53, 42.26], counties: [], towns: [['07000', 'Boston', 654000, -71.02, 42.33]] },
    36: { state: ['New York', 'NY', 19900000, -75.5, 42.9], counties: [], towns: [['51000', 'New York', 8260000, -73.94, 40.66]] },
    53: { state: ['Washington', 'WA', 7900000, -120.4, 47.4], counties: [], towns: [] },
    11: { state: ['District of Columbia', 'DC', 700000, -77.02, 38.9], counties: [], towns: [['50000', 'Washington', 700000, -77.02, 38.9]] },
    44: { state: ['Rhode Island', 'RI', 1100000, -71.5, 41.6], counties: [], towns: [['00967460', 'South Kingstown', 31900, -71.53, 41.45]] },
    34: { state: ['New Jersey', 'NJ', 9500000, -74.7, 40.2], counties: [], towns: [
      ['00508950', 'Burlington', 22000, -74.84, 40.06, 'Burlington County, township'],
      ['00508920', 'Burlington', 9900, -74.85, 40.07, 'Burlington County, city'],
      ['02108960', 'Burlington', 500, -74.7, 40.25, 'Mercer County'],
    ] },
    72: { state: ['Puerto Rico', 'PR', 3200000, -66.47, 18.22], counties: [], towns: [['76770', 'San Juan', 330000, -66.06, 18.41]] },
  },
}
const idx = buildPlaceIndex(SAMPLE_INDEX as never)
const words = (text: string) => plain(text).split(' ')
const find = (text: string) => findPlace(idx, words(text), FILLER)?.place.id

afterEach(() => { resetPlacesForTests(); vi.unstubAllGlobals() })

describe('the U.S. place index', () => {
  it('reads a town, with or without its state, the most populous when a name fits several', () => {
    expect(find('Cleveland')).toBe('city:3916000')
    expect(find('cleveland, OH')).toBe('city:3916000')
    expect(find('Cleveland Ohio')).toBe('city:3916000')
    expect(find('cleveland tn')).toBe('city:4715400')
    expect(find('Cleveland, Tennessee')).toBe('city:4715400')
    expect(find('boston')).toBe('city:2507000')
    expect(find('san juan')).toBe('city:7276770')
    // A state named after it that has no town of that name: no place, never the other state's.
    expect(find('cleveland, texas')).toBeUndefined()
  })

  it('finds "St.", "Mt." and "Ft." names spelled either way', () => {
    const saints = buildPlaceIndex({ states: { 27: { state: ['Minnesota', 'MN', 5700000, -94.6, 46.3], counties: [], towns: [['58000', 'St. Paul', 303000, -93.1, 44.95], ['44000', 'Mount Hope', 900, -93, 45]] } } } as never)
    for (const said of ['St. Paul', 'saint paul', 'Saint Paul MN', 'st paul minnesota']) expect(findPlace(saints, words(said), FILLER)?.place.name).toBe('St. Paul')
    expect(suggestPlaces(saints, 'saint p').map(p => p.name)).toEqual(['St. Paul'])
    expect(suggestPlaces(saints, 'moun').map(p => p.name)).toEqual(['Mount Hope'])
    expect(suggestPlaces(saints, 'mt ho').map(p => p.name)).toEqual(['Mount Hope'])
  })

  it('reads town and township governments, their town word typed or not', () => {
    expect(find('South Kingstown')).toBe('city:4400967460')
    expect(find('south kingstown town')).toBe('city:4400967460')
    expect(find('South Kingstown, RI')).toBe('city:4400967460')
    expect(find('Burlington')).toBe('city:3400508950')
    expect(find('burlington township nj')).toBe('city:3400508950')
    expect(findPlace(idx, words('dermatologist in burlington twp'), FILLER)).toMatchObject({ from: 2, to: 4 })
    const list = suggestPlaces(idx, 'burlington tow')
    expect(list.map(p => p.note)).toEqual(['Burlington County, township', 'Burlington County, city', 'Mercer County'])
    expect(suggestPlaces(idx, 'south kings').map(placeLabel)).toEqual(['South Kingstown, RI'])
    expect(placeById('city:4400967460')).toBeNull()
  })

  it('reads counties and states; a city outweighs a state of the same name', () => {
    expect(find('cuyahoga county')).toBe('county:39035')
    expect(find('ohio')).toBe('state:39')
    expect(find('new york')).toBe('city:3651000')
    expect(find('washington')).toBe('state:53')
  })

  it('takes a name after "in" or "near", or when it is all the words; stray words are never a place', () => {
    const at = (text: string) => findPlace(idx, words(text), FILLER)
    expect(at('pediatrician near boston')?.place.id).toBe('city:2507000')
    expect(at('boston')).toMatchObject({ from: 0, to: 1 })
    expect(at('my aunt boston soon')).toBeNull()
  })

  it('reads a ZIP code once its file has loaded', () => {
    expect(find('02903')).toBeUndefined()
    setZipsForTests('0', { '02903': [-71.41, 41.819] })
    expect(find('02903')).toBe('zip:02903')
    expect(find('cardiologist 02903')).toBe('zip:02903')
    expect(placeLabel(placeById('zip:02903')!)).toBe('ZIP 02903')
  })

  it('suggests places by the start of their names, exact and populous first', () => {
    expect(suggestPlaces(idx, 'clev').map(placeLabel)).toEqual(['Cleveland, OH', 'Cleveland, TN'])
    expect(suggestPlaces(idx, 'cleveland t').map(placeLabel)).toEqual(['Cleveland, TN'])
    expect(suggestPlaces(idx, 'cuy').map(placeLabel)).toEqual(['Cuyahoga County, OH'])
    expect(suggestPlaces(idx, 'oh').map(placeLabel)).toEqual(['Ohio'])
    expect(suggestPlaces(idx, 'c')).toEqual([])
    setZipsForTests('0', { '02903': [-71.41, 41.819], '02904': [-71.43, 41.86] })
    expect(suggestPlaces(idx, '0290').map(placeLabel)).toEqual(['ZIP 02903', 'ZIP 02904'])
  })

  it('loads the index once from the site itself, and each border from its own file', async () => {
    const fetcher = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('index.json') ? SAMPLE_INDEX
        : url.endsWith('/39.json') ? { state: { name: 'Ohio', bbox: [0, 0, 1, 1], shape: [] }, counties: { 39035: { name: 'Cuyahoga County', bbox: [0, 0, 1, 1], shape: [] } } }
          : url.endsWith('/39-towns.json') ? { 3916000: { name: 'Cleveland', bbox: [0, 0, 1, 1], shape: [] } } : null,
    }))
    const f = fetcher as unknown as typeof fetch
    await Promise.all([loadPlaceIndex(f), loadPlaceIndex(f)])
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('/map/places/index.json')
    expect((await loadBorder('state:39', f))?.name).toBe('Ohio')
    expect((await loadBorder('county:39035', f))?.name).toBe('Cuyahoga County')
    expect((await loadBorder('city:3916000', f))?.name).toBe('Cleveland')
    // The directory's own town id, with its county in it.
    expect((await loadBorder('town:3903516000', f))?.name).toBe('Cleveland')
    expect(fetcher.mock.calls.map(c => c[0])).toEqual(['/map/places/index.json', '/map/places/borders/39.json', '/map/places/borders/39-towns.json'])
  })
})
