import {
  DEFAULT_APPEARANCE, DEFAULT_NAVIGATION, IDLE_TIMEOUT_CHOICES, ZOOM_CHOICES,
  isNavigation, migrateTheme,
} from './themes'
import type { RecentFilterCombo, Settings } from './useSettings'
import type { AgeBand } from './types'
import { convertLegacyLocations, legacyTexts } from './places'

/** The pre-paint boot script in index.html reads this same key -- keep in step. */
export const STORAGE_KEY = 'referralfinderx.settings'

export const DEFAULT_SETTINGS: Settings = {
  // Three places have to agree on appearance and navigation, or a first-time
  // load paints once and corrects itself: here, the pre-paint boot script in
  // index.html, and the bare `:root` token block in index.css (dark).
  appearance: DEFAULT_APPEARANCE,
  navigation: DEFAULT_NAVIGATION,
  density: 'comfortable',
  fontBold: false,
  zoom: 100,
  navCollapsed: false,
  filtersCollapsed: 'auto',
  // The default is the longest choice, the
  // server's own 60-minute idle limit. A stored value that is no longer a
  // choice (0, "never", or 120) reads as this.
  idleTimeoutMinutes: 60,
  recentFilterCombos: [],
}

/** Cap shared with the Recent control itself: most recent five, no more. */
const MAX_RECENT_FILTER_COMBOS = 5

/**
 * Keys an entry may carry that hold an age other than the band. None is ever
 * written; an entry carrying one (a build that stored more than it should,
 * or a hand-edited value) is dropped whole, so no exact age is kept in
 * browser storage.
 */
const FORBIDDEN_AGE_KEYS = ['patientAge', 'ageFromMonths', 'ageUnderMonths', 'age', 'ageText', 'ageUnit', 'ageMonths', 'ageYears']

/**
 * The band an entry holds: its own `ageBand` when that is "child", "adult" or
 * null; otherwise the two booleans that older entries stored --
 * `pediOnly` is the Child band, `adultOnly` the Adult band, and both together
 * (which matched nothing) no band. `undefined` means the entry is malformed.
 */
function migrateAgeBand(e: Record<string, unknown>): AgeBand | null | undefined {
  if ('ageBand' in e) {
    return e.ageBand === 'child' || e.ageBand === 'adult' || e.ageBand === null ? e.ageBand : undefined
  }
  const pedi = e.pediOnly
  const adult = e.adultOnly
  if ((pedi !== undefined && typeof pedi !== 'boolean') || (adult !== undefined && typeof adult !== 'boolean')) {
    return undefined
  }
  if (pedi && adult) return null
  if (pedi) return 'child'
  if (adult) return 'adult'
  return null
}

/**
 * Accepts only an array, drops any entry whose shape or field types are
 * wrong rather than discarding the whole list, and never throws -- a
 * malformed stored value degrades to `[]`, not to a broken app.
 */
function migrateRecentFilterCombos(raw: unknown): RecentFilterCombo[] {
  if (!Array.isArray(raw)) return []
  const strings = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((x) => typeof x === 'string')
  const out: RecentFilterCombo[] = []
  for (const entry of raw) {
    if (out.length >= MAX_RECENT_FILTER_COMBOS) break
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Partial<Record<keyof RecentFilterCombo, unknown>>
    if (FORBIDDEN_AGE_KEYS.some((k) => k in (entry as object))) continue
    const ageBand = migrateAgeBand(entry as Record<string, unknown>)
    // `tags` rides only when it is a string list; an older entry carries
    // none and loads without tags.
    let tags: string[] | undefined
    if ('tags' in e) {
      if (!strings(e.tags)) continue
      tags = e.tags
    }
    if (
      typeof e.name !== 'string' || typeof e.searchField !== 'string' ||
      !strings(e.specialty) || !strings(e.subspecialties) ||
      !strings(e.insurances) || !strings(e.locations) ||
      ageBand === undefined ||
      typeof e.spanish !== 'boolean' || typeof e.newPatients !== 'boolean' ||
      typeof e.showUnknown !== 'boolean' || typeof e.includeClosed !== 'boolean'
    ) continue
    out.push({
      name: e.name, searchField: e.searchField,
      specialty: e.specialty, subspecialties: e.subspecialties,
      ...(tags !== undefined ? { tags } : {}),
      insurances: e.insurances, locations: e.locations,
      ageBand, spanish: e.spanish,
      newPatients: e.newPatients, showUnknown: e.showUnknown, includeClosed: e.includeClosed,
    })
  }
  return out
}

