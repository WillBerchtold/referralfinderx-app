import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS, migrateStoredSettings } from './settingsStorage'
import { migrateTheme, resolveAppearance } from './themes'
import type { RecentFilterCombo } from './useSettings'

// The stored settings object survives every redesign in every browser that
// ever opened the app, so bringing it forward is the migration that matters:
// nobody's screen may change mode on upgrade, and the retired pickers must
// leave nothing behind.
describe('migrateStoredSettings', () => {
  it('lands a fresh browser on dark and the side rail', () => {
    expect(migrateStoredSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(migrateStoredSettings({})).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.appearance).toBe('dark')
    expect(DEFAULT_SETTINGS.navigation).toBe('side')
  })

  it('maps the retired light themes to light and the dark ones to dark', () => {
    for (const theme of ['clinical_teal', 'warm_sand', 'light']) {
      expect(migrateStoredSettings({ theme }).appearance).toBe('light')
    }
    for (const theme of ['ocean', 'high_contrast', 'dark']) {
      expect(migrateStoredSettings({ theme }).appearance).toBe('dark')
    }
  })

  it('prefers a saved appearance over the retired theme key, and keeps system', () => {
    expect(migrateStoredSettings({ theme: 'clinical_teal', appearance: 'dark' }).appearance).toBe('dark')
    expect(migrateStoredSettings({ appearance: 'system' }).appearance).toBe('system')
    expect(migrateStoredSettings({ theme: 'system' }).appearance).toBe('system')
  })

  it('drops the retired font picker and the theme key, and keeps zoom and density', () => {
    const s = migrateStoredSettings({ fontFamily: 'Georgia', theme: 'ocean', zoom: 125, density: 'compact' })
    expect(s).not.toHaveProperty('fontFamily')
    expect(s).not.toHaveProperty('theme')
    expect(s.appearance).toBe('dark')
    expect(s.zoom).toBe(125)
    expect(s.density).toBe('compact')
  })

  it('drops the retired provider-record keys', () => {
    // Where the record renders follows the window as of step 5, and the
    // actions that no longer fit collapse into the record's own menu, so a
    // browser still carrying either choice must not resurrect it.
    const s = migrateStoredSettings({ detailPane: 'column', actionLabels: 'icons', zoom: 110 })
    expect(s).not.toHaveProperty('detailPane')
    expect(s).not.toHaveProperty('actionLabels')
    expect(s.zoom).toBe(110)
  })

  it('falls back to the default for a value the settings UI could not have produced', () => {
    const s = migrateStoredSettings({ theme: 'sepia', navigation: 'bottom', zoom: 999, idleTimeoutMinutes: 7 })
    expect(s.appearance).toBe('dark')
    expect(s.navigation).toBe('side')
    expect(s.zoom).toBe(100)
    expect(s.idleTimeoutMinutes).toBe(60)
  })

  it('keeps a navigation choice', () => {
    expect(migrateStoredSettings({ navigation: 'top' }).navigation).toBe('top')
  })

  it("accepts 'auto', 'open' and 'closed' for the Filters section's disclosure state", () => {
    expect(migrateStoredSettings({ filtersCollapsed: 'auto' }).filtersCollapsed).toBe('auto')
    expect(migrateStoredSettings({ filtersCollapsed: 'open' }).filtersCollapsed).toBe('open')
    expect(migrateStoredSettings({ filtersCollapsed: 'closed' }).filtersCollapsed).toBe('closed')
  })

  it('falls back to the default for any other filtersCollapsed value', () => {
    expect(DEFAULT_SETTINGS.filtersCollapsed).toBe('auto')
    for (const bad of ['collapsed', true, 1, null, undefined, {}]) {
      expect(migrateStoredSettings({ filtersCollapsed: bad }).filtersCollapsed).toBe('auto')
    }
  })

  describe('recentFilterCombos', () => {
    const combo: RecentFilterCombo = {
      name: 'Riverside', searchField: 'provider_name',
      specialty: ['Cardiology'], subspecialties: [], insurances: ['Ashcombe Health'], locations: ['Waukesha'],
      ageBand: null, spanish: false,
      newPatients: true, showUnknown: true, includeClosed: false,
    }

    it('round-trips a well-formed list', () => {
      expect(migrateStoredSettings({ recentFilterCombos: [combo] }).recentFilterCombos).toEqual([combo])
    })

    it('keeps tags wires on a recent entry', () => {
      const withTags = { ...combo, tags: ['test:Allergy Skin Testing'] }
      expect(migrateStoredSettings({ recentFilterCombos: [withTags] }).recentFilterCombos).toEqual([withTags])
    })

    it('loads an old entry without tags as before, carrying no tags key', () => {
      const [loaded] = migrateStoredSettings({ recentFilterCombos: [combo] }).recentFilterCombos
      expect(loaded).toEqual(combo)
      expect(loaded).not.toHaveProperty('tags')
    })

    it('drops an entry whose tags are not a string list', () => {
      expect(
        migrateStoredSettings({ recentFilterCombos: [{ ...combo, tags: 'test:x' }] }).recentFilterCombos,
      ).toEqual([])
    })

    it('falls back to the default (empty list) for a non-array', () => {
      expect(DEFAULT_SETTINGS.recentFilterCombos).toEqual([])
      for (const bad of ['x', 42, true, {}, null, undefined]) {
        expect(migrateStoredSettings({ recentFilterCombos: bad }).recentFilterCombos).toEqual([])
      }
    })

    it('keeps the good entries and drops only a malformed one', () => {
      const malformed = { ...combo, spanish: 'nope' }
      const second = { ...combo, name: 'Second combo' }
      expect(
        migrateStoredSettings({ recentFilterCombos: [combo, malformed, second] }).recentFilterCombos,
      ).toEqual([combo, second])
    })

    it('caps a list longer than five at five', () => {
      const many = Array.from({ length: 8 }, (_, i) => ({ ...combo, name: `Combo ${i}` }))
      expect(migrateStoredSettings({ recentFilterCombos: many }).recentFilterCombos).toHaveLength(5)
    })

    // Recent combos in browser
    // storage, often on shared desk computers, keeps only `ageBand` -- "child",
    // "adult" or null. The migration turns the two old booleans into it, stops
    // requiring them, and drops any entry carrying another age field.
    describe('the age band', () => {
      const old = (over: Record<string, unknown>) => {
        const { ageBand: _drop, ...rest } = combo
        return { ...rest, adultOnly: false, pediOnly: false, ...over }
      }

      it('turns an old pediOnly into the Child band, and adultOnly into the Adult band', () => {
        const [child, adult, neither] = migrateStoredSettings({
          recentFilterCombos: [old({ pediOnly: true }), old({ adultOnly: true }), old({})],
        }).recentFilterCombos
        expect(child.ageBand).toBe('child')
        expect(adult.ageBand).toBe('adult')
        expect(neither.ageBand).toBeNull()
        // The two booleans are not carried forward.
        expect(child).not.toHaveProperty('pediOnly')
        expect(child).not.toHaveProperty('adultOnly')
      })

      it('drops the band from an old entry with both on, which matched nothing', () => {
        const [both] = migrateStoredSettings({
          recentFilterCombos: [old({ pediOnly: true, adultOnly: true })],
        }).recentFilterCombos
        expect(both.ageBand).toBeNull()
      })

      it('no longer requires the two booleans', () => {
        const { ageBand: _drop, ...bare } = combo
        expect(migrateStoredSettings({ recentFilterCombos: [bare] }).recentFilterCombos).toEqual([
          { ...combo, ageBand: null },
        ])
      })

      it('keeps "child" and "adult" and refuses any other band', () => {
        expect(migrateStoredSettings({ recentFilterCombos: [{ ...combo, ageBand: 'adult' }] })
          .recentFilterCombos[0].ageBand).toBe('adult')
        expect(migrateStoredSettings({ recentFilterCombos: [{ ...combo, ageBand: 'teen' }] })
          .recentFilterCombos).toEqual([])
        expect(migrateStoredSettings({ recentFilterCombos: [{ ...combo, ageBand: 7 }] })
          .recentFilterCombos).toEqual([])
      })

      it('never stores an exact age: an entry carrying another age field is dropped whole', () => {
        for (const key of ['patientAge', 'ageFromMonths', 'ageUnderMonths', 'age', 'ageText', 'ageUnit']) {
          const stored = migrateStoredSettings({ recentFilterCombos: [{ ...combo, [key]: 7 }] })
          expect(stored.recentFilterCombos).toEqual([])
          expect(JSON.stringify(stored)).not.toContain('"7"')
        }
      })
    })

    it('never throws, whatever the input', () => {
      const inputs: unknown[] = [
        null, undefined, 'x', 1, true, {},
        [null, 1, 'x', true, {}, { name: 1 }, { ...combo, specialty: 'not-an-array' }],
      ]
      for (const bad of inputs) {
        expect(() => migrateStoredSettings({ recentFilterCombos: bad })).not.toThrow()
      }
    })
  })
})

describe('migrateTheme', () => {
  it('reads nothing into a value it does not know', () => {
    expect(migrateTheme(undefined)).toBeUndefined()
    expect(migrateTheme(42)).toBeUndefined()
    expect(migrateTheme('paper')).toBeUndefined()
  })
})

describe('resolveAppearance', () => {
  it('follows the OS only for system', () => {
    expect(resolveAppearance('system', true)).toBe('light')
    expect(resolveAppearance('system', false)).toBe('dark')
    expect(resolveAppearance('dark', true)).toBe('dark')
    expect(resolveAppearance('light', false)).toBe('light')
  })
})
