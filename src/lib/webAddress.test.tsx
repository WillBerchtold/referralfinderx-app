import { describe, expect, it } from 'vitest'
import { isGroupName, normaliseWebAddress, refusedLeadKeys } from './webAddress'

// The client check mirrors the API's `clean_url` and `_clean_text`.
describe('webAddress mirrors the server', () => {
  it('adds https:// only when no scheme was typed, and trims', () => {
    expect(normaliseWebAddress('  harborlane.example ')).toBe('https://harborlane.example')
    expect(normaliseWebAddress('http://harborlane.example/a')).toBe('http://harborlane.example/a')
    expect(normaliseWebAddress('harborlane.example:8080/x?y=1')).toBe('https://harborlane.example:8080/x?y=1')
  })
  it('refuses what clean_url refuses', () => {
    for (const bad of ['', 'word', 'http://', 'ftp://harborlane.example', 'javascript:alert(1)', 'a@example.org',
      "harborlane.example/it's", 'harborlane.example/a b', 'harborlane.example/<x>', 'harborlane.example/a\\b',
      'harborlane.example:99999', 'a..example', '-a.example', `https://harborlane.example/${'a'.repeat(300)}`]) {
      expect(normaliseWebAddress(bad), bad).toBeNull()
    }
  })
  it('group name is 2 to 120 plain characters', () => {
    expect(isGroupName('A')).toBe(false)
    expect(isGroupName('AB')).toBe(true)
    expect(isGroupName('x'.repeat(120))).toBe(true)
    expect(isGroupName('x'.repeat(121))).toBe(false)
  })
  it('reads which boxes a 422 sentence names', () => {
    expect(refusedLeadKeys(new Error('locations.1.website must be a web address'))).toMatchObject({ sites: [1], website: false, groupWebsite: false })
    expect(refusedLeadKeys(new Error('website must be a web address'))).toMatchObject({ website: true, sites: [] })
    expect(refusedLeadKeys(new Error('group_website must be a web address'))).toMatchObject({ groupWebsite: true, website: false })
  })
})
