#!/usr/bin/env node
/**
 * Screenshots (dev-only, not shipped).
 *
 *   node scripts/screens/shots.mjs [--name NAME] [--routes id,...|all]
 *        [--sizes five|pd|containment|stress|WxH[@Z],...] [--themes dark,light]
 *        [--base http://localhost:5182] [--out dir] [--concurrency 3] [--full]
 *
 * Viewport shots (never full page: the page itself must not scroll) to
 * <shots folder under WORK_DIR>/<name, default `latest`>/<id>-<theme>-<W>x<H>[@Z].png, plus index.json
 * listing each shot with its route, url, size, theme and any page error.
 * Sizes as layout-check takes them (browser.mjs SIZE_SETS and resolveSizes):
 * `five` = 390x844, 768x1024, 1024x768, 1280x960, 1440x900, 1920x1080 (the
 * default); `pd` = 390x844 + 1920x1080; `containment`; `stress` = 360x780 and
 * 390x844@125 (`@125`: the app's text size at 125 %). Sets and sizes mix:
 * `five,stress`. The review queue also gets 1910x990 when `five` is asked
 * for. Reduced motion on, so every frame is stable.
 *
 * `--full`: one full-height image per shot instead (`...-full.png`), for a
 * phone's record or panel whose lower rows sit below the fold. The page
 * scrolls inside its own boxes, not the document, so the viewport is made as
 * tall as the tallest scrolling box needs and the shot is taken at that
 * height; the width, the text size and the theme stay as asked.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BASE_URL, SHOTS } from './paths.mjs'
import {
  DEFAULT_BASE, WIDE_ROUTES, argValue, launch, openRoute, parseSize, preparePage, resolveSizes, selectRoutes, sizeTag,
} from './browser.mjs'

export async function runShots({ name, routes, sizes, themes, base, out, concurrency = 3, wide = true, full = false, log = console.log }) {
  mkdirSync(out, { recursive: true })
  const jobs = []
  for (const route of routes) {
    for (const size of [...sizes, ...(wide ? WIDE_ROUTES[route.id] ?? [] : [])]) {
      for (const theme of themes) jobs.push({ route, size, theme })
    }
  }
  const browser = await launch()
  const shots = []
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const { route, size, theme } = jobs[next++]
      const { w, h, zoom } = parseSize(size)
      const file = `${route.id}-${theme}-${sizeTag(size)}${full ? '-full' : ''}.png`
      const page = await preparePage(browser, { w, h, theme, zoom, reducedMotion: true })
      const entry = { id: route.id, label: route.label, url: route.url, theme, size, file, ...(full ? { full: true } : {}) }
      try {
        const { errors, theme: painted, fontPx } = await openRoute(page, base, route.url, { settleMs: 900 })
        if (errors.length) entry.pageErrors = errors
        entry.paintedTheme = painted
        if (painted !== theme) throw new Error(`asked for ${theme}, page painted ${painted}`)
        if (zoom && Math.abs((fontPx ?? 0) - 16 * zoom / 100) > 0.5) throw new Error(`asked for ${zoom} % text, page painted ${fontPx} px`)
        if (full) entry.fullHeight = await growToContent(page, w, h)
        try {
          await page.screenshot({ path: join(out, file), fullPage: false })
        } catch (e) {
          // one retry: a capture can time out while the machine is busy
          entry.retried = String(e.message ?? e).slice(0, 120)
          await page.screenshot({ path: join(out, file), fullPage: false })
        }
      } catch (e) {
        entry.error = String(e.message ?? e).slice(0, 200)
      } finally {
        await page.close().catch(() => {})
      }
      shots.push(entry)
      if (shots.length % 20 === 0) log(`  shots ${shots.length}/${jobs.length}`)
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker))
  } finally {
    await browser.close()
  }
  shots.sort((a, b) => a.file.localeCompare(b.file))
  const index = { name, base, taken: new Date().toISOString(), sizes, themes, count: shots.length, failed: shots.filter((s) => s.error).length, shots }
  writeFileSync(join(out, full ? 'index-full.json' : 'index.json'), JSON.stringify(index, null, 1))
  return index
}

/** Make the viewport as tall as the page's content needs (the tallest scrolling box, or the document), twice,
 *  since a taller window can lay the page out again. Returns the height used. */
async function growToContent(page, w, h) {
  let height = h
  for (let i = 0; i < 2; i++) {
    const extra = await page.evaluate(() => {
      let most = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      for (const el of document.querySelectorAll('*')) {
        const oy = getComputedStyle(el).overflowY
        if ((oy === 'auto' || oy === 'scroll') && el.clientHeight > 0) most = Math.max(most, el.scrollHeight - el.clientHeight)
      }
      return Math.ceil(most)
    })
    if (extra <= 1) break
    height = Math.min(height + extra, 12000)
    await page.setViewport({ width: w, height, deviceScaleFactor: 1 })
    await new Promise((r) => setTimeout(r, 500))
  }
  return height
}

async function main() {
  const name = argValue('name', 'latest')
  if (name === true) {
    console.error('usage: shots.mjs [--name NAME] [--routes id,...|all] [--sizes five|pd|containment|stress|WxH[@Z],...] [--themes dark,light] [--base URL] [--out dir]')
    process.exit(2)
  }
  const routes = selectRoutes(argValue('routes', 'all'))
  const sizesArg = String(argValue('sizes', 'five'))
  const sizes = resolveSizes(sizesArg)
  const themes = argValue('themes', 'dark,light').split(',')
  const base = argValue('base', BASE_URL ?? DEFAULT_BASE)
  const out = argValue('out', join(SHOTS, name))
  console.log(`shots: ${routes.length} routes x ${sizes.length} sizes x ${themes.length} themes -> ${out}`)
  const full = argValue('full', false) !== false
  const index = await runShots({ name, routes, sizes, themes, base, out, concurrency: +argValue('concurrency', 3), wide: !full && sizesArg.split(',').map((p) => p.trim()).includes('five'), full })
  console.log(`${index.count} shots, ${index.failed} failed; index: ${join(out, full ? 'index-full.json' : 'index.json')}`)
  process.exit(index.failed ? 1 : 0)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) await main()
