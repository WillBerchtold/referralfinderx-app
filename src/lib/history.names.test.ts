import { describe, it, expect } from 'vitest'
import { fieldLabel } from './history'

// One name each: the office's History detail and the review
// queue name a field the way the forms do -- "Office name", "Town" and
// "Spanish spoken" -- never the old "Provider name", "Location" or
// "Spanish-speaking".
describe('history field names (one name each)', () => {
  it('names the office, the town and the Spanish answer as the forms do', () => {
    expect(fieldLabel('provider_name')).toBe('Office name')
    expect(fieldLabel('location')).toBe('Town')
    expect(fieldLabel('spanish')).toBe('Spanish spoken')
  })
})
