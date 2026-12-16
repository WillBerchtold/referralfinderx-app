import { createContext, useContext } from 'react'
import type { Appearance, Density, Navigation, ThemeKey } from './themes'
import type { AgeBand } from './types'

/** 'auto' collapses below the page's own sm breakpoint, expands at or above it. */
export type FiltersCollapsed = 'auto' | 'open' | 'closed'

/**
 * The whole search Recent reapplies: the query text and the field it
 * searches, the four field value lists, the age band and the four toggles.
 *
 * `ageBand` is the one age a Recent entry keeps: "child", "adult" or null. This list lives in
 * browser storage, often on shared desk computers, so an exact age typed in
 * the Patient's age box is never recorded here. `searchField`
 * is kept as a plain string here (not `OfficeSearchField`) so this file does
 * not have to import the search page's types just to describe storage.
 */
export interface RecentFilterCombo {
  name: string
  searchField: string
  specialty: string[]
  subspecialties: string[]
  /**
   * The release1 tag picks as `type:name` wires. Absent on entries recorded
   * before Tags (which load without tags); a held clinic never writes it.
   */
  tags?: string[]
  insurances: string[]
  locations: string[]
  ageBand: AgeBand | null
  spanish: boolean
  newPatients: boolean
  showUnknown: boolean
  includeClosed: boolean
}

export interface Settings {
  /**
   * dark | light | system. An account preference (users.ui_prefs), mirrored
   * here so the boot script can paint it before a session exists and the
   * shell never waits on /me -- see src/lib/uiPrefs.ts for the write path
   * and UiPrefsMirror for how the account's copy lands here.
   */
  appearance: Appearance
  /** side | top: which chrome the shell renders. Mirrored from the account the same way. */
  navigation: Navigation
  density: Density
  /** Bolder UI text (600 on the body). A legibility aid; per browser. */
  fontBold: boolean
  zoom: number
  /** The side rail pinned to icons only. Toggled from the rail; per browser. */
  navCollapsed: boolean
  /** The Filters section's disclosure state. Per browser, the same call navCollapsed makes. */
  filtersCollapsed: FiltersCollapsed
  /** Minutes of inactivity before signing out; 0 disables it. */
  idleTimeoutMinutes: number
  /**
   * The Recent control's list on Search & Browse: the last five distinct
   * filter combinations actually searched, most recent first. Per browser,
   * the same call filtersCollapsed makes -- no account write.
   */
  recentFilterCombos: RecentFilterCombo[]
}

export interface SettingsState extends Settings {
  /**
   * The theme actually painted: `appearance` with `system` resolved against
   * prefers-color-scheme. Read this where a choice depends on the mode; write
   * `appearance`.
   */
  theme: ThemeKey
  update: (patch: Partial<Settings>) => void
}

export const SettingsContext = createContext<SettingsState | undefined>(undefined)

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider')
  return ctx
}
