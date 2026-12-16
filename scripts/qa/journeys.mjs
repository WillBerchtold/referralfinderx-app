#!/usr/bin/env node
/**
 * QA journeys: the key clinic tasks,
 * run in a real browser like a person, at desktop and phone width, with a
 * screenshot per step and one short pass/fail report.
 *
 *   node scripts/qa/journeys.mjs --dist DIR [--out DIR] [--sizes 1280x960,390x844]
 *        [--only J01,J02] [--repeat 2]
 *   node scripts/qa/journeys.mjs --live https://app.example.com [--out DIR]
 *
 * --dist: a development-mode static build of the commit under test:
 *     node scripts/qa/build-fixture.mjs --outDir DIR
 *   Its build values come only from the committed scripts/qa/fixture-env.json
 *   (fictional .example hosts); it reads no .env file and refuses without the fixture.
 *   No server runs: every request to http://qa.localhost is answered from DIR
 *   by the browser's request interception, and EVERY other request is refused
 *   and counted (a fixture journey that tries the network fails). The app's
 *   own fixture shell (/ui-shell, /ui-signin; src/dev) stands in for the API,
 *   so no sign-in, no account and no credential is ever involved.
 *
 * --live: signed-out checks against a deployed app (scripts/qa/live.json).
 *   Plain page loads only: it never signs in, never types into a sign-in
 *   form, never opens a setup link, never posts.
 *
 *   QA_EMAIL=... QA_PASSWORD=... node scripts/qa/journeys.mjs --base http://127.0.0.1:8766 --journeys scripts/qa/stack.json
 *
 * --base: a local stack (the app and its API on 127.0.0.1, with made-up
 *   data and a made-up account). The spec's
 *   "prelude" signs in once; a step's typed text may come from an
 *   environment name ("env"), never written, logged or put in a report.
 *   Every request that leaves 127.0.0.1 / localhost is refused and counted.
 *
 * A step fails on: its control or text missing (10 s), an error screen, a
 * console error or page error, sideways scroll, or (live) a 5xx answer.
 * Exit 0 all pass, 1 a journey failed, 2 usage or setup error.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const FIXTURE_ORIGIN = 'http://qa.localhost'
export const DEFAULT_SIZES = ['1280x960', '390x844']
export const STEP_TIMEOUT_MS = 10_000
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json',
}
/** Console noise that is the harness, not the app (the dead fixture addresses). --dist only: live and the local
 * stack must see a failed load (a missing chunk after a deploy is exactly what this check is for). */
export const IGNORED_CONSOLE = [
  /net::ERR_FAILED/, /Failed to load resource/,
]
/**
 * Third-party frames whose own console lines are not the app's (live only):
 * Cloudflare's sign-in check logs a styled line ("%c%d font-size:0;...")
 * from its own frame now and then (about one run in three on the phone
 * sign-in). Only lines whose source is this origin are skipped.
 */
