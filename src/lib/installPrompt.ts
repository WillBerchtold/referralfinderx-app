import { useSyncExternalStore } from 'react'

/**
 * The browser's own install of the site.
 *
 * Chromium (Chrome, Edge) fires `beforeinstallprompt` once the page is
 * installable, often within a second of load and before the tour is drawn.
 * This module listens from the moment it loads (main.tsx imports it before
 * the app), holds the browser's own banner back (`preventDefault`) and keeps
 * the event in memory, so the tour's last step can call `prompt()` when the
 * person presses Install. `appinstalled`, or an accepted prompt, marks it
 * installed for the rest of this page's life.
 *
 * Nothing is stored: no cookie, no localStorage, no sessionStorage. A reload
 * starts clean, and the browser fires the event again if it still applies.
 *
 * `installWay` decides which form the step takes, from what this browser can
 * do: the Install button (Chromium with the event), the exact clicks where
 * the browser cannot prompt (Chrome or Edge on a managed computer, Safari on
 * a Mac, iPhone and iPad), a quiet "already installed" line (installed, but
 * opened in a tab), or the one-browser advice (Firefox and the rest). In its
 * own window there is no step. Never a dead button.
 */

/** Chromium's install prompt event (not in the DOM typings). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface InstallSnapshot {
  /** The held event, until it is used. */
  event: BeforeInstallPromptEvent | null
  /** Installed while this page was open (accepted, or `appinstalled`). */
  installed: boolean
  /** The prompt was shown and turned down: it cannot be shown again on this page. */
  dismissed: boolean
  /** The browser's prompt is open: the event is spent, the answer not in yet. */
  prompting: boolean
  /** Installed before this page opened, and this page is a tab (`getInstalledRelatedApps`). */
  alreadyInstalled: boolean
}

const BLANK: InstallSnapshot = { event: null, installed: false, dismissed: false, prompting: false, alreadyInstalled: false }

let snapshot: InstallSnapshot = BLANK
const listeners = new Set<() => void>()
const listening = new WeakSet<Window>()

function set(patch: Partial<InstallSnapshot>): void {
  snapshot = { ...snapshot, ...patch }
  for (const fn of listeners) fn()
}

/** Starts listening on `win`, once; called at module load for the page's own window. */
export function captureInstallPrompt(win: Window = window): void {
  if (listening.has(win)) return
  listening.add(win)
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    set({ event: e as BeforeInstallPromptEvent })
  })
  win.addEventListener('appinstalled', () => set({ event: null, installed: true }))
  // Chromium answers from the manifest's `related_applications` (this app's
  // own manifest): an install that happened on an earlier visit.
  const nav = win.navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }
  if (typeof nav.getInstalledRelatedApps === 'function') {
    nav.getInstalledRelatedApps()
      .then((apps) => { if (apps.length > 0) set({ alreadyInstalled: true }) })
      .catch(() => {})
  }
}

if (typeof window !== 'undefined') captureInstallPrompt(window)

/** The current state; a new object only when it changes (for useSyncExternalStore). */
export function installSnapshot(): InstallSnapshot {
  return snapshot
}

export function subscribeInstall(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Shows the browser's install prompt, once; what the person chose, or `unavailable` with nothing to show. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = snapshot.event
  if (!event) return 'unavailable'
  // One use only: the browser refuses a second prompt() on the same event.
  // `prompting` keeps the step in place while the browser asks.
  set({ event: null, prompting: true })
  try {
    await event.prompt()
    const { outcome } = await event.userChoice
    if (outcome === 'accepted') set({ installed: true, prompting: false })
    else set({ dismissed: true, prompting: false })
    return outcome
  } catch {
    set({ dismissed: true, prompting: false })
    return 'dismissed'
  }
}

/** Back to a page that has seen nothing (tests). The listeners stay. */
export function resetInstallPromptForTests(): void {
  snapshot = BLANK
  for (const fn of listeners) fn()
}

export interface InstallEnv {
  ua: string
  /** Open in its own window already (installed). */
  standalone: boolean
  maxTouchPoints: number
  /** Brave reads as Chrome; its menus do not. */
  brave: boolean
}

export function readInstallEnv(win: Window = window): InstallEnv {
  const nav = win.navigator as Navigator & { standalone?: boolean; brave?: unknown }
  const standalone = (typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches) ||
    nav.standalone === true
  return { ua: nav.userAgent ?? '', standalone, maxTouchPoints: nav.maxTouchPoints ?? 0, brave: nav.brave !== undefined }
}

/**
 * - `prompt`: the Install button (then its done or later line).
 * - `installed`: installed on an earlier visit, opened in a tab: a quiet line.
 * - `chrome`, `edge`, `android`: Chromium that cannot prompt (a managed
 *   computer): the browser's own menu clicks.
 * - `safari-mac`: File → Add to Dock (Safari 17 and later).
 * - `ios`: Share → Add to Home Screen (iPhone, iPad).
 * - `firefox`, `other`: no install to offer: keep to this one browser.
 * - `none`: in its own window already: no step.
 */
export type InstallWay =
  | 'prompt' | 'installed' | 'chrome' | 'edge' | 'android' | 'safari-mac' | 'ios' | 'firefox' | 'other' | 'none'

/** The held state and this browser's way, kept current as the event arrives or is used. */
export function useInstall(): { snap: InstallSnapshot; way: InstallWay } {
  const snap = useSyncExternalStore(subscribeInstall, installSnapshot, installSnapshot)
  return { snap, way: installWay(snap, readInstallEnv()) }
}

const NOT_CHROME = /Edg|OPR|SamsungBrowser|Firefox|FxiOS|YaBrowser|Vivaldi/

export function installWay(snap: InstallSnapshot, env: InstallEnv): InstallWay {
  if (env.standalone) return 'none'
  if (snap.event || snap.prompting || snap.installed || snap.dismissed) return 'prompt'
  if (snap.alreadyInstalled) return 'installed'
  const { ua } = env
  // An iPad asks for the desktop site and reads as a Mac, with touch.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1)) return 'ios'
  if (/Firefox\//.test(ua)) return 'firefox'
  if (/Edg\//.test(ua)) return 'edge'
  if (/Chrome\//.test(ua) && !NOT_CHROME.test(ua) && !env.brave) return /Android/.test(ua) ? 'android' : 'chrome'
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium/.test(ua)) {
    const version = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0)
    if (version >= 17) return 'safari-mac'
  }
  return 'other'
}
