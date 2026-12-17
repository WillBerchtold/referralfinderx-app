/**
 * The clinic app's web manifest and `theme-color`, added at boot so the
 * browser can offer to install the app.
 */

import { sitePath } from './site'

const GROUND = '#111411'
const APP_MARK = 'data-app-home'

/** The clinic app's manifest. */
export const CLINIC_MANIFEST = sitePath('/app.webmanifest')

/** The clinic app's top bar ground (`.topbar`), the token that follows the look. */
const SHEET_TOKEN = '--ds-color-sheet'

function upsertMeta(name: string, content: string, mark: string = APP_MARK) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.name = name
    el.setAttribute(mark, '')
    document.head.appendChild(el)
  }
  el.content = content
}

/**
 * The clinic app as the browser's own install of
 * the site, on every path. Same origin and readable
 * without a sign-in, so the link carries no credentials mode. `theme-color`
 * follows the look (the top bar's ground, `--ds-color-sheet`, dark or light), so an installed
 * window's title bar matches the page under it. No Apple tags: Safari reads
 * the manifest and `apple-touch-icon` (index.html).
 */
export function installClinicHomeScreen() {
  if (!document.head.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = CLINIC_MANIFEST
    link.setAttribute(APP_MARK, '')
    document.head.appendChild(link)
  }
  const root = document.documentElement
  // Before the stylesheet is read (or with none, a test), the dark ground the manifest names.
  const sync = () => upsertMeta('theme-color', getComputedStyle(root).getPropertyValue(SHEET_TOKEN).trim() || GROUND, APP_MARK)
  sync()
  if (watchedLook.has(root)) return
  watchedLook.add(root)
  new MutationObserver(() => {
    if (document.head.querySelector(`meta[name="theme-color"][${APP_MARK}]`)) sync()
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] })
}

/** Roots whose look is already watched, so a second call adds no second observer. */
const watchedLook = new WeakSet<HTMLElement>()

/** The page's manifest at boot. */
export function installHomeScreen(_pathname?: string) {
  installClinicHomeScreen()
}
