import { describe, it, expect } from 'vitest'
import { CHANGE_TYPES, changeTypeLabel, fieldLabel } from './history'

// The review queue labels the ages row "Ages seen" (`FIELD_LABELS`), and
// `CHANGE_TYPES` gains `clinic_seed`, the seed's history row, shown as "Set
// from the clinic's own records". The Pedi mark keeps its old label for
// requests filed before the seed.
describe('the ages vocabulary', () => {
  it('names the age_ranges key "Ages seen", and the clear flag in words', () => {
    expect(fieldLabel('age_ranges')).toBe('Ages seen')
    expect(fieldLabel('age_ranges_cleared')).toBe('Clear all ages')
    expect(fieldLabel('pedi')).toBe('Pediatric')
  })

  it('knows the seed\'s history row and says what it was', () => {
    expect(CHANGE_TYPES).toContain('clinic_seed')
    expect(changeTypeLabel('clinic_seed')).toBe("Set from the clinic's own records")
  })
})