export const IGNORED_SOURCES = [/^https:\/\/challenges\.cloudflare\.com\//]

export function argValue(argv, name, fallback = null) {
  const i = argv.indexOf(`--${name}`)
  if (i === -1) return fallback
  const v = argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}

export function parseSize(s) {
  const m = /^(\d+)x(\d+)$/.exec(String(s).trim())
  if (!m) throw new Error(`bad size "${s}": expected WxH`)
  return { w: +m[1], h: +m[2], tag: `${m[1]}x${m[2]}`, phone: +m[1] < 768 }
}

/** The file a fixture request is answered with: the asset, else index.html (the app routes itself). */
export function distFileFor(dist, url) {
  const u = new URL(url)
  let rel
  try { rel = decodeURIComponent(u.pathname) } catch { return null }
  if (rel.includes('..') || rel.includes('\0')) return null
  let f = join(dist, rel)
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(dist, 'index.html')
  return f
}

/**
 * A step's target as a Puppeteer selector. One of:
 *   { role, name }   accessible role and name (exact)
 *   { name }         accessible name, any role
 *   { text }         visible text (substring)
 *   { css }          a CSS selector (last resort; say why beside the step)
 */
export function selectorFor(t) {
  if (!t || typeof t !== 'object') throw new Error('step target missing')
  const q = (s) => String(s).replace(/"/g, '\\"')
  if (t.role && t.name) return `::-p-aria([name="${q(t.name)}"][role="${q(t.role)}"])`
  if (t.name) return `::-p-aria(${t.name})`
  if (t.text) return `::-p-text(${t.text})`
  if (t.css) return t.css
  throw new Error(`step target needs role+name, name, text or css: ${JSON.stringify(t)}`)
}

/** Does this step apply at this size? `only: "phone" | "desktop"`. */
export function stepApplies(step, size) {
  if (!step.only) return true
  return step.only === 'phone' ? size.phone : !size.phone
}

export function validateJourneys(spec) {
  const problems = []
  if (!spec || !Array.isArray(spec.journeys)) return ['no "journeys" array']
  const ids = new Set()
  for (const j of spec.journeys) {
    if (!/^[JL]\d\d$/.test(j.id ?? '')) problems.push(`bad id ${j.id}`)
    if (ids.has(j.id)) problems.push(`duplicate id ${j.id}`)
    ids.add(j.id)
    if (!j.name) problems.push(`${j.id}: no name`)
    if (!j.start || !j.start.startsWith('/')) problems.push(`${j.id}: start must be a path`)
    if (!Array.isArray(j.steps) || j.steps.length === 0) problems.push(`${j.id}: no steps`)
    for (const [n, s] of (j.steps ?? []).entries()) {
      const kinds = ['click', 'type', 'press', 'expect', 'expectGone', 'goto'].filter((k) => k in s)
      if (kinds.length !== 1) problems.push(`${j.id} step ${n + 1}: exactly one of click/type/press/expect/expectGone/goto`)
      if (!s.says) problems.push(`${j.id} step ${n + 1}: "says" (the plain words) missing`)
      if ('type' in s && !('text' in s) && !s.env) problems.push(`${j.id} step ${n + 1}: a type step needs "text" or "env"`)
    }
  }
  return problems
}

/** A spec that may run against the live app: plain loads and clicks only, nothing typed, no sign-in. */
export function liveSafeProblems(spec) {
  const out = []
  if (spec?.prelude) out.push('a live spec may not have a "prelude" (no sign-in on live)')
  for (const j of spec?.journeys ?? []) for (const [n, s] of (j.steps ?? []).entries()) {
    if ('type' in s || s.env) out.push(`${j.id} step ${n + 1}: nothing is typed on live`)
  }
  return out
}

/** The one-page report. First line: the verdict. Then one line per failure. */
export function renderReport({ label, head, runs, blocked, startedAt }) {
  const fails = runs.filter((r) => !r.ok)
  const journeys = new Set(runs.map((r) => r.id))
  const failedJourneys = new Set(fails.map((r) => r.id))
  const lines = []
  if (runs.length === 0) lines.push(`FAIL: no journey ran (${label}).`)
  else if (fails.length === 0 && blocked?.length) lines.push(`FAIL: every journey passed, but ${blocked.length} request(s) tried to leave and were refused (${label}${head ? `, ${head}` : ''}).`)
  else lines.push(fails.length === 0
    ? `PASS: ${journeys.size} of ${journeys.size} journeys at every size (${label}${head ? `, ${head}` : ''}).`
    : `FAIL: ${failedJourneys.size} of ${journeys.size} journeys broke (${label}${head ? `, ${head}` : ''}).`)
  lines.push('')
  for (const r of fails) {
    lines.push(`- ${r.id} ${r.name}, ${r.size}: step ${r.failedStep.n} "${r.failedStep.says}": ${r.failedStep.why}. Shot: ${r.failedStep.shot}`)
  }
  if (blocked?.length) lines.push(`- Network: ${blocked.length} request(s) left the page and were refused (first: ${blocked[0]}).`)
  if (fails.length) lines.push('')
  lines.push(`Ran ${startedAt}. ${runs.length} runs (journey x size). Screenshots beside this report.`)
  return lines.join('\n') + '\n'
}

async function findOne(page, target, timeout) {
  const sel = selectorFor(target)
  const handle = await page.waitForSelector(sel, { visible: true, timeout })
  if (!handle) throw new Error(`not found: ${sel}`)
  return handle
}

async function sideways(page) {
  return page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement
    return el.scrollWidth > window.innerWidth + 1 ? el.scrollWidth - window.innerWidth : 0
  })
}

