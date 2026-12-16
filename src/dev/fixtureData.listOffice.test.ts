import { describe, expect, it } from 'vitest'
import { historyEvents, wexmoorPhysicalTherapyCenter } from './fixtureData'

// The office a clinic's list added takes only name,
// specialty, town, phone and fax from the list, so its record leaves the booking delay empty, as it does new
// patients, Spanish and the insurance plans.
describe('the office added from a clinic list', () => {
  it('has no booking delay, no new-patients answer, no Spanish answer and no plans', () => {
    const o = wexmoorPhysicalTherapyCenter
    expect(o.booking_delay).toBe('')
    expect(o.new_patients).toBe('unknown')
    expect(o.spanish).toBe('unknown')
    expect(o.notes).toBe('')
  })

  it('has a history row that lists the same fields as the record: name, specialty, subspecialty, town, phone, fax', () => {
    const row = historyEvents.find((h) => h.id === 'hist-list-1')
    expect(row?.changes.map((c) => c.field)).toEqual(['provider_name', 'specialty', 'subspecialty', 'location', 'phone', 'fax'])
    expect(row?.changes.find((c) => c.field === 'subspecialty')?.after).toBe(wexmoorPhysicalTherapyCenter.subspecialty)
  })
})
