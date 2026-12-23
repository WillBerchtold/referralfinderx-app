import { describe, expect, it } from 'vitest'
import { choicesFor, meaningsIn, sayMeaning, specialtyWords } from './everydayWords'
import { NO_PHRASE, readPhrase, type PhraseReading, type PhraseVocabulary } from './phrase'

const town = { id: 'town:5507953000', label: 'Milwaukee' }
/** A clinic's directory, with the specialties and plans a front desk meets. */
const clinic: PhraseVocabulary = {
  specialties: ['Behavioral Health', 'Cardiology', 'Dermatology', 'Endocrinology', 'Neurology', 'Oncology', 'Orthopedics', 'Otolaryngology (ENT)', 'Pediatrics', 'Physical Therapy', 'Podiatry', 'Primary Care', 'Radiology', 'Rheumatology', 'Urology'],
  places: [town],
  plans: ['Aetna', 'Blue Cross Blue Shield PPO', 'UnitedHealthcare', 'UnitedHealthcare Community Plan', 'Medicare', 'Medicaid'],
}
/** One with neither counselors nor a large insurer. */
const small: PhraseVocabulary = { specialties: ['Endocrinology', 'Ophthalmology', 'Physical Therapy'], places: [town], plans: ['Northfield Health Plan', 'Medicare'] }

const says = (reading: PhraseReading) => (reading.said ?? []).map(sayMeaning)