/**
 * The stored settings object, brought forward and checked key by key.
 *
 * Four keys are retired. `theme`, the six-way picker's choice,
 * is read here for the last time and becomes `appearance` through the same
 * table the boot script uses (light palettes to light, dark to dark).
 * `fontFamily`, the reading-face picker's, is dropped -- the UI face is fixed.
 * `detailPane` and `actionLabels` are dropped too: where the record renders
 * follows the window now, and the actions that no longer fit go into the
 * record's own overflow menu, so neither had anything left to decide. A
 * stored copy of any of the three is simply not read, and the persist effect
 * writes the object back without them, so this runs once per browser.
 *
 * Every other value is accepted only when it is one the settings UI could
 * have produced; anything else falls to the default rather than into state.
 */
export function migrateStoredSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS
  const s = raw as Partial<Record<keyof Settings | 'theme' | 'fontFamily', unknown>>
  const d = DEFAULT_SETTINGS
  return {
    appearance: migrateTheme(s.appearance) ?? migrateTheme(s.theme) ?? d.appearance,
    navigation: isNavigation(s.navigation) ? s.navigation : d.navigation,
    density: s.density === 'compact' ? 'compact' : d.density,
    fontBold: typeof s.fontBold === 'boolean' ? s.fontBold : d.fontBold,
    zoom: typeof s.zoom === 'number' && ZOOM_CHOICES.includes(s.zoom) ? s.zoom : d.zoom,
    navCollapsed: typeof s.navCollapsed === 'boolean' ? s.navCollapsed : d.navCollapsed,
    filtersCollapsed:
      s.filtersCollapsed === 'open' || s.filtersCollapsed === 'closed' || s.filtersCollapsed === 'auto'
        ? s.filtersCollapsed
        : d.filtersCollapsed,
    idleTimeoutMinutes:
      typeof s.idleTimeoutMinutes === 'number' &&
      (IDLE_TIMEOUT_CHOICES as readonly number[]).includes(s.idleTimeoutMinutes)
        ? s.idleTimeoutMinutes
        : d.idleTimeoutMinutes,
    recentFilterCombos: migrateRecentFilterCombos(s.recentFilterCombos),
  }
}

/**
 * The old text locations the stored
 * Recent entries still hold ("Waukesha", "Racine"), each once, for one
 * `listPlaces({ legacy })` read. Never throws.
 */
export function recentLegacyLocations(combos: readonly RecentFilterCombo[]): string[] {
  try {
    return legacyTexts(combos.flatMap((c) => (Array.isArray(c.locations) ? c.locations : [])))
  } catch {
    return []
  }
}

/**
 * The Recent entries with their text locations turned into typed ids through
 * the API's `legacy` answer, once per browser: a text with no answer
 * stays as it is (still searched as text). On anything
 * unexpected the entries come back unchanged -- browser storage never breaks
 * the page.
 */
export function convertRecentLocations(
  combos: readonly RecentFilterCombo[],
  legacy: Readonly<Record<string, readonly string[]>>,
): RecentFilterCombo[] {
  try {
    return combos.map((c) => {
      if (!Array.isArray(c.locations) || legacyTexts(c.locations).length === 0) return c
      return { ...c, locations: convertLegacyLocations(c.locations, legacy) }
    })
  } catch {
    return [...combos]
  }
}
