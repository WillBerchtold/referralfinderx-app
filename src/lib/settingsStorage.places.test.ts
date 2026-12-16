import { describe, expect, it } from 'vitest'
import { convertRecentLocations, migrateStoredSettings, recentLegacyLocations } from './settingsStorage'
import type { RecentFilterCombo } from './useSettings'

const combo = (locations: string[], over: Partial<RecentFilterCombo> = {}): RecentFilterCombo => ({
  name: '', searchField: 'provider_name', specialty: ['Cardiology'], subspecialties: [], insurances: [],
  locations, ageBand: null, spanish: false, newPatients: true, showUnknown: true, includeClosed: false, ...over,
})

describe('Recent entries: text locations become typed ids once', () => {
  const legacy = { Waukesha: ['town:5513359000', 'county:55133'], Racine: ['county:55101'] }

  it('lists the text locations the stored entries hold, each once', () => {
    const combos = migrateStoredSettings({ recentFilterCombos: [combo(['Waukesha', 'Racine']), combo(['Racine', 'town:4103907000'])] }).recentFilterCombos
    expect(recentLegacyLocations(combos)).toEqual(['Waukesha', 'Racine'])
  })

  it('converts each entry through the legacy answer and keeps ids and unknown text', () => {
    const out = convertRecentLocations([combo(['Waukesha', 'town:4103907000', 'Nowhere']), combo(['Racine'])], legacy)
    expect(out.map((c) => c.locations)).toEqual([
      ['town:5513359000', 'county:55133', 'town:4103907000', 'Nowhere'],
      ['county:55101'],
    ])
    // The rest of each entry is untouched.
    expect(out[0].specialty).toEqual(['Cardiology'])
  })

  it('leaves an entry with ids only as the same object (nothing to write)', () => {
    const c = combo(['town:4103907000'])
    expect(convertRecentLocations([c], legacy)[0]).toBe(c)
    expect(recentLegacyLocations([c])).toEqual([])
  })

  it('never throws on a malformed entry or answer', () => {
    const bad = [{ ...combo([]), locations: null } as unknown as RecentFilterCombo]
    expect(() => recentLegacyLocations(bad)).not.toThrow()
    expect(convertRecentLocations(bad, legacy)).toHaveLength(1)
    expect(convertRecentLocations([combo(['Racine'])], null as unknown as Record<string, string[]>)).toHaveLength(1)
  })
})
