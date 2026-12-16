/**
 * Theme metadata. The token *values* live in index.css as static
 * `:root[data-theme="…"]` blocks -- CSS custom properties belong in CSS, and
 * emitting them from JS was what produced a wrong-theme flash on every load.
 * This module carries what TypeScript needs: the key sets, the labels the
 * settings UI renders, and the two small resolvers the provider and the boot
 * script in index.html agree on.
 *
 * Two themes ship, dark and light. `appearance` adds `system`, which follows
 * prefers-color-scheme and is resolved to one of the two before it reaches
 * the DOM. The six-theme picker is retired: the block structure in index.css
 * keeps the capability, and migrateTheme() maps its stored keys forward so
 * nobody's screen changed mode on the day of the swap.
 */
export type ThemeKey = 'dark' | 'light'
export type Appearance = ThemeKey | 'system'
export type Navigation = 'side' | 'top'
export type Density = 'comfortable' | 'compact'

export const THEME_LABELS: Record<ThemeKey, string> = {
  dark: 'Dark',
  light: 'Light',
}

/* The order is the order on screen: Light, Dark, Same as computer.
   APPEARANCE_KEYS follows it. */
export const APPEARANCE_LABELS: Record<Appearance, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'Same as computer',
}

export const APPEARANCE_KEYS = Object.keys(APPEARANCE_LABELS) as Appearance[]

/** The shipped default: a fresh browser and a fresh account both land here. */
export const DEFAULT_APPEARANCE: Appearance = 'dark'

/**
 * Retired as a choice: the app draws the side
 * menu whatever this says, and no screen offers it. The type and the stored
 * value stay so an account or a browser that saved `'top'` still reads
 * cleanly -- it simply falls back, with no migration write.
 */
export const NAVIGATION_LABELS: Record<Navigation, string> = {
  side: 'Side rail',
  top: 'Top rail',
}

export const DEFAULT_NAVIGATION: Navigation = 'side'

/** The media query `system` follows. The boot script asks the same one. */
export const PREFERS_LIGHT_QUERY = '(prefers-color-scheme: light)'

/* The retired picker's six keys, by the mode each one painted. */
const RETIRED_LIGHT = new Set(['light', 'clinical_teal', 'warm_sand'])
const RETIRED_DARK = new Set(['dark', 'ocean', 'high_contrast'])

/**
 * Maps a stored theme choice -- today's three values, or any key of the
 * retired six-theme picker -- onto an appearance. The three light palettes
 * land on light, the three dark ones on dark; anything else is "no choice".
 * The boot script in index.html carries the same table, so the first frame
 * and the hydrated one agree.
 */
export function migrateTheme(stored: unknown): Appearance | undefined {
  if (typeof stored !== 'string') return undefined
  if (stored === 'system') return 'system'
  if (RETIRED_LIGHT.has(stored)) return 'light'
  if (RETIRED_DARK.has(stored)) return 'dark'
  return undefined
}

export function isNavigation(value: unknown): value is Navigation {
  return value === 'side' || value === 'top'
}

/** The theme to paint for an appearance, given what the OS asks for. */
export function resolveAppearance(appearance: Appearance, prefersLight: boolean): ThemeKey {
  if (appearance === 'system') return prefersLight ? 'light' : 'dark'
  return appearance
}

export const DENSITY_LABELS: Record<Density, string> = {
  comfortable: 'Comfortable',
  compact: 'Compact',
}

export const DENSITY_KEYS = Object.keys(DENSITY_LABELS) as Density[]

export const ZOOM_CHOICES = [85, 100, 110, 125, 140, 160]

/**
 * Minutes of inactivity before the app signs itself out.
 *
 * A clinic sign-in ends after 60 minutes
 * untouched, or after 12 hours however busy, and the API enforces both (it
 * refuses the next call 401 `session_idle` / `session_max_age`). So there is
 * no "never" any more, and nothing longer than 60 minutes: a choice past the
 * server's own limit would only promise what the server will not keep. The
 * shorter choices stay, for a workstation other people can reach.
 *
 * This timer is the friendly half: it warns for a minute and signs out
 * cleanly, instead of the next click meeting a refusal. A browser that once
 * stored 0 ("never") or 120 reads as the default (`settingsStorage.ts`).
 */
export const IDLE_TIMEOUT_CHOICES = [15, 30, 60] as const

export const IDLE_TIMEOUT_LABELS: Record<number, string> = {
  15: 'After 15 minutes idle',
  30: 'After 30 minutes idle',
  60: 'After 1 hour idle',
}

/** Seconds of warning before the sign-out actually happens. */
export const IDLE_WARNING_SECONDS = 60