describe('everyday words in a search', () => {
  it('reads another name of a specialty as the name the directory uses', () => {
    for (const [typed, specialty] of [
      ['counselor', 'Behavioral Health'], ['counseling', 'Behavioral Health'], ['mental health', 'Behavioral Health'], ['foot doctor', 'Podiatry'],
      ['ENT', 'Otolaryngology (ENT)'], ['ear, nose & throat', 'Otolaryngology (ENT)'], ['ortho', 'Orthopedics'], ['orthopedic surgeons', 'Orthopedics'],
      ['PT', 'Physical Therapy'], ['derm', 'Dermatology'], ['pcp', 'Primary Care'], ['peds', 'Pediatrics'], ['kids doctor', 'Pediatrics'],
    ]) expect(readPhrase(typed, clinic), typed).toEqual({ ...NO_PHRASE, specialty, rest: [] })
    expect(readPhrase('counselor in Milwaukee, Medicaid', clinic)).toEqual({ ...NO_PHRASE, specialty: 'Behavioral Health', location: town.id, plan: 'Medicaid', rest: [] })
  })

  it('leads a condition, a part of the body or a test to the specialty for it, and says so', () => {
    const diabetes = readPhrase('diabetes doctor in Milwaukee', clinic)
    expect(diabetes).toMatchObject({ specialty: 'Endocrinology', location: town.id, rest: [] })
    expect(says(diabetes)).toEqual(['Diabetes: showing Endocrinology, which treats this.'])
    expect(says(readPhrase('x ray', clinic))).toEqual(['X-ray: showing Radiology, which does this.'])
    expect(says(readPhrase('psychiatrist', clinic))).toEqual(['Psychiatrist: showing Behavioral Health, which includes this.'])
    expect(readPhrase('pediatric diabetes', clinic)).toMatchObject({ specialty: 'Endocrinology', children: true, rest: [] })
  })

  it('asks where several specialties fit, and chooses none', () => {
    const arthritis = readPhrase('arthritis', clinic)
    expect(arthritis).toMatchObject({ specialty: null, rest: [] })
    expect(says(arthritis)).toEqual(['Choose the specialty for “arthritis”: Rheumatology or Orthopedics.'])
    // Two words together: what both lead to, else either.
    expect(readPhrase('knee arthritis', clinic).specialty).toBe('Orthopedics')
    expect(says(readPhrase('prostate cancer', clinic))).toEqual(['Choose the specialty for “prostate cancer”: Urology or Oncology.'])
    // A word that may mean several is never settled by there being only one here.
    expect(readPhrase('therapist', small).specialty).toBeNull()
    expect(says(readPhrase('therapist', small))).toEqual(['“Therapist” can mean more than one specialty. This directory has Physical Therapy.'])
    expect(readPhrase('mental health therapist', clinic)).toMatchObject({ specialty: 'Behavioral Health', rest: [] })
  })

  it('says when the directory has nothing for a word it understands', () => {
    const counselor = readPhrase('counselor in Milwaukee', small)
    expect(counselor).toMatchObject({ specialty: null, location: town.id, rest: [] })
    expect(says(counselor)).toEqual(['This directory has no offices under Behavioral Health (“counselor”).'])
    expect(says(readPhrase('blue cross', small))).toEqual(['No plan in this directory has “Blue Cross” in its name. See every plan in Filters.'])
    // A Medicare Advantage plan is not Medicare.
    expect(readPhrase('medicare advantage', small).plan).toBeNull()
    // Lists that have not arrived say nothing about the directory.
    expect(readPhrase('counselor', { specialties: [], places: [], plans: [] })).toEqual({ ...NO_PHRASE, rest: ['counselor'] })
  })

  it('reads the short name of an insurer where one plan has it, and asks where several do', () => {
    for (const typed of ['blue cross', 'bluecross', 'BCBS', 'blue shield', 'blue cross/blue shield'])
      expect(readPhrase(typed, clinic), typed).toMatchObject({ plan: 'Blue Cross Blue Shield PPO', rest: [] })
    expect(says(readPhrase('BCBS', clinic))).toEqual(['BCBS: showing Blue Cross Blue Shield PPO.'])
    expect(readPhrase('UHC', clinic)).toMatchObject({ plan: null, rest: [] })
    expect(says(readPhrase('UHC', clinic))).toEqual(['Choose the plan for “UHC”: UnitedHealthcare or UnitedHealthcare Community Plan.'])
  })

  it('finds a state’s Medicaid by the word medicaid, whatever the list calls the plan', () => {
    const inState = (...plans: string[]): PhraseVocabulary => ({ ...clinic, plans: ['Aetna — Medicare', ...plans] })
    for (const typed of ['medicaid', 'BadgerCare', 'medical assistance'])
      expect(readPhrase(`cardiology ${typed} in milwaukee`, inState('Wisconsin Medicaid')), typed)
        .toMatchObject({ specialty: 'Cardiology', location: town.id, plan: 'Wisconsin Medicaid', rest: [] })
    // The directory's own name comes first; where two states' plans fit, the person chooses.
    expect(readPhrase('medicaid', inState('Medicaid', 'Wisconsin Medicaid')).plan).toBe('Medicaid')
    expect(says(readPhrase('medicaid', inState('Illinois Medicaid', 'Wisconsin Medicaid')))).toEqual(['Choose the plan for “medicaid”: Illinois Medicaid or Wisconsin Medicaid.'])
  })

  it('leaves out what has no clear meaning, and words beside a specialty that change nothing', () => {
    for (const typed of ['surgeon', 'pain']) expect(readPhrase(typed, clinic), typed).toEqual({ ...NO_PHRASE, rest: [typed] })
    expect(readPhrase('cardiologist for migraines', clinic)).toMatchObject({ specialty: 'Cardiology', rest: ['migraines'] })
  })

  it('leaves a town its name', () => {
    const census: PhraseVocabulary = { ...clinic, findPlace: words => {
      const from = words.indexOf('sleepy')
      return from < 0 ? null : { id: 'city:2760368', from, to: from + 2 }
    } }
    expect(readPhrase('dermatologist in Sleepy Eye', census)).toEqual({ ...NO_PHRASE, specialty: 'Dermatology', location: 'city:2760368', rest: [] })
  })

  it('keeps one meaning for a word two of the directory\'s specialties share: the person chooses', () => {
    const eyes = { ...small, specialties: ['Ophthalmology', 'Optometry'] }
    expect(says(readPhrase('eye doctor', eyes))).toEqual(['Choose the specialty for “eye doctor”: Ophthalmology or Optometry.'])
    expect(readPhrase('primary care', { ...small, specialties: ['Family Medicine', 'Primary Care'] }).specialty).toBe('Primary Care')
    expect(specialtyWords('Family Medicine')).toContain('primary care')
  })

  it('offers choices for the start of a word', () => {
    const meanings = meaningsIn(clinic.specialties, clinic.plans)
    expect(choicesFor('couns', meanings)).toEqual([{ value: 'Behavioral Health' }])
    expect(choicesFor('diab', meanings)).toContainEqual({ value: 'Endocrinology', why: 'Treats diabetes' })
    expect(choicesFor('bcbs', meanings)).toEqual([{ value: 'Blue Cross Blue Shield PPO' }])
    expect(choicesFor('zzz', meanings)).toEqual([])
  })
})
