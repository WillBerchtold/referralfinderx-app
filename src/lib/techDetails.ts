import { useContext, useEffect, useState } from 'react'
import { RELEASE_NOTES } from './releaseNotes'
import { ownEntry } from './releaseWatch'
import { SettingsContext } from './useSettings'
import { DEFAULT_APPEARANCE, DEFAULT_NAVIGATION } from './themes'

/**
 * The short technical details note a new ticket carries, so support can see the browser, sizes and settings a
 * problem happened on. Some problems cannot be reproduced without them.
 *
 * Read in the browser while the form is open and shown in it before Send, exactly as sent: browser and OS (client
 * hints where the browser has them, else the user agent), screen and window size, device pixel ratio (zoom and
 * Windows scaling), the app's appearance and navigation settings, the page path the form was opened from (never
 * its query or fragment) and the app version. Nothing else, and nothing is stored on the computer: no cookie, no
 * browser storage. The server keeps the same allowlist and drops anything else.
 */

export interface TechDetails {
  browser?: string
  os?: string
  screen_w?: number
  screen_h?: number
  window_w?: number
  window_h?: number
  pixel_ratio?: number
  appearance?: string
  navigation?: string
  page?: string
  app_version?: string
}

/** The server's text rule (letters, digits, space and `. _ - ( ) / : ; , +`). */
const SAFE = /[^A-Za-z0-9 ._()/:;,+-]/g

function safe(text: string, cap: number): string | undefined {
  const out = text.replace(SAFE, '').replace(/\s+/g, ' ').trim().slice(0, cap)
  return out || undefined
}

interface Brand { brand: string; version: string }
interface UaData { brands?: Brand[]; platform?: string }

const BRAND_NAMES: Record<string, string> = {
  'Google Chrome': 'Chrome', 'Microsoft Edge': 'Edge', Opera: 'Opera', Brave: 'Brave', Chromium: 'Chromium',
}

/** The browser's own brand from client hints (Chromium-based browsers); the placeholder brands are skipped. */
function fromHints(data: UaData | undefined): string | undefined {
  const brands = data?.brands ?? []
  const named = brands.find((b) => b.brand !== 'Chromium' && BRAND_NAMES[b.brand]) ??
    brands.find((b) => b.brand === 'Chromium')
  return named ? `${BRAND_NAMES[named.brand]} ${named.version}` : undefined
}

/** Browser name and major version from the user agent, the commonest browsers only. */
export function browserFromAgent(ua: string): string | undefined {
  const rules: [RegExp, string][] = [
    [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/Firefox\/(\d+)/, 'Firefox'],
    [/FxiOS\/(\d+)/, 'Firefox'], [/CriOS\/(\d+)/, 'Chrome'], [/Chrome\/(\d+)/, 'Chrome'],
    [/Version\/(\d+)[.\d]* .*Safari\//, 'Safari'],
  ]
  for (const [re, name] of rules) {
    const m = re.exec(ua)
    if (m) return `${name} ${m[1]}`
  }
  return undefined
}

/** Operating system name from the user agent. */
export function osFromAgent(ua: string): string | undefined {
  if (/Windows/.test(ua)) return 'Windows'
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS'
  if (/Android/.test(ua)) return 'Android'
  if (/CrOS/.test(ua)) return 'ChromeOS'
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS'
  if (/Linux/.test(ua)) return 'Linux'
  return undefined
}

function size(n: unknown): number | undefined {
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 20000 ? Math.round(n) : undefined
}

/** The app version: the newest release in the notes and this build's entry file ("dev" outside a build). */
export function appVersion(doc: Document = document): string | undefined {
  const release = RELEASE_NOTES.releases[0]?.version ?? ''
  const entry = ownEntry(doc)?.split('/').pop() ?? 'dev'
  return safe(release ? `${release} (${entry})` : entry, 64)
}

export interface TechSettings { appearance?: string; navigation?: string }

/** The note, read now. `path` is the page the form was opened on. */
export function readTechDetails(path: string, settings: TechSettings, win: Window = window): TechDetails {
  const nav = win.navigator as Navigator & { userAgentData?: UaData }
  const ua = nav.userAgent ?? ''
  const hints = nav.userAgentData
  const out: TechDetails = {
    browser: safe(fromHints(hints) ?? browserFromAgent(ua) ?? '', 40),
    os: safe(hints?.platform || osFromAgent(ua) || '', 40),
    screen_w: size(win.screen?.width),
    screen_h: size(win.screen?.height),
    window_w: size(win.innerWidth),
    window_h: size(win.innerHeight),
    appearance: settings.appearance,
    navigation: settings.navigation,
    page: pagePath(path),
    app_version: appVersion(win.document),
  }
  const ratio = win.devicePixelRatio
  if (typeof ratio === 'number' && Number.isFinite(ratio) && ratio >= 0.1 && ratio <= 10) {
    out.pixel_ratio = Math.round(ratio * 100) / 100
  }
  for (const k of Object.keys(out) as (keyof TechDetails)[]) if (out[k] === undefined) delete out[k]
  return out
}

/** The path alone: the query and fragment cut, kept only when it is a plain app path. */
export function pagePath(path: string): string | undefined {
  const bare = path.split('?')[0].split('#')[0]
  return /^\/[A-Za-z0-9._~/-]*$/.test(bare) && bare.length <= 120 ? bare : undefined
}

/** The note as plain-words lines, in the order the form shows them. */
export function techLines(d: TechDetails | null | undefined): [string, string][] {
  if (!d) return []
  const lines: [string, string][] = []
  const browser = [d.browser, d.os && `on ${d.os}`].filter(Boolean).join(' ')
  if (browser) lines.push(['Browser', browser])
  if (d.screen_w && d.screen_h) lines.push(['Screen', `${d.screen_w} × ${d.screen_h}`])
  if (d.window_w && d.window_h) lines.push(['Window', `${d.window_w} × ${d.window_h}`])
  if (d.pixel_ratio !== undefined) lines.push(['Pixel ratio', `${d.pixel_ratio} (zoom and display scaling)`])
  const look = [d.appearance && `${d.appearance} appearance`, d.navigation && `${d.navigation} navigation`]
    .filter(Boolean).join(', ')
  if (look) lines.push(['App settings', look])
  if (d.page) lines.push(['Page', d.page])
  if (d.app_version) lines.push(['App version', d.app_version])
  return lines
}

/**
 * The note for a form opened on `path`, kept current while the form is open (a window resize or a zoom change
 * reads again), so what the form shows is what Send sends. Outside the settings provider (a test, for one)
 * the defaults stand in. `active` false (the form is closed) reads once and does not listen.
 */
export function useTechDetails(path: string, active = true): TechDetails {
  const ctx = useContext(SettingsContext)
  const appearance = ctx?.appearance ?? DEFAULT_APPEARANCE
  const navigation = ctx?.navigation ?? DEFAULT_NAVIGATION
  const [details, setDetails] = useState(() => readTechDetails(path, { appearance, navigation }))
  useEffect(() => {
    if (!active) return
    const read = () => setDetails(readTechDetails(path, { appearance, navigation }))
    read()
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [path, appearance, navigation, active])
  return details
}
