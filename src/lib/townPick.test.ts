import { describe, expect, it } from 'vitest'
import { townPickOf, townRefusal, townRefusalSite, townWire } from './townPick'
import { TEST_PLACES } from '../test/townPicks'
import type { PlaceOption } from './types'

describe('townPickOf', () => {
  it('a town the clinic keeps as typed is picked by its own id and sent as it is', () => {
    const own: PlaceOption = { id: 'own:7', kind: 'town', label: 'Cheyenne', state: 'WY', count: 2, town_id: 7 }
    const pick = townPickOf('own:7', [...TEST_PLACES, own])
    expect(pick).toEqual({ town: 'own:7', place: null, label: 'Cheyenne', location: 'Cheyenne', county: '' })
    expect(townWire(pick!)).toEqual({ town: 'own:7' })
  })
  it('a place names its town, keeps its card, and brings the town’s county', () => {
    expect(townPickOf('place:4103907000:whiteaker', TEST_PLACES)).toEqual({
      town: 'town:4103907000', place: 'place:4103907000:whiteaker',
      label: 'Whiteaker (Eugene)', location: 'Whiteaker (Eugene)', county: 'Lane County',
    })
  })

  it('a place with no county id of its own reads its town’s', () => {
    const rows = TEST_PLACES.map((p) => (p.kind === 'place' ? { ...p, county_id: null } : p))
    expect(townPickOf('place:4103907000:whiteaker', rows)?.county).toBe('Lane County')
  })

  it('a town repeated across the clinic’s states shows its state, but stores the name alone', () => {
    const rows: PlaceOption[] = [
      { id: 'town:5505509280', kind: 'town', label: 'Jefferson, WI', state: 'WI', county_id: '55055', count: 1 },
      { id: 'town:4104708490', kind: 'town', label: 'Jefferson, OR', state: 'OR', county_id: '41047', count: 1 },
      { id: 'county:41047', kind: 'county', label: 'Marion County', state: 'OR', count: 1 },
    ]
    expect(townPickOf('town:4104708490', rows)).toMatchObject({
      label: 'Jefferson, OR', location: 'Jefferson', county: 'Marion County', place: null,
    })
  })

  it('never a county or an area, nor an id not in the list', () => {
    expect(townPickOf('county:41039', TEST_PLACES)).toBeNull()
    expect(townPickOf('town:0000000000', TEST_PLACES)).toBeNull()
  })
})

describe('townWire and townRefusal', () => {
  it('sends place only when one was picked', () => {
    expect(townWire(townPickOf('town:4103907000', TEST_PLACES)!)).toEqual({ town: 'town:4103907000' })
    expect(townWire(townPickOf('place:4103907000:whiteaker', TEST_PLACES)!)).toEqual({
      town: 'town:4103907000', place: 'place:4103907000:whiteaker',
    })
  })

  it('knows the API’s three sentences and nothing else', () => {
    expect(townRefusal('Choose the town from the list.')).toBe('Choose the town from the list.')
    expect(townRefusal(' That town is not on the list yet. Pick one from the list, or ask for it to be added. ')).toBe('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
    expect(townRefusal('That place is not part of the town chosen.')).toBe('That place is not part of the town chosen.')
    expect(townRefusal('Something else went wrong')).toBeNull()
    expect(townRefusal(undefined)).toBeNull()
  })

  it('knows the town sentence as server 1.0.0 says it', () => {
    expect(townRefusal('That town is not on our list yet. Pick one from the list, or ask us to add it.')).toBe('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
  })
})

describe('a refusal that names one location', () => {
  it('reads the sentence alone and the location it names', () => {
    const m = 'locations.1.town: That town is not on the list yet. Pick one from the list, or ask for it to be added.'
    expect(townRefusal(m)).toBe('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
    expect(townRefusalSite(m)).toBe(1)
    expect(townRefusalSite('locations.12.place: That place is not part of the town chosen.')).toBe(12)
  })
  it('names no location for a plain sentence or a town key at the top', () => {
    expect(townRefusalSite('Choose the town from the list.')).toBeNull()
    expect(townRefusalSite('town: Choose the town from the list.')).toBeNull()
  })
})
