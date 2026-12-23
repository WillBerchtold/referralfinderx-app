import { describe, expect, it } from 'vitest'
import { NO_PHRASE, readPhrase, type PhraseVocabulary } from '../../lib/phrase'
import { buildPlaceIndex } from '../../map/placeIndex'
import { suggest } from './suggest'

const idx = buildPlaceIndex({ states: {
  39: { state: ['Ohio', 'OH', 11900000, -82.67, 40.19], counties: [], towns: [['16000', 'Cleveland', 362000, -81.68, 41.48]] },
  47: { state: ['Tennessee', 'TN', 7200000, -86.35, 35.86], counties: [], towns: [['15400', 'Cleveland', 47000, -84.88, 35.18]] },
  '04': { state: ['Arizona', 'AZ', 7600000, -111.93, 34.17], counties: [], towns: [['02430', 'Anthem', 22584, -112.13, 33.85]] },
  '05': { state: ['Arkansas', 'AR', 3000000, -92.4, 34.9], counties: [], towns: [['18790', 'Dermott', 2000, -91.43, 33.52]] },
} } as never)
const lists: PhraseVocabulary = { specialties: ['Cardiology', 'Dermatology'], places: [], plans: ['Medicare', 'Northfield Health Plan'] }
const run = (text: string) => suggest(text, readPhrase(text, lists), lists, idx, [])

describe('suggestions', () => {
  it('offers every place a name fits, the most populous first, each with the whole search', () => {
    const list = run('cardiologist in clev')
    expect(list.map(s => s.label)).toEqual(['Cleveland, OH', 'Cleveland, TN'])
    expect(list[1].filters).toEqual({ ...NO_PHRASE, specialty: 'Cardiology', location: 'city:4715400' })
  })

  it('puts a specialty before a town when no "in" comes first', () => {
    expect(run('derm').map(s => s.kind)).toEqual(['specialty', 'place'])
    expect(run('in derm').map(s => s.kind)).toEqual(['place'])
  })

  it('offers the specialty a condition leads to, and no town for a word it understands', () => {
    expect(run('ecz').map(s => [s.label, s.detail])).toEqual([['Dermatology', 'Treats eczema']])
    const heart = run('heart')
    expect(heart.map(s => s.label)).toEqual([])
    const plans = { ...lists, plans: ['Blue Cross Gold', 'Blue Cross Silver'] }
    expect(suggest('bcbs', readPhrase('bcbs', plans), plans, idx, []).map(s => s.label)).toEqual(['Blue Cross Gold', 'Blue Cross Silver'])
  })

  it('keeps a condition with the town or the plan that finishes the request', () => {
    expect(run('eczema in clev')[0].filters).toEqual({ ...NO_PHRASE, specialty: 'Dermatology', location: 'city:3916000' })
    expect(run('eczema clev').map(s => [s.label, s.filters?.specialty])).toEqual([['Cleveland, OH', 'Dermatology'], ['Cleveland, TN', 'Dermatology']])
    expect(run('eczema takes north').map(s => s.filters)).toEqual([{ ...NO_PHRASE, specialty: 'Dermatology', plan: 'Northfield Health Plan' }])
  })

  it('offers the town an insurer\'s name also is', () => {
    expect(run('anthem').map(s => s.label)).toEqual(['Anthem, AZ'])
  })

  it('offers no specialty for what may need help at once, nor for a condition with other words after it', () => {
    for (const typed of ['heart attack', 'chest pain', 'skin closing', 'cardiologist chest pain']) expect(run(typed), typed).toEqual([])
    expect(run('heart attack in clev')[0].filters).toEqual({ ...NO_PHRASE, location: 'city:3916000' })
  })

  it('offers plans after "takes", and offices by name', () => {
    expect(run('cardiologist who takes north').map(s => s.label)).toEqual(['Northfield Health Plan'])
    const office = { id: 3, name: 'Clevedon Group', detail: 'Cardiology · Columbus, OH', location: 'Columbus, OH' }
    expect(suggest('cleve', readPhrase('cleve', lists), lists, idx, [office]).map(s => s.kind)).toEqual(['place', 'place', 'office'])
  })

  it('keeps the page\'s place in a specialty or a plan, and looks around a place typed after near', () => {
    const page = { ...NO_PHRASE, location: 'city:3916000', within: 5 }
    const from = (text: string) => suggest(text, readPhrase(text, lists), lists, idx, [], undefined, page)
    expect(from('derm')[0].filters).toEqual({ ...page, specialty: 'Dermatology' })
    expect(from('medic')[0].filters).toEqual({ ...page, plan: 'Medicare' })
    expect(from('near clev')[0].filters).toEqual({ ...NO_PHRASE, location: 'city:3916000', within: 10 })
    expect(from('within 3 miles of clev')[0].filters).toEqual({ ...NO_PHRASE, location: 'city:3916000', within: 3 })
    expect(from('in clev')[0].filters).toEqual({ ...NO_PHRASE, location: 'city:3916000' })
  })
})
