import { describe, expect, it, beforeEach } from 'vitest'
import {
  convertLegacyLocations, forgetPlaceLabels, groupPlaces, isPlaceId, legacyTexts, placeLabels, placeWord,
  queryVariants, rememberPlaceLabels, townOfPlaceId,
} from './places'
import type { PlaceOption } from './types'

const o = (id: string, kind: PlaceOption['kind'], label: string, state: string, extra: Partial<PlaceOption> = {}): PlaceOption =>
  ({ id, kind, label, state, count: 1, ...extra })

const EUGENE = o('town:4103907000', 'town', 'Eugene', 'OR', { county_id: '41039' })
const WHITEAKER = o('place:4103907000:whiteaker', 'place', 'Whiteaker (Eugene)', 'OR', { parent: 'town:4103907000' })
const SALEM_LAKES = o('town:5505967460', 'town', 'Salem Lakes', 'WI', { county_id: '55059' })
const TREVOR = o('place:5505967460:trevor', 'place', 'Trevor (Salem Lakes)', 'WI')
const JEFFERSON_WI = o('town:5505509280', 'town', 'Jefferson', 'WI', { county_id: '55055' })
const JEFFERSON_OR = o('town:4104708490', 'town', 'Jefferson', 'OR', { county_id: '41047' })
const LANE = o('county:41039', 'county', 'Lane County', 'OR')
const JEFFERSON_CO_WI = o('county:55055', 'county', 'Jefferson County', 'WI')
const JEFFERSON_CO_OR = o('county:41031', 'county', 'Jefferson County', 'OR')
const JOSEPHINE = o('county:41033', 'county', 'Josephine County', 'OR')
const AREA = o('area:7', 'area', 'Bracklewood Valley', 'WI')
const ALL = [EUGENE, WHITEAKER, SALEM_LAKES, TREVOR, JEFFERSON_WI, JEFFERSON_OR, LANE, JEFFERSON_CO_WI, JEFFERSON_CO_OR, JOSEPHINE, AREA]

const flat = (query: string, opts = ALL) =>
  groupPlaces(opts, query).groups.map((g) => [g.title, g.rows.map((r) => `${'  '.repeat(r.depth)}${r.label}`)])

describe('typed ids', () => {
  it('tells typed ids from legacy text', () => {
    expect(isPlaceId('town:4103907000')).toBe(true)
    expect(isPlaceId('county:41039')).toBe(true)
    expect(isPlaceId('place:4103907000:whiteaker')).toBe(true)
    expect(isPlaceId('area:12')).toBe(true)
    expect(isPlaceId('Waukesha')).toBe(false)
    expect(isPlaceId('town:')).toBe(false)
    expect(isPlaceId('Madras, OR')).toBe(false)
    expect(townOfPlaceId('place:4103907000:whiteaker')).toBe('town:4103907000')
  })
})

describe('a town the clinic keeps as typed', () => {
  const cheyenne: PlaceOption = { id: 'own:7', kind: 'town', label: 'Cheyenne', state: 'WY', count: 2, town_id: 7 }

  it('is a typed id, a town on screen, and stays typed through the old-text conversion', () => {
    expect(isPlaceId('own:7')).toBe(true)
    expect(isPlaceId('own:0')).toBe(false)
    expect(isPlaceId('own:x')).toBe(false)
    expect(placeWord('own:99')).toBe('a town')
    expect(convertLegacyLocations(['own:7', 'Laramie'], { Laramie: [] })).toEqual(['own:7', 'Laramie'])
    expect(legacyTexts(['own:7', 'Laramie'])).toEqual(['Laramie'])
  })

  it('is listed under Towns with its count, found by its name', () => {
    expect(flat('chey', [...ALL, cheyenne])).toEqual([['Towns', ['Cheyenne']]])
  })
})

describe('grouping', () => {
  it('lists Areas, Counties, Towns, each A-Z, with a town’s places indented under it', () => {
    expect(flat('')).toEqual([
      ['Areas', ['Bracklewood Valley']],
      ['Counties', ['Jefferson County, OR', 'Jefferson County, WI', 'Josephine County', 'Lane County']],
      ['Towns', ['Eugene', '  Whiteaker (Eugene)', 'Jefferson, OR', 'Jefferson, WI', 'Salem Lakes', '  Trevor (Salem Lakes)']],
    ])
  })

  it('a form can offer towns and places only', () => {
    const { groups } = groupPlaces(ALL, '', { kinds: ['town', 'place'] })
    expect(groups.map((g) => g.title)).toEqual(['Towns'])
  })

  it('caps the rows and says how many more there are', () => {
    const many = Array.from({ length: 60 }, (_, i) => o(`town:${1000 + i}`, 'town', `Town ${String(i).padStart(2, '0')}`, 'WI'))
    const { groups, hidden } = groupPlaces(many, '')
    expect(groups[0].rows).toHaveLength(50)
    expect(hidden).toBe(10)
  })
})

