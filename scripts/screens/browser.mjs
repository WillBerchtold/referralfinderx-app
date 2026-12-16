/**
 * Browser plumbing shared by layout-check, smooth and shots (dev-only).
 *
 * The app's appearance comes from localStorage `referralfinderx.settings`
 * (src/lib/settingsStorage.ts STORAGE_KEY; migrateStoredSettings fills every
 * key left out), written before any script runs so the boot script paints the
 * right theme first time. Each load gets a fresh `r` query value so a hash
 * route is a real page load, never a hash change inside the last one.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BROWSER, ROOT, loadPuppeteer } from './paths.mjs'

export const SETTINGS_KEY = 'referralfinderx.settings'
export const DEFAULT_BASE = 'http://localhost:5182'

/**
 * Sizes are `WxH`, or `WxH@Z` for the app's text size at Z % (the `zoom`
 * field of `referralfinderx.settings`, which the boot script in index.html
 * turns into the root font size before first paint). Sets:
 *   five    the six layout sizes (the name predates 1920x1080)
 *   pd      phone + desktop
 *   containment  the four sizes of the containment rule
 *   stress  the two that broke the Clinics row: the narrowest phone, and a
 *           phone at 125 % text
 */
export const SIZE_SETS = {
  five: ['390x844', '768x1024', '1024x768', '1280x960', '1440x900', '1920x1080'],
  pd: ['390x844', '1920x1080'],
  containment: ['1920x1080', '1280x960', '1024x768', '390x844'],
  stress: ['360x780', '390x844@125'],
}
/** The review queue is also checked on a wide monitor. */
export const WIDE_ROUTES = { 'review-queue': ['1910x990'] }

/** `390x844` -> { w, h, zoom: null }; `390x844@125` -> { w, h, zoom: 125 }. */
export const parseSize = (s) => {
  const m = /^(\d+)x(\d+)(?:@(\d+))?$/.exec(String(s).trim())
  if (!m) throw new Error(`bad size "${s}": expected WxH or WxH@Z`)
  return { w: +m[1], h: +m[2], zoom: m[3] ? +m[3] : null }
}

/** A size as a file-name part: `390x844`, `390x844@125`. */
export const sizeTag = (s) => { const { w, h, zoom } = parseSize(s); return `${w}x${h}${zoom ? `@${zoom}` : ''}` }

/**
 * `five`, `five,stress`, `390x844,360x780`, `containment,390x844@125`: set names
 * and sizes, comma-separated, duplicates dropped, order kept.
 */
export function resolveSizes(spec) {
  const out = []
  for (const part of String(spec).split(',').map((p) => p.trim()).filter(Boolean)) {
    for (const size of SIZE_SETS[part] ?? [part]) {
      parseSize(size)
      if (!out.includes(size)) out.push(size)
    }
  }
  return out
}

export function loadRoutes() {
  return JSON.parse(readFileSync(join(ROOT, 'scripts', 'screens', 'routes.json'), 'utf8'))
}

/** `all`, or `id,id,...`. */
export function selectRoutes(spec) {
  const routes = loadRoutes()
  if (!spec || spec === 'all') return routes
  const ids = spec.split(',').map((s) => s.trim()).filter(Boolean)
  const unknown = ids.filter((id) => !routes.some((r) => r.id === id))
  if (unknown.length) throw new Error(`unknown route id(s): ${unknown.join(', ')}`)
  return ids.map((id) => routes.find((r) => r.id === id))
}

export function argValue(name, fallback) {
  // `--name value` or `--name=value`
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`))
  if (eq) return eq.slice(name.length + 3)
  const i = process.argv.indexOf(`--${name}`)
  if (i === -1) return fallback
  const v = process.argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}

let loadCounter = 0
/** The route's URL on `base`, with a fresh `r` in the query (before any #). */
export function routeUrl(base, url) {
  const u = new URL(url, base)
  u.searchParams.set('r', `${Date.now().toString(36)}${loadCounter++}`)
  return u.toString()
}

/**
 * One headless browser. A browser that updates itself mid-run (swapping its
 * Versions/<n> folder for the next one) fails the first launch on missing .pak
 * files; the launch is tried once more after 10 s
 * and the second error, if any, is the one thrown.
 */
export async function launch() {
  const puppeteer = loadPuppeteer()
  const options = {
    executablePath: BROWSER,
    headless: 'new',
    // a busy machine can take more than the default 180 s over a 1910-wide
    // capture; a stuck call still fails, just later
    protocolTimeout: 300_000,
    // real scrollbars: they take width, and "one scrollbar" is the rule under test
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  }
  try {
    return await puppeteer.launch(options)
  } catch (err) {
    if (!/Failed to launch the browser process/.test(String(err?.message))) throw err
    console.error(`browser launch failed, retrying once in 10 s: ${String(err.message).split('\n')[0]}`)
    await sleep(10_000)
    return puppeteer.launch(options)
  }
}

/**
 * A page at one size and theme. `reducedMotion` true for measurement and
 * shots (stable frames); false for the smoothness check.
 */
export async function preparePage(browser, { w, h, theme, zoom = null, reducedMotion = true }) {
  // One browser context per page: pages in one context share localStorage,
  // and every page writes its own theme into `referralfinderx.settings`, so
  // pages run side by side would flip each other's theme. page.close() also
  // closes the context.
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  const closePage = page.close.bind(page)
  page.close = async (opts) => {
    try { await closePage(opts) } finally { await context.close().catch(() => {}) }
  }
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([
    { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' },
    { name: 'prefers-color-scheme', value: theme },
  ])
  await page.evaluateOnNewDocument((key, appearance, zoomPct) => {
    try {
      const prev = JSON.parse(localStorage.getItem(key) || '{}')
      localStorage.setItem(key, JSON.stringify({ ...prev, appearance, ...(zoomPct ? { zoom: zoomPct } : {}) }))
    } catch { /* storage blocked: the default (dark) paints */ }
  }, SETTINGS_KEY, theme, zoom)
  return page
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Load a route and wait until it has rendered and settled. */
export async function openRoute(page, base, url, { settleMs = 700 } = {}) {
  const full = routeUrl(base, url)
  const errors = []
  const onError = (e) => errors.push(String(e?.message ?? e))
  page.on('pageerror', onError)
  try {
    await page.goto(full, { waitUntil: 'networkidle0', timeout: 30_000 })
  } catch {
    // a long-poll or socket can keep the network busy: fall back to load
    await page.goto(full, { waitUntil: 'load', timeout: 30_000 }).catch(() => {})
  }
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  // A `cl=` state is reached by the fixture's driver (src/dev/changeRequestFixture.ts), which
  // clicks and types for some seconds; wait for its ready mark so a shot never catches it mid-way.
  if (/[?&]cl=/.test(url)) {
    await page.waitForFunction(() => document.documentElement.dataset.clReady !== undefined, { timeout: 30_000 }).catch(() => {})
  }
  await sleep(settleMs)
  // the dev harness's own panel is not the product: hide it before measuring
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-fixture]')) el.style.display = 'none'
  }).catch(() => {})
  page.off('pageerror', onError)
  // the theme (and root font size) the page actually painted, so a caller can
  // prove it got what it asked for
  const painted = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    fontPx: parseFloat(getComputedStyle(document.documentElement).fontSize) || null,
  })).catch(() => ({ theme: null, fontPx: null }))
  return { url: full, errors, theme: painted.theme, fontPx: painted.fontPx }
}

export { sleep }
