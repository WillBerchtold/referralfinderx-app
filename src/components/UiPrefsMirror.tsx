import { useEffect } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useSettings } from '../lib/SettingsProvider'
import { isNavigation, migrateTheme } from '../lib/themes'
import { isPrefInFlight } from '../lib/uiPrefs'
import type { Settings } from '../lib/useSettings'

/**
 * Adopts the account's appearance and navigation into the browser's settings
 * mirror whenever the profile lands or changes -- sign-in, a refresh after a
 * save, a different person signing in on the same machine. The account wins
 * when it has a value; when it has none (a fresh account) the mirror keeps
 * what this browser had, which on a fresh browser is the shipped default.
 *
 * Renders nothing. Mounted once, inside the sign-in gate. The write path is
 * in src/lib/uiPrefs.ts; a key that is still on its way to the account is
 * left alone here, so a stale profile cannot undo a change before it lands.
 */
export default function UiPrefsMirror() {
  const { profile } = useAuth()
  const { appearance, navigation, update } = useSettings()
  const accountAppearance = migrateTheme(profile?.ui_prefs?.appearance)
  const accountNavigation = profile?.ui_prefs?.navigation

  useEffect(() => {
    const patch: Partial<Settings> = {}
    if (accountAppearance && !isPrefInFlight('appearance') && accountAppearance !== appearance) {
      patch.appearance = accountAppearance
    }
    if (isNavigation(accountNavigation) && !isPrefInFlight('navigation') && accountNavigation !== navigation) {
      patch.navigation = accountNavigation
    }
    if (Object.keys(patch).length) update(patch)
    // Runs when the account's copy changes, never when the mirror does: a
    // local change is ahead of the account by design and must not be undone
    // here before its PATCH lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountAppearance, accountNavigation])

  return null
}
