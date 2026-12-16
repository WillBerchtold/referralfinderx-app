import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: { auth: { getSession: vi.fn(() => Promise.resolve({ data: { session: null } })) } } }))

import { filterCountsOf } from './api'

// The filter-counts answer as Search reads it. A list or
// a count the answer leaves out reads as none (no count drawn), never zero.

describe('filterCountsOf', () => {
  it('reads the contract’s shape (the API FilterCountsOut)', () => {
    expect(filterCountsOf({
      insurances: [{ value: 'Ashcombe Health', count: 12 }],
      towns: [{ value: 'Twin Lakes', count: 4 }],
      counties: [{ value: 'Kenosha', count: 9 }],
      specialties: [{ value: 'Cardiology', count: 7 }],
      new_patients: 30, new_patients_taking: 26, spanish: 1, include_closed: 2,
    })).toEqual({
      insurances: [{ value: 'Ashcombe Health', count: 12, id: null }],
      towns: [{ value: 'Twin Lakes', count: 4, id: null }],
      counties: [{ value: 'Kenosha', count: 9, id: null }],
      specialties: [{ value: 'Cardiology', count: 7, id: null }],
      new_patients: 30, new_patients_taking: 26, spanish: 1, include_closed: 2,
    })
  })

  it('a plan named by `name` and the alternative keys read the same; junk rows are dropped', () => {
    const c = filterCountsOf({ insurance_plans: [{ id: 3, name: 'Ashcombe Health', count: 5 }, { name: '', count: 1 }, { value: 'X', count: -2 }], regions: [], closed: 4 })
    expect(c.insurances).toEqual([{ id: 3, value: 'Ashcombe Health', count: 5 }])
    expect(c.include_closed).toBe(4)
  })

  it('anything missing is "no count" (-1 or []), never 0', () => {
    expect(filterCountsOf(null)).toEqual({ insurances: [], towns: [], counties: [], specialties: [], new_patients: -1, new_patients_taking: -1, spanish: -1, include_closed: -1 })
    expect(filterCountsOf({ spanish: 'many' }).spanish).toBe(-1)
  })

  it('an older answer without specialties draws no Specialty counts (never "0 offices")', () => {
    expect(filterCountsOf({ insurances: [], towns: [], counties: [], new_patients: 1, spanish: 1, include_closed: 0 }).specialties).toEqual([])
  })
})
