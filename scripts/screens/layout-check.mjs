#!/usr/bin/env node
/**
 * Layout check (dev-only, not shipped): the scroll rule (only `main`
 * scrolls), the containment rule and the banned words, on every routes.json
 * screen at every size in both themes.
 *
 *   node scripts/screens/layout-check.mjs [--routes id,...|all]
 *        [--base http://localhost:5182] [--sizes five,stress|containment|WxH[@Z],...]
 *        [--themes dark,light] [--out file.json] [--concurrency 3]
 *
 * Sizes (browser.mjs SIZE_SETS; default `five,stress`): 390x844, 768x1024,
 * 1024x768, 1280x960, 1440x900, 1920x1080, then 360x780 and 390x844 at 125 %
 * text (`@125` writes zoom 125 into referralfinderx.settings before load),
 * and 1910x990 for the review queue. Reduced motion on, so nothing is
 * mid-animation. A screen whose theme or text size is not the one asked for
 * is a load-error, never a pass.
 *
 * Per screen it records:
 *   doc-scroll     the document scrolls (scrollHeight > innerHeight or
 *                  scrollWidth > innerWidth) -- only `main` may scroll
 *   scroller       an element other than `main` with computed overflow-y
 *                  auto|scroll whose content is taller than its box
 *   overflow-x     an element with computed overflow-x auto|scroll (note: CSS
 *                  turns overflow-x visible into auto when overflow-y is auto,
 *                  so a vertical scroller must set overflow-x hidden or clip)
 *   too-wide       a visible element wider than the viewport, counting only
 *                  the part an overflow-x hidden|clip ancestor lets show
 *   rail-scroll    at 768 tall or less, the side menu does not fit
 *   text-overlap   two visible text boxes intersect (cheap: each text node's
 *                  box clipped to its clipping ancestors; boxes in different
 *                  layers -- fixed, dialog, toast, tooltip -- are not compared)
 *   hidden-overflow, past-box, cut-text, cut-text-allowed
 *                  the containment check, scripts/screens/containment.mjs (see
 *                  its header): content cut off by any overflow-x hidden|clip
 *                  box, `main` included; an element past its clipping box,
 *                  its panel or its flex/grid row; text cut with no "..." or
 *                  with "..." and no title (full text on hover) within three
 *                  levels; an aria-label alone fails. cut-text-allowed is
 *                  a "..." with the full text on hover: listed in the summary,
 *                  never failed
 *   broken-word    a button, chip or pill whose label breaks inside a word:
 *                  listed in the summary for the reviewer, never failed
 *   banned-word    a banned word in document.body.innerText
 *   review-word    "provider": flagged for a person, never failed
 * Open dialogs, drawers, listboxes and menus are ignored; none are open at rest.
 * Content of a closed <details> (not rendered) is skipped.
 * Native text controls (textarea, input, select) scrolling their own text are
 * not layout scrollers and are skipped. The dev harness panel ([data-fixture])
 * is hidden before measuring.
 *
 * FAIL rules: doc-scroll, scroller, overflow-x, too-wide, rail-scroll,
 * hidden-overflow, past-box and cut-text fail on every route, and so does
 * containment-truncated (more failing lines than the check's cap: the rest
 * were not listed). banned-word and
 * text-overlap fail only on the routes listed in checks/owned-routes.txt;
 * elsewhere they are reported. Exit code 1 on any FAIL.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BASE_URL, CHECKS_DIR, readList } from './paths.mjs'
import {
  DEFAULT_BASE, WIDE_ROUTES, argValue, launch, openRoute, parseSize, preparePage, resolveSizes, selectRoutes,
} from './browser.mjs'
import { CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED, containment } from './containment.mjs'

const FAIL_EVERYWHERE = new Set(['doc-scroll', 'scroller', 'overflow-x', 'too-wide', 'rail-scroll', ...CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED])
const FAIL_OWNED = new Set(['banned-word', 'text-overlap'])

/** Runs in the page. Returns the violations for this screen. */
export function measure({ banned, review, railCheck }) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const out = []
  const de = document.documentElement
  const label = (el) => {
    if (!el || el.nodeType !== 1) return String(el)
    let s = el.tagName.toLowerCase()
    if (el.id) s += `#${el.id}`
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3)
    if (cls.length) s += '.' + cls.join('.')
    for (const a of ['role', 'aria-label', 'data-testid']) if (el.getAttribute(a)) s += `[${a}="${el.getAttribute(a).slice(0, 30)}"]`
    return s
  }
  const FORM_CONTROL = new Set(['TEXTAREA', 'INPUT', 'SELECT'])
  const OVERLAY = '[role="dialog"],dialog[open],[aria-modal="true"],[role="listbox"],[role="menu"],[role="tooltip"],[data-fixture]'
  const inOverlay = (el) => !!el.closest(OVERLAY)
  // content of a closed <details> (all but its own <summary>) is not rendered
  const inClosedDetails = (el) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (n.tagName === 'DETAILS' && !n.open) {
        const summary = [...n.children].find((c) => c.tagName === 'SUMMARY')
        if (!summary || !summary.contains(el)) return true
      }
    }
    return false
  }
  // horizontal clip from ancestors with overflow-x hidden|clip: what lies past
  // it never shows (auto|scroll ancestors do not count: their content can be
  // scrolled into view, and overflow-x auto|scroll is its own violation)
  const hclipCache = new Map()
  const hclipOf = (el) => {
    if (!el || el === document.documentElement) return { l: -Infinity, r: Infinity }
    if (hclipCache.has(el)) return hclipCache.get(el)
    const box = { ...hclipOf(el.parentElement) }
    const ox = getComputedStyle(el).overflowX
    if (ox === 'hidden' || ox === 'clip') {
      const r = el.getBoundingClientRect()
      box.l = Math.max(box.l, r.left)
      box.r = Math.min(box.r, r.right)
    }
    hclipCache.set(el, box)
    return box
  }
  // opacity is not inherited, so text under an opacity-0 parent has a computed opacity of 1 and
  // still never shows: any ancestor (or the element itself) at opacity 0 hides it
  const fadeCache = new Map()
  const faded = (el) => {
    if (!el || el.nodeType !== 1) return false
    if (fadeCache.has(el)) return fadeCache.get(el)
    const hidden = +getComputedStyle(el).opacity === 0 || faded(el.parentElement)
    fadeCache.set(el, hidden)
    return hidden
  }
  const visible = (el) => {
    if (inClosedDetails(el)) return false
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || faded(el)) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }

  // 1. the document itself must not scroll
  if (de.scrollHeight > vh || de.scrollWidth > vw) {
    out.push({ kind: 'doc-scroll', detail: `scrollHeight ${de.scrollHeight} vs ${vh}, scrollWidth ${de.scrollWidth} vs ${vw}` })
  }

  const all = [...document.body.querySelectorAll('*')]
  for (const el of all) {
    // main is the one scroller; a native text control scrolling its own text is not layout
    if (el.tagName === 'MAIN' || FORM_CONTROL.has(el.tagName) || inOverlay(el)) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none') continue
    // 2. a second vertical scroller
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
      out.push({ kind: 'scroller', el: label(el), detail: `overflow-y ${cs.overflowY}, ${el.scrollHeight} > ${el.clientHeight}` })
    }
    // 3. any horizontal scroller at all
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') {
      const overflowing = el.scrollWidth > el.clientWidth + 1
      out.push({ kind: 'overflow-x', el: label(el), detail: `overflow-x ${cs.overflowX}${overflowing ? `, content ${el.scrollWidth} > ${el.clientWidth}` : ' (content fits today)'}` })
    }
    // 4. wider than the viewport (decoration that is aria-hidden or inert to the
    // pointer is skipped; so is the part an overflow-x hidden|clip ancestor cuts
    // off, since none of it shows: only the width left after clipping counts)
    const r = el.getBoundingClientRect()
    if (r.width > vw + 0.5 && visible(el) && !el.closest('.aurora,[aria-hidden="true"]')) {
      const clip = hclipOf(el.parentElement)
      const shown = Math.min(r.right, clip.r) - Math.max(r.left, clip.l)
      if (shown > vw + 0.5) {
        out.push({ kind: 'too-wide', el: label(el), detail: `width ${Math.round(r.width)} > ${vw}${shown < r.width - 0.5 ? ` (${Math.round(shown)} after clipping)` : ''}` })
      }
    }
  }
  // main itself: overflow-x must not be auto/scroll either
  for (const m of document.querySelectorAll('main')) {
    const cs = getComputedStyle(m)
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') {
      out.push({ kind: 'overflow-x', el: label(m), detail: `main has overflow-x ${cs.overflowX}; set overflow-x hidden or clip` })
    }
  }

  // 5. the side menu fits at 768 tall. A rail that scrolls with its page (no sticky or fixed box between it
  // and a scrolling box around it, or the page itself) shows every item as the page scrolls; any other rail
  // stays put and must fit.
  const pinned = (el) => {
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (cs.position === 'sticky' || cs.position === 'fixed') return true
      if (n !== el && ['auto', 'scroll'].includes(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return false
    }
    const page = document.scrollingElement ?? document.documentElement
    return !(page.scrollHeight > window.innerHeight + 1)
  }
  if (railCheck) {
    const rails = [...document.querySelectorAll('aside, nav')].filter((n) => {
      const r = n.getBoundingClientRect()
      return visible(n) && r.height > vh * 0.6 && r.width < vw * 0.4 && !inOverlay(n) && pinned(n)
    })
    for (const rail of rails) {
      const scrollers = [rail, ...rail.querySelectorAll('*')].filter((n) => n.scrollHeight > n.clientHeight + 1 && ['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(n).overflowY))
      const bottom = Math.max(...[...rail.querySelectorAll('a,button')].filter(visible).map((n) => n.getBoundingClientRect().bottom), 0)
      if (scrollers.length || bottom > vh + 0.5) {
        out.push({ kind: 'rail-scroll', el: label(rail), detail: `${scrollers.length ? `scrolls or clips: ${scrollers.map(label).slice(0, 2).join(', ')}; ` : ''}last item bottom ${Math.round(bottom)} vs ${vh}` })
      }
    }
  }

  // 6. overlapping text
  const layerOf = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.matches?.('[role="status"],[role="alert"],[role="tooltip"],[role="dialog"],dialog')) return n
      const pos = getComputedStyle(n).position
      if (pos === 'fixed' || pos === 'sticky') return n
    }
    return document.body
  }
  const clipCache = new Map()
  const clipOf = (el) => {
    if (clipCache.has(el)) return clipCache.get(el)
    let box = { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity }
    const parent = el.parentElement
    if (parent && parent !== document.documentElement) box = { ...clipOf(parent) }
    const cs = getComputedStyle(el)
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const r = el.getBoundingClientRect()
      box = { l: Math.max(box.l, r.left), t: Math.max(box.t, r.top), r: Math.min(box.r, r.right), b: Math.min(box.b, r.bottom) }
    }
    clipCache.set(el, box)
    return box
  }
  const boxes = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim()) continue
    const el = t.parentElement
    if (!el || inOverlay(el) || inClosedDetails(el) || el.closest('script,style,noscript,svg,[aria-hidden="true"]')) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || faded(el)) continue
    range.selectNodeContents(t)
    const clip = clipOf(el)
    for (const r of range.getClientRects()) {
      const box = { l: Math.max(r.left, clip.l, 0), t: Math.max(r.top, clip.t, 0), r: Math.min(r.right, clip.r, vw), b: Math.min(r.bottom, clip.b, vh) }
      if (box.r - box.l < 2 || box.b - box.t < 2) continue
      boxes.push({ ...box, el, node: t, layer: layerOf(el) })
    }
  }
  boxes.sort((a, b) => a.t - b.t)
  const overlaps = []
  for (let i = 0; i < boxes.length && overlaps.length < 20; i++) {
    const a = boxes[i]
    for (let j = i + 1; j < boxes.length && boxes[j].t < a.b; j++) {
      const b = boxes[j]
      if (a.node === b.node || a.layer !== b.layer) continue
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l)
      const h = Math.min(a.b, b.b) - Math.max(a.t, b.t)
      if (w > 3 && h > 3) {
        overlaps.push({ kind: 'text-overlap', el: `${label(a.el)} / ${label(b.el)}`, detail: `"${a.node.textContent.trim().slice(0, 30)}" x "${b.node.textContent.trim().slice(0, 30)}" (${Math.round(w)}x${Math.round(h)})` })
        break
      }
    }
  }
  out.push(...overlaps)

  // 7. words
  const text = document.body.innerText
  const hit = (word) => {
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?:e?s)?(?![\\p{L}\\p{N}])`, 'giu')
    const found = []
    for (const m of text.matchAll(re)) {
      found.push(text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ').trim())
    }
    return found
  }
  for (const w of banned) for (const ctx of hit(w)) out.push({ kind: 'banned-word', el: w, detail: ctx })
  for (const w of review) for (const ctx of hit(w)) out.push({ kind: 'review-word', el: w, detail: ctx })
  return out
}

export async function runLayoutCheck({ routes, base, sizes, themes, concurrency = 3, log = console.log }) {
  const words = JSON.parse(readFileSync(join(CHECKS_DIR, 'banned-words.json'), 'utf8'))
  const owned = new Set(readList('owned-routes.txt'))
  const jobs = []
  for (const route of routes) {
    for (const size of [...sizes, ...(WIDE_ROUTES[route.id] ?? [])]) {
      for (const theme of themes) jobs.push({ route, size, theme })
    }
  }
  const browser = await launch()
  const results = []
  let next = 0
  const started = Date.now()
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++]
      const { w, h, zoom } = parseSize(job.size)
      const page = await preparePage(browser, { w, h, theme: job.theme, zoom, reducedMotion: true })
      let violations
      let loadErrors = []
      try {
        const { errors, theme: painted, fontPx } = await openRoute(page, base, job.route.url)
        loadErrors = errors
        violations = await page.evaluate(measure, { banned: words.banned, review: words.review ?? [], railCheck: h <= 768 })
        // same page load: every box contained (scripts/screens/containment.mjs)
        violations.push(...await page.evaluate(containment, {}))
        // the label must be the truth: a screen that painted the other theme,
        // or another text size, is not a pass
        if (painted !== job.theme) violations.push({ kind: 'load-error', detail: `asked for ${job.theme}, page painted ${painted}` })
        const wantPx = 16 * (zoom ?? 100) / 100
        if (zoom && Math.abs((fontPx ?? 0) - wantPx) > 0.5) violations.push({ kind: 'load-error', detail: `asked for ${zoom} % text (${wantPx} px), page painted ${fontPx} px` })
      } catch (e) {
        violations = [{ kind: 'load-error', detail: String(e.message ?? e).slice(0, 200) }]
      } finally {
        await page.close().catch(() => {})
      }
      const isOwned = owned.has(job.route.id)
      for (const v of violations) {
        v.fail = v.kind === 'load-error' || FAIL_EVERYWHERE.has(v.kind) || (isOwned && FAIL_OWNED.has(v.kind))
      }
      results.push({ id: job.route.id, size: job.size, theme: job.theme, owned: isOwned, pageErrors: loadErrors, violations })
      if (results.length % 20 === 0) log(`  layout-check ${results.length}/${jobs.length} (${Math.round((Date.now() - started) / 1000)} s)`)
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker))
  } finally {
    await browser.close()
  }
  results.sort((a, b) => a.id.localeCompare(b.id) || a.size.localeCompare(b.size) || a.theme.localeCompare(b.theme))

  const count = (pred) => results.reduce((n, r) => n + r.violations.filter(pred).length, 0)
  const kinds = {}
  for (const r of results) for (const v of r.violations) {
    kinds[v.kind] ??= { total: 0, failing: 0, screens: 0 }
    kinds[v.kind].total++
    if (v.fail) kinds[v.kind].failing++
  }
  for (const k of Object.keys(kinds)) kinds[k].screens = results.filter((r) => r.violations.some((v) => v.kind === k)).length
  const failingScreens = results.filter((r) => r.violations.some((v) => v.fail))
  // allowed "...": every place a name or reason is cut with the
  // full text on hover, once per route and element, with where it was seen
  const allowed = new Map()
  for (const r of results) for (const v of r.violations) {
    if (v.kind !== 'cut-text-allowed') continue
    const key = `${r.id} ${v.el} ${v.text}`
    const e = allowed.get(key) ?? { route: r.id, el: v.el, text: v.text, detail: v.detail, maxPx: 0, where: [] }
    e.maxPx = Math.max(e.maxPx, v.px ?? 0)
    e.where.push(`${r.size} ${r.theme}`)
    allowed.set(key, e)
  }
  // buttons whose label breaks inside a word: listed for the reviewer, never failed
  const brokenWords = new Map()
  for (const r of results) for (const v of r.violations) {
    if (v.kind !== 'broken-word') continue
    const key = `${r.id} ${v.el} ${v.text}`
    const e = brokenWords.get(key) ?? { route: r.id, el: v.el, text: v.text, detail: v.detail, where: [] }
    e.where.push(`${r.size} ${r.theme}`)
    brokenWords.set(key, e)
  }
  const summary = {
    routes: routes.length,
    sizes: [...sizes, ...Object.values(WIDE_ROUTES).flat().map((s) => `${s} (review-queue only)`)],
    themes,
    screens: results.length,
    failingScreens: failingScreens.length,
    failingViolations: count((v) => v.fail),
    byKind: kinds,
    allowedCuts: [...allowed.values()],
    brokenWords: [...brokenWords.values()],
    ownedRoutes: [...owned],
    seconds: Math.round((Date.now() - started) / 1000),
  }
  return { status: failingScreens.length ? 'FAIL' : 'PASS', summary, results }
}

/** One line per violation kind and the worst routes, for the check's report. */
export function layoutItems(report, limit = 60) {
  const items = []
  const byRouteKind = new Map()
  for (const r of report.results) {
    for (const v of r.violations) {
      const key = `${v.fail ? 'FAIL' : 'report'} ${v.kind} ${r.id}`
      const e = byRouteKind.get(key) ?? { n: 0, where: new Set(), sample: v }
      e.n++
      e.where.add(`${r.size} ${r.theme}`)
      byRouteKind.set(key, e)
    }
  }
  const sorted = [...byRouteKind].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  for (const [key, e] of sorted.slice(0, limit)) {
    const s = e.sample
    const extra = s.px !== undefined ? ` ${s.px} px${s.text ? ` "${s.text.slice(0, 40)}"` : ''}` : ''
    items.push(`${key}: ${e.n} on ${e.where.size} screen(s) [${[...e.where].slice(0, 4).join(', ')}${e.where.size > 4 ? ', ...' : ''}], e.g. ${s.el ? `${s.el} -- ` : ''}${s.detail}${extra}`)
  }
  if (sorted.length > limit) items.push(`... ${sorted.length - limit} more route/kind groups in layout.json`)
  const cuts = report.summary.allowedCuts ?? []
  if (cuts.length) {
    items.push(`allowed "..." (one line, full text on hover): ${cuts.length}`)
    for (const c of cuts.slice(0, limit)) items.push(`  allowed ${c.route}: ${c.el} "${c.text.slice(0, 40)}" (up to ${c.maxPx} px, ${c.where.length} screen(s))`)
  }
  const broken = report.summary.brokenWords ?? []
  if (broken.length) {
    items.push(`buttons whose label breaks inside a word (listed, not failed): ${broken.length}`)
    for (const b of broken.slice(0, limit)) items.push(`  broken-word ${b.route}: ${b.el} "${b.text.slice(0, 40)}" -- ${b.detail} (${b.where.slice(0, 4).join(', ')}${b.where.length > 4 ? ', ...' : ''})`)
  }
  return items
}

async function main() {
  const base = argValue('base', BASE_URL ?? DEFAULT_BASE)
  const routes = selectRoutes(argValue('routes', 'all'))
  const sizes = resolveSizes(argValue('sizes', 'five,stress'))
  const themes = argValue('themes', 'dark,light').split(',')
  const out = argValue('out', join(CHECKS_DIR, 'layout-latest.json'))
  const concurrency = +argValue('concurrency', 3)
  console.log(`layout-check: ${routes.length} routes x ${sizes.length} sizes (+wide) x ${themes.length} themes on ${base}`)
  const report = await runLayoutCheck({ routes, base, sizes, themes, concurrency })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(report, null, 1))
  const s = report.summary
  console.log(`\n${report.status}: ${s.screens} screens, ${s.failingScreens} failing, ${s.failingViolations} failing violations (${s.seconds} s)`)
  for (const [k, v] of Object.entries(s.byKind)) console.log(`  ${k.padEnd(13)} ${String(v.total).padStart(5)} total, ${String(v.failing).padStart(5)} failing, on ${v.screens} screens`)
  for (const l of layoutItems(report, 40)) console.log(`  ${l}`)
  console.log(`\nwritten: ${out}`)
  process.exit(report.status === 'PASS' ? 0 : 1)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) await main()
