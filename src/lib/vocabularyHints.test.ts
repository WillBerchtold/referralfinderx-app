import { describe, expect, it } from 'vitest'
import { exactMatch, jointNames, noteByValue, promptFor } from './vocabularyHints'
import type { VocabularyMatch } from './types'

/**
 * Client-side reading of
 * `GET /vocabulary/suggest` answers — the exact entry, look-alike notes,
 * the chosen-tag prompt, and joint (two-for-one) names.
 */
function match(over: Partial<VocabularyMatch>): VocabularyMatch {
  return {
    key: 'specialty:obstetrics-and-gynecology',
    canonical: 'Obstetrics and Gynecology',
    kind: 'specialty',
    rule: 'canonical',
    matched: 'OBGYN',
    stands_for: [],
    note: '',
    look_alikes: [],
    exact: false,
    ...over,
  }
}

const OBGYN = match({ exact: true })
const GI = match({ key: 'specialty:gastroenterology', canonical: 'Gastroenterology', exact: false })
const PT_OT = match({
  key: 'joint:pt-ot',
  canonical: 'PT/OT',
  rule: 'joint',
  matched: 'PT/OT',
  stands_for: [
    { key: 'specialty:physical-therapy', canonical: 'Physical Therapy' },
    { key: 'specialty:occupational-therapy', canonical: 'Occupational Therapy' },
  ],
  exact: true,
})
const ALLERGY = match({
  key: 'specialty:allergy',
  canonical: 'Allergy',
  matched: 'Allergy',
  note:
    'Allergy is the specialty. Allergy shots are the procedure Allergy Immunotherapy. ' +
    'Hay fever is the condition Seasonal Allergies; ENT offices treat it too.',
  look_alikes: [
    { key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure' },
    { key: 'condition:seasonal-allergies', canonical: 'Seasonal Allergies', kind: 'condition' },
  ],
  exact: true,
})
const EATING = match({
  key: 'condition:eating-disorders',
  canonical: 'Eating Disorders',
  kind: 'condition',
  matched: 'Eating Disorders',
  note: 'Name the specific eating disorder in the office\u2019s notes, not as another condition.',
  look_alikes: [],
  exact: true,
})

describe('exactMatch', () => {
  it('returns the exact non-joint entry', () => {
    expect(exactMatch([GI, OBGYN])).toBe(OBGYN)
  })

  it('returns the exact joint entry too', () => {
    expect(exactMatch([GI, PT_OT])).toBe(PT_OT)
  })

  it('is undefined when nothing is exact', () => {
    expect(exactMatch([GI])).toBeUndefined()
    expect(exactMatch([])).toBeUndefined()
  })
})

describe('noteByValue', () => {
  it('maps canonical to note, look-alikes or bare (Eating Disorders shows in Search)', () => {
    const byValue = noteByValue([OBGYN, ALLERGY, EATING])
    expect(byValue.get('Allergy')).toBe(
      'Allergy is the specialty. Allergy shots are the procedure Allergy Immunotherapy. ' +
        'Hay fever is the condition Seasonal Allergies; ENT offices treat it too.',
    )
    // Eating Disorders has a note but no look-alikes: the Search Tags box
    // shows its one-line note under the option (no Go-to-notes button).
    expect(byValue.get('Eating Disorders')).toBe(
      'Name the specific eating disorder in the office\u2019s notes, not as another condition.',
    )
    expect(byValue.has('Obstetrics and Gynecology')).toBe(false)
  })
})

describe('promptFor', () => {
  it('returns the note when it has no look-alikes (Eating Disorders)', () => {
    expect(promptFor(EATING)).toBe(
      'Name the specific eating disorder in the office\u2019s notes, not as another condition.',
    )
  })

  it('is undefined for a look-alike note, a missing note, or no match', () => {
    expect(promptFor(ALLERGY)).toBeUndefined()
    expect(promptFor(OBGYN)).toBeUndefined()
    expect(promptFor(undefined)).toBeUndefined()
  })
})

describe('jointNames', () => {
  it('returns the stood-for names for a joint entry', () => {
    expect(jointNames(PT_OT)).toEqual(['Physical Therapy', 'Occupational Therapy'])
  })

  it('is empty for a non-joint entry or no match', () => {
    expect(jointNames(OBGYN)).toEqual([])
    expect(jointNames(undefined)).toEqual([])
  })
})
