#!/usr/bin/env node
/**
 * The map page's screenshots (dev-only, not shipped).
 *
 *   node scripts/screens/map.mjs --base http://localhost:5173
 *        [--fallback-base http://localhost:5174] [--out docs/screens/map]
 *        [--sizes 1366x768,375x812,1920x1080] [--themes light,dark]
 *
 * `--base` is a sample-mode dev server with the sample tile file in place
 * (`npm run map:sample -- --into-repo`, then `npm run sample`). Each size and
 * theme gets the same search in Milwaukee with Northfield Health Plan.
 * The views are `town`, `filters`, `card`, `radius` (the two-mile ring) and, when
 * `--fallback-base` names a second sample server started with an empty
 * `VITE_MAP_TILES_URL`, `fallback` (the list with its one line where the map
 * would be). Files are `<view>-<width>-<theme>.png`.
 *
 * Every office, phone and address in these pictures is invented. The streets,
 * places and labels drawn under the pins are the real OpenStreetMap basemap.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './paths.mjs'
import { argValue, launch, parseSize, preparePage, routeUrl } from './browser.mjs'

const SEARCH = '/ui-shell#/?locations=town%3A5507953000&insurances=3'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function open(page, base) {
  await page.goto(routeUrl(base, SEARCH), { waitUntil: 'load', timeout: 60_000 })
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-fixture]')) el.style.display = 'none'
  })
  await page.waitForSelector('.mx [data-row]', { timeout: 30_000 })
  await page.waitForFunction(() => /^\d+ offices?$/.test(document.querySelector('.mx-summary h1')?.textContent ?? ''))
}

async function settle(page, drawn) {
  await page.mouse.move(1, 1)
  if (drawn) {
    await page.waitForSelector('.mapx-map[data-map-drawn] .pin', { timeout: 30_000 })
    await page.waitForSelector('.mapx-credit a')
  } else await page.waitForSelector('.mapx-line')
  await page.evaluate(() => document.fonts.ready)
  await sleep(1200)
}

async function capture(browser, { base, fallbackBase, size, theme, out }) {
  const { w, h } = parseSize(size)
  const page = await preparePage(browser, { w, h, theme })
  const errors = []
  const hosts = new Set()
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)))
  page.on('request', (r) => hosts.add(new URL(r.url()).host))
  const save = (view) => page.screenshot({ path: join(out, `${view}-${w}-${theme}.png`) })
  try {
    await open(page, base)
    await settle(page, true)
    await save('town')
    await page.click('.mx-filter')
    await page.waitForSelector('.mx-filter-panel')
    await settle(page, true)
    await save('filters')
    await page.click('.mx-filter-title button')
    await page.locator('.mx [data-row]:nth-of-type(3) .name button').click()
    await page.waitForSelector('.pin.sel')
    await settle(page, true)
    await save('card')
    await page.click('.mx-card .nav button')
    await page.waitForSelector('.mx-summary')
    await page.click('.mx-filter')
    await page.locator('.mx-options ::-p-text(2 mi)').click()
    await page.click('.mx-filter-title button')
    await page.waitForSelector('.chip[aria-label^="Remove Within"]')
    await settle(page, true)
    await save('radius')
    if (fallbackBase) {
      await open(page, fallbackBase)
      await settle(page, false)
      await save('fallback')
    }
  } finally {
    await page.close()
  }
  return { errors, hosts: [...hosts] }
}

const base = argValue('base', 'http://localhost:5173')
const fallbackBase = argValue('fallback-base', null)
const out = argValue('out', join(ROOT, 'docs', 'screens', 'map'))
const sizes = String(argValue('sizes', '1366x768,375x812')).split(',')
const themes = String(argValue('themes', 'light,dark')).split(',')
mkdirSync(out, { recursive: true })
const browser = await launch()
try {
  for (const size of sizes) {
    for (const theme of themes) {
      const { errors, hosts } = await capture(browser, { base, fallbackBase, size, theme, out })
      const others = hosts.filter((x) => x !== new URL(base).host && (!fallbackBase || x !== new URL(fallbackBase).host))
      console.log(`${size} ${theme}: page errors ${errors.length ? errors.join(' | ') : 'none'}; other hosts ${others.join(', ') || 'none'}`)
    }
  }
} finally {
  await browser.close()
}
