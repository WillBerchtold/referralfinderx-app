#!/usr/bin/env node
/**
 * Smoothness check (dev-only, not shipped).
 *
 *   node scripts/screens/smooth.mjs [--base http://localhost:5182]
 *        [--scenarios <WORK_DIR>/checks/smooth-scenarios.json]
 *        [--only id,...] [--size 1440x900] [--theme dark] [--out file.json]
 *
 * For each scenario ({id, url, steps:[{click: selector}|{wait: ms}|
 * {key: "Control+K"}], measure: selector}), with prefers-reduced-motion:
 * no-preference, so the motion under test runs:
 *   1. warm up once: load, run the steps, make the measured click, let it settle
 *   2. load again, run the steps, then record requestAnimationFrame
 *      timestamps from just before the measured click for 1.5 s after it
 *   3. then 3 s of idle, observing long tasks (PerformanceObserver 'longtask')
 *
 * A "frame over 16.7 ms" is a rAF delta over 20 ms: one missed vsync, with a
 * 3.3 ms jitter allowance for timer and compositor noise. Any such frame, or
 * any long task in the idle window, is a FAIL. Long tasks during the 1.5 s
 * window are reported too (they are what usually causes the dropped frame).
 * Selectors are puppeteer selectors (CSS, ::-p-text(...), ::-p-aria(...)).
 *
 * The dev server runs React in development mode, which is slower than the
 * production bundle: a pass here is conservative, a fail worth a look in a
 * production preview before blaming the component.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BASE_URL, CHECKS_DIR } from './paths.mjs'
import { DEFAULT_BASE, argValue, launch, openRoute, parseSize, preparePage, sleep } from './browser.mjs'

export const FRAME_BUDGET_MS = 20
export const WINDOW_MS = 1500
export const IDLE_MS = 3000

async function runSteps(page, steps) {
  for (const step of steps) {
    if (step.click) {
      const el = await page.waitForSelector(step.click, { visible: true, timeout: 10_000 })
      await el.click()
    } else if (step.key) {
      await page.keyboard.press(step.key)
    } else if (step.type) {
      await page.keyboard.type(step.type)
    }
    if (step.wait) await sleep(step.wait)
  }
}

/** Click `selector` and measure the frames after it and the idle after that. */
async function measured(page, selector) {
  const target = await page.waitForSelector(selector, { visible: true, timeout: 10_000 })
  await page.evaluate(() => {
    window.__screensSmooth = { frames: [], tasks: [], stop: false }
    const s = window.__screensSmooth
    try {
      s.observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) s.tasks.push({ start: e.startTime, duration: e.duration })
      })
      s.observer.observe({ type: 'longtask', buffered: false })
    } catch { s.noLongtask = true }
    const tick = (t) => { if (!s.stop) { s.frames.push(t); requestAnimationFrame(tick) } }
    requestAnimationFrame(tick)
  })
  await sleep(100) // a few frames before the click, so the first delta has a start
  const clickAt = await page.evaluate(() => performance.now())
  await target.click()
  await sleep(WINDOW_MS)
  const windowEnd = await page.evaluate(() => performance.now())
  await sleep(IDLE_MS)
  return page.evaluate((clickAt, windowEnd) => {
    const s = window.__screensSmooth
    s.stop = true
    s.observer?.disconnect()
    const frames = s.frames.filter((t) => t >= clickAt - 34 && t <= windowEnd)
    const deltas = []
    for (let i = 1; i < frames.length; i++) if (frames[i] >= clickAt) deltas.push(+(frames[i] - frames[i - 1]).toFixed(2))
    return {
      deltas,
      tasksInWindow: s.tasks.filter((t) => t.start >= clickAt && t.start < windowEnd),
      tasksInIdle: s.tasks.filter((t) => t.start >= windowEnd),
      longtaskSupported: !s.noLongtask,
    }
  }, clickAt, windowEnd)
}

export async function runSmooth({ base, scenarios, size = '1440x900', theme = 'dark', log = console.log }) {
  const { w, h } = parseSize(size)
  const browser = await launch()
  const results = []
  try {
    for (const sc of scenarios) {
      const page = await preparePage(browser, { w, h, theme, reducedMotion: false })
      await page.bringToFront()
      const r = { id: sc.id, url: sc.url, measure: sc.measure }
      try {
        // warm-up (module compile, fonts, first paint of the overlay)
        await openRoute(page, base, sc.url)
        await runSteps(page, sc.steps ?? [])
        await (await page.waitForSelector(sc.measure, { visible: true, timeout: 10_000 })).click()
        await sleep(WINDOW_MS)
        // measured run
        await openRoute(page, base, sc.url)
        await runSteps(page, sc.steps ?? [])
        const m = await measured(page, sc.measure)
        const slow = m.deltas.filter((d) => d > FRAME_BUDGET_MS)
        Object.assign(r, {
          frames: m.deltas.length,
          worstFrameMs: m.deltas.length ? Math.max(...m.deltas) : null,
          medianFrameMs: m.deltas.length ? [...m.deltas].sort((a, b) => a - b)[m.deltas.length >> 1] : null,
          framesOver20ms: slow.length,
          slowFrames: slow,
          longTasksInWindow: m.tasksInWindow.map((t) => Math.round(t.duration)),
          longTasksInIdle: m.tasksInIdle.map((t) => Math.round(t.duration)),
          longtaskSupported: m.longtaskSupported,
        })
        r.status = slow.length || m.tasksInIdle.length ? 'FAIL' : 'PASS'
        if (!m.deltas.length) { r.status = 'FAIL'; r.error = 'no frames recorded' }
      } catch (e) {
        r.status = 'FAIL'
        r.error = String(e.message ?? e).slice(0, 300)
      } finally {
        await page.close().catch(() => {})
      }
      log(`  ${r.status}  ${sc.id}: ${r.error ?? `${r.frames} frames, worst ${r.worstFrameMs} ms, ${r.framesOver20ms} over ${FRAME_BUDGET_MS} ms; long tasks idle [${r.longTasksInIdle}] window [${r.longTasksInWindow}]`}`)
      results.push(r)
    }
  } finally {
    await browser.close()
  }
  const failing = results.filter((r) => r.status === 'FAIL')
  return {
    status: failing.length ? 'FAIL' : 'PASS',
    rule: `a frame over 16.7 ms = a requestAnimationFrame delta over ${FRAME_BUDGET_MS} ms (one missed vsync, 3.3 ms jitter allowance); measured ${WINDOW_MS} ms after the click, then long tasks in ${IDLE_MS} ms idle; warmed up once; reduced motion off; ${size} ${theme}`,
    summary: { scenarios: results.length, failing: failing.length },
    results,
  }
}

async function main() {
  const base = argValue('base', BASE_URL ?? DEFAULT_BASE)
  const file = argValue('scenarios', join(CHECKS_DIR, 'smooth-scenarios.json'))
  let scenarios = JSON.parse(readFileSync(file, 'utf8'))
  const only = argValue('only', null)
  if (only) scenarios = scenarios.filter((s) => only.split(',').includes(s.id))
  const out = argValue('out', join(CHECKS_DIR, 'smooth-latest.json'))
  console.log(`smooth: ${scenarios.length} scenarios on ${base}`)
  const report = await runSmooth({ base, scenarios, size: argValue('size', '1440x900'), theme: argValue('theme', 'dark') })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(report, null, 1))
  console.log(`\n${report.status}: ${report.summary.scenarios} scenarios, ${report.summary.failing} failing\n${report.rule}\nwritten: ${out}`)
  process.exit(report.status === 'PASS' ? 0 : 1)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) await main()
