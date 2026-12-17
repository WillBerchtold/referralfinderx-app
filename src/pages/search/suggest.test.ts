import { describe, expect, it } from 'vitest'
import { readPhrase, type PhraseVocabulary } from '../../lib/phrase'
import { buildPlaceIndex } from '../../map/placeIndex'
import { suggest } from './suggest'

const idx = buildPlaceIndex({ states: {
  39: { state: ['Ohio', 'OH', 11900000, -82.67, 40.19], counties: [], towns: [['16000', 'Cleveland', 362000, -81.68, 41.48]] },
  47: { state: ['Tennessee', 'TN', 7200000, -86.35, 35.86], counties: [], towns: [['15400', 'Cleveland', 47000, -84.88, 35.18]] },
  '05': { state: ['Arkansas', 'AR', 3000000, -92.4, 34.9], counties: [], towns: [['18790', 'Dermott', 2000, -91.43, 33.52]] },
} } as never)
const lists: PhraseVocabulary = { specialties: ['Cardiology', 'Dermatology'], places: [], plans: ['Medicare', 'Northfield Health Plan'] }
const run = (text: string) => suggest(text, readPhrase(text, lists), lists, idx, [])

describe('suggestions', () => {
  it('offers every place a name fits, the most populous first, each with the whole search', () => {
    const list = run('cardiologist in clev')
    expect(list.map(s => s.label)).toEqual(['Cleveland, OH', 'Cleveland, TN'])
    expect(list[1].filters).toEqual({ specialty: 'Cardiology', location: 'city:4715400', plan: null, taking: false })
  })

  it('puts a specialty before a town when no "in" comes first', () => {
    expect(run('derm').map(s => s.kind)).toEqual(['specialty', 'place'])
    expect(run('in derm').map(s => s.kind)).toEqual(['place'])
  })

  it('offers plans after "takes", and offices by name', () => {
    expect(run('cardiologist who takes north').map(s => s.label)).toEqual(['Northfield Health Plan'])
    const office = { id: 3, name: 'Clevedon Group', detail: 'Cardiology · Columbus, OH', location: 'Columbus, OH' }
    expect(suggest('cleve', readPhrase('cleve', lists), lists, idx, [office]).map(s => s.kind)).toEqual(['place', 'place', 'office'])
  })
})
