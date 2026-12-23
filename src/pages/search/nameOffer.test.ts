import { describe, expect, it } from 'vitest'
import { NO_PHRASE, type PhraseVocabulary } from '../../lib/phrase'
import { offerFor } from './nameOffer'

const lists: PhraseVocabulary = {
  specialties: ['Cardiology', 'Nephrology', 'Behavioral Health', 'Physical Therapy'],
  places: [{ id: 'town:5507953000', label: 'Milwaukee, WI', state: 'WI' }, { id: 'county:55079', label: 'Milwaukee County', state: 'WI' }],
  plans: ['Northfield Health Plan', 'Medicaid'],
}
const offer = (text: string, takingAlone = true) => offerFor(text, lists, takingAlone)
/** The line as it reads on the page. */
const words = (text: string) => offer(text)?.line.map((part) => typeof part === 'string' ? part : `[${part.label}]`).join('') ?? null

describe('what the words in the name box say besides a name', () => {
  it('offers the specialty, place, plan and the rest as one thing to press', () => {
    expect(words('kidney doctor')).toBe('[Show Nephrology offices]')
    expect(offer('kidney doctor')?.enter).toEqual({ ...NO_PHRASE, specialty: 'Nephrology' })
    expect(words('Milwaukee')).toBe('[Show offices in Milwaukee]')
    expect(words('heart doctor in Milwaukee who takes Northfield')).toBe('[Show Cardiology offices in Milwaukee that take Northfield Health Plan]')
    expect(words('pediatric cardiologist medicaid spanish taking new patients'))
      .toBe('[Show Cardiology offices that see children, take Medicaid, speak Spanish and are taking new patients]')
  })

  it('says every word it does not use, a distance and a missing specialty or plan too', () => {
    expect(words('riverbend cardiology')).toBe('[Show Cardiology offices] Not used: riverbend.')
    expect(words('riverbend cardiology tomorrow')).toBe('[Show Cardiology offices] Not used: riverbend, tomorrow.')
    expect(words('cardiology within 5 miles of milwaukee')).toBe('[Show Cardiology offices in Milwaukee] Not used: 5 miles.')
    expect(offer('cardiology within 5 miles of milwaukee')?.enter?.within).toBeNull()
    expect(words('cardiology near milwaukee')).toBe('[Show Cardiology offices in Milwaukee]')
    expect(words('dermatologist milwaukee')).toBe('[Show offices in Milwaukee] Not used: dermatologist.')
  })

  it('asks as the reader asks where a word has two meanings, and leaves the choice to the person', () => {
    expect(words('therapy')).toBe('Choose the specialty for “therapy”: [Behavioral Health] or [Physical Therapy].')
    expect(offer('therapy')?.enter).toBeNull()
    expect(offer('therapy')?.line[1]).toEqual({ label: 'Behavioral Health', filters: { ...NO_PHRASE, specialty: 'Behavioral Health' } })
    // Too long for one line: nothing.
    expect(words('therapy quarrywyn riverbend')).toBeNull()
  })

  it('offers nothing where the words name nothing, or only what the page cannot list alone', () => {
    for (const text of ['', '  ', 'Quarrywyn', 'chest pain', '4145550142']) expect(offer(text)).toBeNull()
    expect(words('taking new patients')).toBe('[Show offices that are taking new patients]')
    expect(offer('taking new patients', false)).toBeNull()
    expect(offer('cardiology taking new patients', false)?.enter).toMatchObject({ specialty: 'Cardiology', taking: true })
  })

  it('never reads text that looks like a patient’s details', () => {
    expect(offer('cardiology DOB 01/02/1980')).toBeNull()
  })
})