describe('name search', () => {
  it('“Whit” finds Whiteaker (Eugene) and Eugene', () => {
    expect(queryVariants('Mt Horeb')).toContain('mount horeb')
    expect(flat('Whit')).toEqual([['Towns', ['Eugene', '  Whiteaker (Eugene)']]])
  })

  it('“Whiteaker” finds the same', () => {
    expect(flat('Whiteaker')).toEqual([['Towns', ['Eugene', '  Whiteaker (Eugene)']]])
  })

  it('a town found by its own name brings its places', () => {
    expect(flat('eug')).toEqual([['Towns', ['Eugene', '  Whiteaker (Eugene)']]])
  })

  it('“Trevor” finds Trevor (Salem Lakes) under Salem Lakes', () => {
    expect(flat('trevor')).toEqual([['Towns', ['Salem Lakes', '  Trevor (Salem Lakes)']]])
  })

  it('“Jefferson” finds the counties and both towns, each told apart', () => {
    expect(flat('Jefferson')).toEqual([
      ['Counties', ['Jefferson County, OR', 'Jefferson County, WI']],
      ['Towns', ['Jefferson, OR', 'Jefferson, WI']],
    ])
  })

  it('short forms work both ways and ignore dots and case', () => {
    const mt = [o('town:1', 'town', 'Mount Horeb', 'WI'), o('town:2', 'town', 'St. Johns', 'AZ')]
    expect(flat('mt horeb', mt)).toEqual([['Towns', ['Mount Horeb']]])
    expect(flat('saint johns', mt)).toEqual([['Towns', ['St. Johns']]])
    expect(flat('ST JOHNS', mt)).toEqual([['Towns', ['St. Johns']]])
  })
})

describe('labels', () => {
  it('a name in two of the clinic’s states shows its state', () => {
    const labels = placeLabels([JEFFERSON_WI, JEFFERSON_OR])
    expect(labels.get(JEFFERSON_WI.id)).toBe('Jefferson, WI')
    expect(labels.get(JEFFERSON_OR.id)).toBe('Jefferson, OR')
  })

  it('keeps a state the API already added, never twice', () => {
    const labels = placeLabels([{ ...JEFFERSON_WI, label: 'Jefferson, WI' }, { ...JEFFERSON_OR, label: 'Jefferson, OR' }])
    expect(labels.get(JEFFERSON_WI.id)).toBe('Jefferson, WI')
  })

  it('a name in one state only reads bare', () => {
    expect(placeLabels([EUGENE, JEFFERSON_WI]).get(JEFFERSON_WI.id)).toBe('Jefferson')
  })

  it('a name repeated inside one state shows its county, from the label', () => {
    const a = o('town:4200105880', 'town', 'Berwick, Adams County', 'PA')
    const b = o('town:4203705888', 'town', 'Berwick, Columbia County', 'PA')
    const labels = placeLabels([a, b])
    expect(labels.get(a.id)).toBe('Berwick, Adams County')
    expect(labels.get(b.id)).toBe('Berwick, Columbia County')
  })

  it('a name repeated inside one state with a bare label gets its county from the county option', () => {
    const adams = o('county:42001', 'county', 'Adams County', 'PA')
    const columbia = o('county:42037', 'county', 'Columbia County', 'PA')
    const a = o('town:4200105880', 'town', 'Berwick', 'PA', { county_id: '42001' })
    const b = o('town:4203705888', 'town', 'Berwick', 'PA', { county_id: 'county:42037' })
    const labels = placeLabels([adams, columbia, a, b])
    expect(labels.get(a.id)).toBe('Berwick, Adams County')
    expect(labels.get(b.id)).toBe('Berwick, Columbia County')
  })
})

describe('words for a value', () => {
  beforeEach(() => forgetPlaceLabels())

  it('reads a remembered label, legacy text as typed, and never prints an id', () => {
    rememberPlaceLabels(placeLabels(ALL))
    expect(placeWord('town:4103907000')).toBe('Eugene')
    expect(placeWord('Waukesha')).toBe('Waukesha')
    forgetPlaceLabels()
    expect(placeWord('town:4103907000')).toBe('a town')
    expect(placeWord('county:41039')).toBe('a county')
    expect(placeWord('area:7')).toBe('an area')
    expect(placeWord('place:4103907000:whiteaker')).toBe('Whiteaker')
  })
})

describe('old text values', () => {
  const legacy = {
    Waukesha: ['town:5513359000', 'county:55133'],
    jefferson: ['town:5505509280', 'town:4104708490', 'county:55055'],
    Nowhere: [],
  }

  it('picks out the legacy text', () => {
    expect(legacyTexts(['town:1', 'Waukesha', 'Waukesha', 'area:2', ' '])).toEqual(['Waukesha'])
  })

  it('maps each text to every id it names, keeps ids and order, and keeps an unknown text', () => {
    expect(convertLegacyLocations(['Waukesha', 'town:4103907000', 'Jefferson', 'Nowhere', 'Elsewhere'], legacy)).toEqual([
      'town:5513359000', 'county:55133', 'town:4103907000',
      'town:5505509280', 'town:4104708490', 'county:55055', 'Nowhere', 'Elsewhere',
    ])
  })

  it('never repeats an id', () => {
    expect(convertLegacyLocations(['town:5513359000', 'Waukesha'], legacy)).toEqual(['town:5513359000', 'county:55133'])
  })
})