/** In the page: outline in red every visible box whose right edge is past the screen, and mark the edge. */
function markPastEdge() {
  const w = window.innerWidth
  let n = 0
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0 || r.right <= w + 1 || r.left >= w) continue
    if (el.parentElement && el.parentElement.getBoundingClientRect().right > w + 1) continue
    el.style.outline = '3px solid #e5484d'
    el.style.outlineOffset = '-3px'
    if (++n >= 40) break
  }
  const bar = document.createElement('div')
  bar.setAttribute('style', 'position:fixed;top:0;right:0;width:6px;height:100vh;background:#e5484d;z-index:2147483647')
  document.body.appendChild(bar)
  return n
}

/** The design checks' box-by-box rule (scripts/screens/containment.mjs): a control or text past its card. */
async function spills(page) {
  const { containment, CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED } = await import('../screens/containment.mjs')
  const found = await page.evaluate(containment, { limit: 10 })
  const bad = (found || []).filter((v) => CONTAINMENT_FAIL.includes(v.kind) || v.kind === CONTAINMENT_TRUNCATED)
  if (!bad.length) return null
  const v = bad[0]
  return `${bad.length} box(es) spill out of their card; first: ${v.kind} ${v.el ?? ''} "${String(v.text ?? '').slice(0, 40)}" ${v.px ?? '?'}px`
}

/**
 * A page that keeps scrolling or redrawing by itself (seen in the field: the
 * page scrolled and flashed in a loop). Two readings 800 ms apart, no input between.
 */
async function restless(page) {
  const read = () => page.evaluate(() => {
    const boxes = [document.scrollingElement, ...document.querySelectorAll('main, [data-scroll], .overflow-y-auto')]
    return boxes.filter(Boolean).map((b) => Math.round(b.scrollTop)).join(',') + '|' + document.body.innerText.length
  })
  const a = await read(); await new Promise((r) => setTimeout(r, 800)); const b = await read()
  if (a === b) return null
  await new Promise((r) => setTimeout(r, 800)); const c = await read()
  return b === c ? null : `the page keeps scrolling or redrawing by itself (${a} -> ${b} -> ${c})`
}

/** A slow network-idle wait is fine (the steps wait for themselves); any other navigation error is a failure. */
function onlyTimeout(e) { if (e?.name !== 'TimeoutError') throw e }

async function errorScreen(page) {
  return page.evaluate(() => {
    const t = document.body?.innerText ?? ''
    return /Something went wrong|Unexpected Application Error|Cannot read properties/i.test(t) ? t.slice(0, 120) : null
  })
}

async function runStep(page, step, base) {
  if (step.goto) {
    await page.goto(base + step.goto + (step.goto.includes('#') ? '' : ''), { waitUntil: 'networkidle0', timeout: 30_000 }).catch(onlyTimeout)
    return
  }
  if (step.click) { const h = await findOne(page, step.click, STEP_TIMEOUT_MS); await h.click(); return }
  if (step.type) {
    const h = await findOne(page, step.type, STEP_TIMEOUT_MS)
    await h.click({ clickCount: 3 })
    const text = step.env ? process.env[step.env] : step.text
    if (step.env && !text) throw new Error(`${step.env} is not set`)
    await h.type(String(text ?? ''), { delay: 15 })
    return
  }
  if (step.press) { await page.keyboard.press(step.press); return }
  if (step.expect) { await findOne(page, step.expect, step.timeout ?? STEP_TIMEOUT_MS); return }
  if (step.expectGone) {
    await page.waitForSelector(selectorFor(step.expectGone), { hidden: true, timeout: STEP_TIMEOUT_MS })
  }
}

