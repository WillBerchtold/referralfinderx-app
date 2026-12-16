import { describe, expect, it } from 'vitest'
import {
  crossTypeHint,
  emptyTitle,
  filterByType,
  parseTagWire,
  payloadTagWires,
  pickFromOption,
  pickKey,
  picksToWire,
  savedTagWires,
  showsTagTypes,
  tagPickWord,
} from './searchTags'
import type { SearchTagOption } from './directory'

const OPTIONS: SearchTagOption[] = [
  { value: 'Allergy Immunotherapy', count: 7, type: 'procedure' },
  { value: 'Allergy Skin Testing', count: 9, type: 'test' },
  { value: 'Echocardiography', count: 5, type: 'test' },
  { value: 'Seasonal Allergies', count: 11, type: 'condition' },
  { value: 'Heart Failure', count: 3 },
]

describe('searchTags', () => {
  it('picks an untyped option as any, keeping a colon in the name', () => {
    expect(pickFromOption({ value: 'Heart: Failure', count: 3 })).toEqual({ type: 'any', name: 'Heart: Failure' })
    expect(picksToWire([{ type: 'any', name: 'Heart: Failure' }])).toEqual(['any:Heart: Failure'])
    // Split on the first colon only, so the full name round-trips.
    expect(parseTagWire('any:Heart: Failure')).toEqual({ type: 'any', name: 'Heart: Failure' })
  })

  it('picks a typed option with its type', () => {
    expect(pickFromOption(OPTIONS[0])).toEqual({ type: 'procedure', name: 'Allergy Immunotherapy' })
    expect(pickKey({ type: 'test', name: 'Allergy Skin Testing' })).toBe('test:Allergy Skin Testing')
  })

  it('refuses a wire value with no colon, a bad type or a blank name', () => {
    expect(parseTagWire('Allergy Skin Testing')).toBeNull()
    expect(parseTagWire('bogus:Allergy Skin Testing')).toBeNull()
    expect(parseTagWire('test:')).toBeNull()
    expect(parseTagWire('test:   ')).toBeNull()
    expect(parseTagWire('')).toBeNull()
  })

  it('narrows locally: All shows every option, a type keeps only its own', () => {
    expect(filterByType(OPTIONS, 'all', '')).toEqual(OPTIONS)
    expect(filterByType(OPTIONS, 'procedure', '').map((o) => o.value)).toEqual(['Allergy Immunotherapy'])
    expect(filterByType(OPTIONS, 'all', 'allerg').map((o) => o.value)).toEqual([
      'Allergy Immunotherapy',
      'Allergy Skin Testing',
      'Seasonal Allergies',
    ])
    expect(filterByType(OPTIONS, 'procedure', 'allerg').map((o) => o.value)).toEqual(['Allergy Immunotherapy'])
  })

  it('matches a typed abbreviation on name or abbreviation', () => {
    const opts: SearchTagOption[] = [
      { value: 'Physical Therapy', count: 61, type: 'subspecialty', abbreviation: 'PT' },
      { value: 'Occupational Therapy', count: 18, type: 'subspecialty', abbreviation: 'OT' },
      { value: 'Echocardiography', count: 5, type: 'test' },
    ]
    expect(filterByType(opts, 'all', 'pt').map((o) => o.value)).toEqual(['Physical Therapy'])
    expect(filterByType(opts, 'all', 'OT').map((o) => o.value)).toEqual(['Occupational Therapy'])
    expect(filterByType(opts, 'all', 'therapy').map((o) => o.value)).toEqual([
      'Physical Therapy',
      'Occupational Therapy',
    ])
    expect(filterByType(opts, 'test', 'pt')).toEqual([])
  })

  it('points at another type when the narrowed list is empty', () => {
    expect(crossTypeHint(OPTIONS, 'echo', 'procedure')).toEqual({ name: 'Echocardiography', type: 'test' })
    expect(crossTypeHint(OPTIONS, 'echo', 'all')).toBeUndefined()
    expect(crossTypeHint(OPTIONS, 'zzz', 'procedure')).toBeUndefined()
    expect(crossTypeHint(OPTIONS, '', 'procedure')).toBeUndefined()
  })

  it('skips an untyped match for a typed one that follows', () => {
    const opts: SearchTagOption[] = [
      { value: 'Allergy Care', count: 2 },
      { value: 'Allergy Skin Testing', count: 9, type: 'test' },
    ]
    expect(crossTypeHint(opts, 'allerg', 'procedure')).toEqual({ name: 'Allergy Skin Testing', type: 'test' })
  })

  it('words the empty state as designed', () => {
    expect(emptyTitle('procedure', 'echo')).toBe('No procedures match “echo”.')
    expect(emptyTitle('test', 'echo')).toBe('No tests match “echo”.')
    expect(emptyTitle('all', 'zzz')).toBe('No tags match “zzz”.')
  })

  it('reads a saved payload: tags as-is, an old one as any picks', () => {
    expect(savedTagWires({ tags: ['test:Allergy Skin Testing'] } as never)).toEqual(['test:Allergy Skin Testing'])
    expect(payloadTagWires({ tags: ['test:Allergy Skin Testing'] } as never)).toEqual(['test:Allergy Skin Testing'])
    expect(payloadTagWires({ subspecialties: ['Allergy'] } as never)).toEqual(['any:Allergy'])
    expect(payloadTagWires({} as never)).toEqual([])
  })

  it('words a pick with its type, an any pick by name alone', () => {
    expect(tagPickWord({ type: 'procedure', name: 'Allergy Immunotherapy' })).toBe('Procedure: Allergy Immunotherapy')
    expect(tagPickWord({ type: 'any', name: 'Allergy' })).toBe('Allergy')
  })

  it('shows tag type words for release1 or a held clinic with tag_types', () => {
    expect(showsTagTypes({ release1: true })).toBe(true)
    expect(showsTagTypes({ tag_types: true })).toBe(true)
    expect(showsTagTypes({ release1: true, tag_types: false })).toBe(true)
    expect(showsTagTypes({})).toBe(false)
    expect(showsTagTypes({ release1: false })).toBe(false)
    expect(showsTagTypes({ tag_types: false })).toBe(false)
    expect(showsTagTypes(null)).toBe(false)
    expect(showsTagTypes(undefined)).toBe(false)
  })
})
