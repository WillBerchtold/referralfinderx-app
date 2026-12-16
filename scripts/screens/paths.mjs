/**
 * Where things are, for the screen checks (dev-only, not shipped).
 *
 * ROOT        the checkout these scripts live in
 * WORK_DIR    the folder for the checks' inputs and outputs: SCREENS_DIR if
 *             set, else `.screens/` in the checkout (git-ignored)
 * CHECKS_DIR  inputs and reports of the layout, click-through and smoothness
 *             checks (banned-words.json, owned-routes.txt,
 *             smooth-scenarios.json, the latest reports)
 * SHOTS       screenshots, one folder per named set
 * BROWSER     a Chromium-based browser: SCREENS_BROWSER if set, else the
 *             usual install path for this platform
 * puppeteer-core is not a dependency of the app: install it where
 * SCREENS_PUPPETEER_DIR points (default: the checkout itself).
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

export const WORK_DIR = process.env.SCREENS_DIR ?? join(ROOT, '.screens')
export const CHECKS_DIR = join(WORK_DIR, 'checks')
export const SHOTS = join(WORK_DIR, 'shots')

export const PUPPETEER_DIR = process.env.SCREENS_PUPPETEER_DIR ?? ROOT

const DEFAULT_BROWSER = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
}[process.platform] ?? '/usr/bin/google-chrome'
export const BROWSER = process.env.SCREENS_BROWSER ?? DEFAULT_BROWSER

/** The base URL of a running dev server; `--base` overrides it per run. */
export const BASE_URL = process.env.SCREENS_BASE_URL

export function loadPuppeteer() {
  const require = createRequire(join(PUPPETEER_DIR, 'node_modules', 'noop.js'))
  return require('puppeteer-core')
}

/** Why the tests that open a browser cannot run here, or false when they can: they need BROWSER and puppeteer-core. */
export function browserTestSkip() {
  if (!existsSync(BROWSER)) return `no browser at ${BROWSER}`
  try {
    loadPuppeteer()
    return false
  } catch (e) {
    if (e?.code !== 'MODULE_NOT_FOUND') throw e
    return `puppeteer-core is not installed in ${PUPPETEER_DIR}`
  }
}

/** A list file under CHECKS_DIR: one entry per line, `#` comments and blank lines dropped. Missing file: []. */
export function readList(name) {
  const p = join(CHECKS_DIR, name)
  if (!existsSync(p)) return []
  return readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean)
}