async function launch() {
  const { loadPuppeteer } = await import('../screens/paths.mjs')
  const puppeteer = loadPuppeteer()
  const exe = process.env.QA_BROWSER ?? process.env.SCREENS_BROWSER ??
    (process.platform === 'darwin' ? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' : undefined)
  return puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check'] })
}

async function newPage(browser, size, { dist, blocked, live, local }) {
  const page = await browser.newPage()
  await page.setBypassServiceWorker(true).catch(() => {})
  await page.setViewport({ width: size.w, height: size.h, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone })
  const errors = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    const from = m.location()?.url ?? ''
    if (IGNORED_SOURCES.some((re) => re.test(from))) return
    if (!(dist && IGNORED_CONSOLE.some((re) => re.test(t)))) errors.push(`${t.slice(0, 200)}${from ? ` [from ${from.slice(0, 120)}]` : ''}`)
  })
  page.on('pageerror', (e) => errors.push(`page error: ${String(e?.message ?? e).slice(0, 200)}`))
  const bad = []
  if (dist) {
    await page.setRequestInterception(true)
    page.on('request', (r) => {
      const url = r.url()
      if (url.startsWith('data:') || url.startsWith('blob:')) return r.continue()
      if (!url.startsWith(FIXTURE_ORIGIN + '/')) { blocked.push(url); return r.abort('blockedbyclient') }
      const f = distFileFor(dist, url)
      if (!f) return r.respond({ status: 404, body: '' })
      return r.respond({ status: 200, contentType: MIME[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) })
    })
  }
  if (local) {
    await page.setRequestInterception(true)
    page.on('request', (r) => {
      const url = r.url()
      if (/^(data|blob):/.test(url)) return r.continue()
      let host = ''
      try { host = new URL(url).hostname } catch {}
      if (host === '127.0.0.1' || host === 'localhost') return r.continue()
      blocked.push(url); return r.abort('blockedbyclient')
    })
  }
  if (live || local) page.on('response', (res) => { if (res.status() >= 500) bad.push(`${res.status()} ${res.url()}`) })
  return { page, errors, bad }
}

async function runJourney(browser, j, size, ctx) {
  const shotDir = join(ctx.out, j.id, size.tag)
  mkdirSync(shotDir, { recursive: true })
  const { page, errors, bad } = await newPage(browser, size, ctx)
  const base = ctx.base
  const result = { id: j.id, name: j.name, size: size.tag, ok: true, steps: 0, failedStep: null }
  const fail = async (n, step, why) => {
    const shot = join(shotDir, `${String(n).padStart(2, '0')}-FAIL.png`)
    // A clipped spill is invisible in a plain screenshot: outline every box that runs past the screen's right edge.
    if (/spill out of their card|scrolls sideways/.test(why)) await page.evaluate(markPastEdge).catch(() => {})
    if (!step.env) await page.screenshot({ path: shot }).catch(() => {})
    result.ok = false
    result.failedStep = { n, says: step.says, why, shot }
  }
  try {
    if (ctx.prepare) await ctx.prepare(page)
    await page.goto(base + j.start, { waitUntil: 'networkidle0', timeout: 30_000 }).catch(onlyTimeout)
    const steps = j.steps.filter((s) => stepApplies(s, size))
    for (const [i, step] of steps.entries()) {
      const n = i + 1
      const t0 = Date.now()
      try {
        await runStep(page, step, base)
      } catch (e) {
        await fail(n, step, `${step.expect || step.click || step.type ? 'not found within 10 s' : 'did not work'} (${String(e?.message ?? e).split('\n')[0].slice(0, 140)})`)
        break
      }
      await new Promise((r) => setTimeout(r, step.settleMs ?? 350))
      const took = Date.now() - t0
      const es = await errorScreen(page)
      if (es) { await fail(n, step, `error screen: ${es}`); break }
      if (errors.length) { await fail(n, step, `console error: ${errors[0]}`); break }
      if (bad.length) { await fail(n, step, `server answered ${bad[0]}`); break }
      const side = await sideways(page)
      if (side) { await fail(n, step, `page scrolls sideways by ${side}px`); break }
      const moving = await restless(page)
      if (moving) { await fail(n, step, moving); break }
      const spill = ctx.containment === false ? null : await spills(page)
      if (spill) { await fail(n, step, spill); break }
      if (took > STEP_TIMEOUT_MS + 2_000) { await fail(n, step, `took ${took} ms`); break }
      if (!step.env) await page.screenshot({ path: join(shotDir, `${String(n).padStart(2, '0')}.png`) })
      result.steps = n
    }
  } finally {
    await page.close().catch(() => {})
  }
  return result
}

