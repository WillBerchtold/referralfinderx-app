/**
 * What a sign-out forgets from this browser.
 *
 * Front-desk computers are shared. The next person to sign in must not see the
 * last person's recent searches (typed names and NPIs, specialties, insurances,
 * places). Display preferences (theme, zoom, density ...) belong to the
 * computer and stay.
 *
 * Browser storage touched:
 *   localStorage  `referralfinderx.settings` -> `recentFilterCombos` = []
 */
import { STORAGE_KEY } from './settingsStorage'
import type { Settings } from './useSettings'

export const FORGET_ON_SIGN_OUT: Pick<Settings, 'recentFilterCombos'> = {
  recentFilterCombos: [],
}

/**
 * `update` is the settings context's, when there is one, so the open page
 * does not write the old values back. The stored copy is edited directly as
 * well, because a sign-out often navigates away before React saves again.
 * Never throws.
 */
export function forgetPerUserBrowserData(update?: (patch: Partial<Settings>) => void): void {
  update?.(FORGET_ON_SIGN_OUT)
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const stored: unknown = JSON.parse(raw)
      if (stored && typeof stored === 'object') {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, ...FORGET_ON_SIGN_OUT }))
      }
    }
  } catch {
    /* storage blocked or corrupt: nothing readable was kept */
  }
}