export async function main(argv = process.argv.slice(2)) {
  const dist = argValue(argv, 'dist')
  const live = argValue(argv, 'live')
  const local = argValue(argv, 'base')
  if ([dist, live, local].filter(Boolean).length !== 1) {
    console.error('usage: journeys.mjs --dist DIR | --live URL | --base http://127.0.0.1:PORT [--journeys FILE] [--out DIR] [--sizes WxH,...] [--only J01,...] [--repeat N]')
    return 2
  }
  if (dist && !existsSync(join(dist, 'index.html'))) { console.error(`no index.html in ${dist}`); return 2 }
  if (local && !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(String(local))) { console.error('--base must be http://127.0.0.1:PORT'); return 2 }
  const specFile = argValue(argv, 'journeys', join(HERE, live ? 'live.json' : 'journeys.json'))
  const spec = JSON.parse(readFileSync(specFile, 'utf8'))
  const problems = validateJourneys(spec)
  if (problems.length) { console.error(problems.join('\n')); return 2 }
  if (live) {
    if (!/^https:\/\/[^/]+\/?$/.test(String(live))) { console.error('--live must be an https origin'); return 2 }
    const unsafe = liveSafeProblems(spec)
    if (unsafe.length) { console.error(unsafe.join('\n')); return 2 }
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const out = resolve(argValue(argv, 'out', join(process.cwd(), 'qa-runs', stamp)))
  mkdirSync(out, { recursive: true })
  const sizes = String(argValue(argv, 'sizes', DEFAULT_SIZES.join(','))).split(',').map(parseSize)
  const only = argValue(argv, 'only')
  const repeat = Number(argValue(argv, 'repeat', 1))
  if (!Number.isInteger(repeat) || repeat < 1) { console.error('--repeat must be a whole number, 1 or more'); return 2 }
  const journeys = spec.journeys.filter((j) => !only || only === true || only.split(',').includes(j.id))
  if (journeys.length === 0) { console.error(`no journey matches --only ${only}`); return 2 }
  const blocked = []
  const ctx = {
    out, dist: dist ? resolve(dist) : null, live: !!live, local: !!local, blocked,
    base: live || local ? String(live || local).replace(/\/$/, '') : FIXTURE_ORIGIN,
    prepare: spec.settings ? async (page) => {
      // Appearance before the first paint, like a returning user's browser.
      await page.evaluateOnNewDocument((s) => { try { localStorage.setItem('referralfinderx.settings', JSON.stringify(s)) } catch {} }, spec.settings)
    } : null,
  }
  const startedAt = new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }) + ' ET'
  const browser = await launch()
  const runs = []
  try {
    if (spec.prelude) {
      // Signs in once; the session stays in this browser's storage for every journey after it.
      const pre = await runJourney(browser, { id: 'J00', name: 'Sign in (prelude)', start: spec.prelude.start, steps: spec.prelude.steps }, sizes[0], { ...ctx, containment: false })
      runs.push(pre)
      console.log(`${pre.ok ? 'pass' : 'FAIL'} prelude${pre.ok ? '' : `: step ${pre.failedStep.n} ${pre.failedStep.why}`}`)
      if (!pre.ok) throw Object.assign(new Error('prelude failed'), { prelude: true })
    }
    for (let r = 0; r < repeat; r++) {
      for (const j of journeys) for (const size of sizes) {
        const res = await runJourney(browser, j, size, { ...ctx, out: repeat > 1 ? join(out, `round-${r + 1}`) : out })
        runs.push(res)
        console.log(`${res.ok ? 'pass' : 'FAIL'} ${j.id} ${size.tag}${res.ok ? '' : `: step ${res.failedStep.n} ${res.failedStep.why}`}`)
      }
    }
  } catch (e) {
    if (!e?.prelude) throw e
  } finally {
    await browser.close().catch(() => {})
  }
  const head = argValue(argv, 'head', null)
  const report = renderReport({ label: live ? `live ${ctx.base}, signed out` : local ? `local stack ${ctx.base}, made-up data` : 'release head, fixture shell', head: head === true ? null : head, runs, blocked, startedAt })
  writeFileSync(join(out, 'REPORT.md'), report)
  const ok = runs.length > 0 && runs.every((r) => r.ok) && blocked.length === 0
  writeFileSync(join(out, 'report.json'), JSON.stringify({ verdict: ok ? 'PASS' : 'FAIL', startedAt, runs, blocked }, null, 2))
  process.stdout.write('\n' + report)
  return ok ? 0 : 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2) })
}
