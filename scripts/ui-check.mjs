/**
 * The first behavioral checks for the client -- three things only a real
 * browser can show, because each has regressed in production and none of the
 * static checks (tsc, contrast, preservation, CSP, lint) could see it:
 *
 *   1. A checked checkbox paints its fill in every theme. Once broken by an
 *      unlayered CSS rule that outranked Tailwind's utilities; invisible in
 *      four of the six themes of the time, and found by a user.
 *   2. A listbox opened inside a drawer draws over the drawer. Once broken by
 *      the custom Select portaling at z-40 behind a z-50 drawer, so every
 *      dropdown in every drawer looked empty.
 *   3. A portaled index card opened inside a drawer draws over it too -- the
 *      same bug's sibling.
 *
 * Later checks (numbered in the body): the shared primitives' layout rules,
 * a standing notice that holds still, and (8) containment -- nothing
 * pokes past its box on the directory group, search, settings
 * and sign-in, at 1920/1280/1024/390 in both themes plus
 * 360x780 and 390x844 at 125 % text (scripts/screens/containment.mjs).
 *
 * Runs against the dev server's component gallery at /ui-check, which exists
 * only in dev builds, needs no session, and has the drawer-with-listbox-and-
 * card case built in. Drives a Chromium-based browser already on this
 * machine (Chrome, Chromium, Edge or Brave) over the DevTools protocol with
 * nothing but Node's own WebSocket and fetch -- no dependency, so nothing to audit and nothing to
 * download.
 *
 *   npm run test:ui                                  # starts vite on a spare port, runs, stops it
 *   RFX_URL=http://localhost:5173 npm run test:ui     # against a running dev server
 *
 * Not in CI: the workflow runs no browser. To run it on a machine without
 * one of the browsers below, point UI_CHECK_BROWSER at a Chrome binary.
 * UI_CHECK_NO_SANDBOX=1 adds --no-sandbox to the launch flags, for
 * containers that do not allow Chrome's own sandbox; leave it unset
 * elsewhere.
 *
 * When starting its own server (RFX_URL unset), refuses to run if something
 * already answers on the port -- a stale dev server from a previous run --
 * and spawns vite directly (no shell) so `finally` can kill the whole
 * process tree on Windows instead of orphaning it.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED, containmentExpression } from './screens/containment.mjs'

/** Every same-origin asset path an HTML page names (src/href starting with `/`), without the leading slash. */
function extractAssetPaths(html) {
  const out = new Set()
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    let url = m[1]
    if (!url.startsWith('/')) continue
    url = url.split('#')[0].split('?')[0]
    if (url === '/') continue
    out.add(url.replace(/^\//, ''))
  }
  return [...out].sort()
}


const require = createRequire(import.meta.url)

// RFX_PORT_OFFSET (a whole number, unset = 0): a second runner of this repo on one machine moves its port by it.
const PORT = 5197 + (Number.parseInt(process.env.RFX_PORT_OFFSET || '0', 10) || 0)
const THEMES = ['dark', 'light']

function browserPath() {
  if (process.env.UI_CHECK_BROWSER) return process.env.UI_CHECK_BROWSER
  const candidates = [
    // macOS.
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    // Linux.
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    // Windows.
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    `${process.env.LOCALAPPDATA}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
  ]
  const found = candidates.find((p) => p && existsSync(p))
  if (!found) throw new Error('No Chromium-based browser found; set UI_CHECK_BROWSER to one')
  return found
}

async function waitFor(url, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json().catch(() => ({})) } catch { /* not up */ }
    await sleep(500)
  }
  throw new Error(`nothing answered at ${url}`)
}

/**
 * Start the headless browser on a DevTools port the OS picks, and return its
 * base URL. A fixed port (formerly 9333) made two overlapping runs
 * hang: the second browser could not bind it, and the second run then drove
 * -- or waited forever on -- the first run's browser. With port 0 the browser
 * writes the port it got to `DevToolsActivePort` in its own profile dir (one
 * fresh temp profile per run), so each run finds its own browser.
 */
async function launchBrowser() {
  const portFile = join(profile, 'DevToolsActivePort')
  browser = spawn(browserPath(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,900',
    ...(process.env.UI_CHECK_NO_SANDBOX ? ['--no-sandbox'] : []),
    'about:blank',
  ], { stdio: 'ignore' })
  let port = 0
  for (let i = 0; i < 80 && !port; i++) {
    try { port = Number(readFileSync(portFile, 'utf8').split('\n')[0]) || 0 } catch { /* not written yet */ }
    if (!port) await sleep(250)
  }
  if (!port) throw new Error(`the browser never wrote ${portFile}`)
  const devtools = `http://127.0.0.1:${port}`
  await waitFor(`${devtools}/json/version`)
  return devtools
}

/**
 * The longest one DevTools call may take. Without a limit, a call the browser never answers (a page that crashed
 * or hung, or a reply lost on a loaded machine) would freeze the whole run with no output. A call past the limit
 * fails the run, naming the call.
 */
const CDP_CALL_MS = Number(process.env.UI_CHECK_CDP_TIMEOUT_MS) || 90_000

/** The smallest DevTools client that can do this job: send a method, get its result. */
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map() }
  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WebSocket failed')) })
    const c = new CDP(ws)
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data)
      if (m.id && c.pending.has(m.id)) { c.pending.get(m.id)(m); c.pending.delete(m.id) }
      // a crashed page never answers what is waiting on it: fail those calls now
      else if (m.method === 'Inspector.targetCrashed') c.failAll('the page crashed (Inspector.targetCrashed)')
    }
    ws.onclose = () => c.failAll('the DevTools connection closed')
    return c
  }
  failAll(why) {
    this.dead = why  // every later call fails at once too: a poll loop must not wait out the limit 80 times
    for (const answer of this.pending.values()) answer({ error: { message: why } })
    this.pending.clear()
  }
  send(method, params = {}) {
    if (this.dead) return Promise.reject(new Error(`DevTools call ${method} not sent: ${this.dead}`))
    const id = ++this.id
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((res, rej) => {
      const limit = setTimeout(() => {
        this.pending.delete(id)
        const why = `DevTools call ${method} had no answer in ${CDP_CALL_MS / 1000} s`
        this.failAll(why)  // a browser that went silent this long is stuck: stop the run here, not after every poll
        rej(new Error(why))
      }, CDP_CALL_MS)
      this.pending.set(id, (m) => { clearTimeout(limit); if (m.error) rej(new Error(m.error.message)); else res(m.result) })
    })
  }
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'evaluate failed')
    return r.result.value
  }
  close() { this.ws.close() }
}

let server, browser
const profile = mkdtempSync(join(tmpdir(), 'rfx-ui-check-'))
let base = process.env.RFX_URL
// RFX_PREVIEW_DIR points at a built dist/ folder, and the run below serves
// it with `vite preview` instead of the dev server -- so the browser
// exercises the exact bytes a deployment serves. Unset, `npm run test:ui`
// uses the dev server.
const previewDir = process.env.RFX_PREVIEW_DIR ? resolve(process.env.RFX_PREVIEW_DIR) : null
if (previewDir && !existsSync(join(previewDir, 'index.html'))) {
  console.error(`RFX_PREVIEW_DIR has no index.html: ${previewDir}`)
  process.exit(1)
}
if (!base) {
  base = `http://localhost:${PORT}`
  const ac = new AbortController()
  const stale = setTimeout(() => ac.abort(), 2000)
  const alreadyUp = await fetch(`${base}/`, { signal: ac.signal }).then(() => true, () => false)
  clearTimeout(stale)
  if (alreadyUp) {
    console.error(
      `Something is already answering at ${base}/ -- a stale dev server from a previous run is probably ` +
      `still holding port ${PORT}. Find it with \`lsof -i :${PORT}\` (macOS, Linux) or ` +
      `\`Get-NetTCPConnection -LocalPort ${PORT}\` (Windows PowerShell), then stop that process.`
    )
    process.exit(1)
  }
  // vite's package.json "exports" map doesn't expose ./bin/vite.js directly,
  // so resolve the package root (which it does export) and join from there.
  const viteEntry = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js')
  const viteArgs = previewDir
    ? [viteEntry, 'preview', '--port', String(PORT), '--strictPort', '--outDir', previewDir, '--clearScreen', 'false']
    : [viteEntry, '--port', String(PORT), '--strictPort', '--clearScreen', 'false']
  server = spawn(process.execPath, viteArgs, { stdio: 'ignore' })
}

const failures = []
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures.push(name)
}

// Preview smoke (RFX_PREVIEW_DIR set): the production build, in a real
// browser. What the artifact build cannot carry is the /ui-check gallery
// itself: its import sits behind `import.meta.env.DEV` (App.tsx), so none of
// the gallery or fixture code reaches dist/ -- pointing the gallery checks at
// a preview could only fail, and shipping the gallery to clinics to make it
// pass would expose a test surface in production. What CAN be gated on the
// artifact: it serves, its bytes are the artifact's bytes, every referenced
// asset resolves, and the page boots in Chromium with no uncaught error.
async function runPreviewSmoke(base, dir) {
  // The spawned preview needs a moment before it answers (same waitFor the
  // gallery path uses, against / instead of /ui-check).
  await waitFor(`${base}/`)
  const expected = readFileSync(join(dir, 'index.html'), 'utf8')
  let served = null
  try {
    const res = await fetch(`${base}/`)
    if (res.ok) served = await res.text()
    check('preview answers 200 at /', res.ok, `HTTP ${res.status}`)
  } catch (err) {
    check('preview answers 200 at /', false, err.message)
  }
  check('preview serves the artifact index.html bytes', served === expected)
  const refs = extractAssetPaths(expected)
  const missing = []
  for (const p of refs) {
    try {
      const r = await fetch(`${base}/${p}`)
      if (!r.ok) missing.push(`${p} (${r.status})`)
      else await r.arrayBuffer()
    } catch (err) {
      missing.push(`${p} (${err.message})`)
    }
  }
  check(`all ${refs.length} referenced assets answer 200`, missing.length === 0, missing.slice(0, 3).join(', '))
  if (served === null || missing.length > 0) return

  const devtools = await launchBrowser()
  const target = await (await fetch(`${devtools}/json/new?about:blank`, { method: 'PUT' })).json()
  const cdp = await CDP.connect(target.webSocketDebuggerUrl)
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Inspector.enable')  // so a crashed page is reported (Inspector.targetCrashed)
  // Every navigation replaces window, so a plain evaluate hook would be
  // wiped by the load it means to watch. Run it in each new document before
  // any page script instead: errors from the initial parse are caught.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errs = []; window.onerror = (m) => { window.__errs.push(String(m)) }; window.addEventListener('unhandledrejection', (e) => { window.__errs.push(String(e.reason)) })`,
  })
  await cdp.send('Page.navigate', { url: `${base}/` })
  let state = null
  for (let i = 0; i < 60; i++) {
    state = await cdp.evaluate(`({ ready: document.readyState, kids: document.querySelector('#root')?.children.length ?? -1, errs: window.__errs ?? null })`)
    if (state.ready === 'complete' && state.kids >= 0 && state.errs !== null) break
    await sleep(500)
  }
  check('app boots in the browser (#root mounts)', !!state && state.kids > 0, state ? `${state.kids} children, ready=${state.ready}` : 'no state')
  const errs = (state && state.errs) || ['error hook never installed']
  check('no uncaught page errors', errs.length === 0, errs.length ? errs.slice(0, 2).join(' | ') : 'none')
  cdp.close()
}

const CONTAIN_ROUTES = [
  '/ui-shell?role=owner#/directory/group/10',
  '/ui-shell?role=owner&view=group#/',
  '/ui-shell?role=owner&view=office#/',
  '/ui-shell?role=lite#/',
  '/ui-shell?role=owner#/settings?tab=account',
  '/ui-shell?role=owner#/settings?tab=filters',
  '/ui-signin?screen=login',
]
const CONTAIN_PASSES = [
  ...['1920x1080', '1280x960', '1024x768', '390x844'].flatMap((size) => THEMES.map((theme) => ({ size, theme }))),
  { size: '360x780', theme: 'dark' },
  { size: '390x844@125', theme: 'dark' },
]
// a capped list of real fails is itself a fail: the rest were not listed
const CONTAIN_FAIL = new Set([...CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED])

/** A route's URL with a fresh query value, so a hash route is a real page load. */
let containLoads = 0
function freshUrl(base, route) {
  const u = new URL(route, base)
  u.searchParams.set('r', `c${Date.now().toString(36)}${containLoads++}`)
  return u.toString()
}

async function runContainment(cdp, base, navigateTo) {
  const started = Date.now()
  let screens = 0
  let failing = 0
  let allowed = 0
  for (const { size, theme } of CONTAIN_PASSES) {
    const [, w, h, zoom] = /^(\d+)x(\d+)(?:@(\d+))?$/.exec(size).map(Number)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' }],
    })
    // The appearance and text size live in referralfinderx.settings, read by
    // the boot script before first paint: written once per pass, on this origin.
    await cdp.evaluate(`(() => {
      const key = 'referralfinderx.settings'
      let prev = {}
      try { prev = JSON.parse(localStorage.getItem(key) || '{}') } catch { /* fresh */ }
      localStorage.setItem(key, JSON.stringify({ ...prev, appearance: ${JSON.stringify(theme)}, zoom: ${zoom || 100} }))
    })()`)
    for (const route of CONTAIN_ROUTES) {
      const where = `${route} ${size} ${theme}`
      await navigateTo(freshUrl(base, route))
      let up = false
      for (let i = 0; i < 80 && !up; i++) {
        try { up = await cdp.evaluate(`!window.__uiCheckOld && document.readyState === 'complete' && !!document.body`) } catch { /* between documents */ }
        if (!up) await sleep(150)
      }
      if (!up) { check(`containment ${where}: page loads`, false); failing++; continue }
      await cdp.evaluate(`document.fonts ? document.fonts.ready.then(() => true) : true`).catch(() => {})
      // fixture data lands after a short delay: wait until the text stops changing
      let last = -1
      for (let i = 0; i < 20; i++) {
        await sleep(300)
        const n = await cdp.evaluate('document.body ? document.body.innerText.length : -1').catch(() => -1)
        if (n > 0 && n === last) break
        last = n
      }
      const painted = await cdp.evaluate(`(() => {
        for (const el of document.querySelectorAll('[data-fixture]')) el.style.display = 'none'
        return { theme: document.documentElement.dataset.theme || null, font: parseFloat(getComputedStyle(document.documentElement).fontSize) }
      })()`)
      const wantFont = 16 * (zoom || 100) / 100
      if (painted.theme !== theme || Math.abs(painted.font - wantFont) > 0.5) {
        check(`containment ${where}: paints ${theme} at ${wantFont} px`, false, `painted ${painted.theme} at ${painted.font} px`)
        failing++
        continue
      }
      const found = await cdp.evaluate(containmentExpression({ limit: 40 }))
      screens++
      const fails = found.filter((v) => CONTAIN_FAIL.has(v.kind))
      const cuts = found.filter((v) => v.kind === 'cut-text-allowed').length
      allowed += cuts
      for (const v of fails) {
        check(`containment ${where}: ${v.kind} ${v.px} px ${v.el} "${v.text.slice(0, 40)}"`, false, v.detail.slice(0, 220))
        failing++
      }
      if (!fails.length) check(`containment ${where}`, true, cuts ? `${cuts} allowed "..." with the full text on hover` : '')
    }
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [] })
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  console.log(`  containment: ${screens} screens, ${failing} failing line(s), ${allowed} allowed "..." (${Math.round((Date.now() - started) / 1000)} s)`)
}

try {
  if (previewDir) {
    await runPreviewSmoke(base, previewDir)
  } else {
  await waitFor(`${base}/ui-check`)
  const devtools = await launchBrowser()
  const target = await (await fetch(`${devtools}/json/new?${base}/ui-check`, { method: 'PUT' })).json()
  const cdp = await CDP.connect(target.webSocketDebuggerUrl)
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Inspector.enable')  // so a crashed page is reported (Inspector.targetCrashed)

  // Wait for the gallery itself, not any h1, and for the first tab's controls
  // the checks below read at once: the heading can paint before them (on a
  // cold CI runner, several checks would otherwise fail together).
  let ready = false
  for (let i = 0; i < 60 && !ready; i++) {
    ready = await cdp.evaluate(`(() => {
      const heading = [...document.querySelectorAll('h1')].find((h) => h.textContent.includes('Component gallery'))
      const box = [...document.querySelectorAll('input[type="checkbox"]')].find((b) => b.checked && !b.indeterminate && !b.disabled)
      const drawer = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Open drawer')
      return !!(heading && box && drawer)
    })()`)
    if (!ready) await sleep(500)
  }
  if (!ready) throw new Error('the component gallery did not render at /ui-check (heading, a checked checkbox and the Open drawer button)')
  // Controls cross-fade their colours over 120ms; a computed style read
  // mid-transition is the old colour, so switch transitions off for the run.
  await cdp.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }'; document.head.appendChild(s) })()`)

  // 1. Checked checkbox paints, in every theme.
  for (const theme of THEMES) {
    // The same box, checked and then unchecked: the gallery's other boxes are
    // indeterminate or disabled and paint like a checked one on purpose.
    const painted = await cdp.evaluate(`(async () => {
      document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)})
      const box = [...document.querySelectorAll('input[type="checkbox"]')].find((b) => b.checked && !b.indeterminate && !b.disabled)
      if (!box) return { ok: false, why: 'gallery has no checked checkbox' }
      const paint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      // Design system: a checkbox ticks green and is never filled (controls.css). Checked = the
      // accent border plus the tick (.ico-tick beside the input) shown; unchecked = neither.
      const tick = box.parentElement && box.parentElement.querySelector('.ico-tick')
      const look = () => getComputedStyle(box).borderTopColor + ' / tick ' + (tick ? getComputedStyle(tick).opacity : 'none')
      await paint(); const on = look(); const onTick = tick && getComputedStyle(tick).opacity === '1'
      box.click(); await paint(); const off = look(); const offTick = tick && getComputedStyle(tick).opacity === '0'
      box.click(); await paint()
      return { ok: !!tick && onTick && offTick && on !== off && box.checked, why: on + ' checked, ' + off + ' unchecked' }
    })()`)
    check(`checkbox tick and border show in ${theme}`, painted.ok, painted.why)
  }
  await cdp.evaluate(`document.documentElement.setAttribute('data-theme', 'dark')`)

  // 2. Listbox inside the drawer draws over it.
  const clickButton = (text) => cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})
    if (!b) return false; b.click(); return true
  })()`)
  check('gallery has an Open drawer button', await clickButton('Open drawer'))
  await sleep(400)
  const opened = await cdp.evaluate(`(() => {
    const t = document.querySelector('[role="dialog"] [role="combobox"]'); if (!t) return false; t.click(); return true
  })()`)
  check('drawer holds a listbox trigger', opened)
  await sleep(300)
  const topmost = await cdp.evaluate(`(() => {
    const opt = document.querySelector('[role="listbox"] [role="option"]')
    if (!opt) return { ok: false, why: 'no option rendered' }
    const r = opt.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return { ok: !!hit && opt.contains(hit), why: hit ? hit.tagName + ' ' + String(hit.className).slice(0, 40) : 'nothing' }
  })()`)
  check('listbox opened inside a drawer is on top', topmost.ok, topmost.why)
  // Close the list only (the drawer listens for Escape too, so click the trigger again).
  await cdp.evaluate(`document.querySelector('[role="dialog"] [role="combobox"]')?.click()`)
  await sleep(200)

  // 3. Portalled index card inside the drawer draws over it.
  const more = await cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'More')
    if (!b) return false; b.click(); return true
  })()`)
  check('drawer holds the portalled card trigger', more)
  await sleep(300)
  const cardTop = await cdp.evaluate(`(() => {
    const input = document.querySelector('input[aria-label="Portal check"]')
    if (!input) return { ok: false, why: 'card did not render' }
    const r = input.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return { ok: hit === input, why: hit ? hit.tagName : 'nothing' }
  })()`)
  check('portalled card opened inside a drawer is on top', cardTop.ok, cardTop.why)

  // Close the drawer before the checks below, which drive the gallery itself.
  await cdp.evaluate(`document.querySelector('[role="dialog"] button[aria-label="Close"]')?.click()`)
  await sleep(300)

  // 4-6. The shared primitives' layout rules: these check what the
  // primitives themselves promise. The side rail is checked by
  // scripts/screens/layout-check.mjs.
  const clickTab = (name) => cdp.evaluate(`(() => {
    const t = [...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})
    if (!t) return false; t.click(); return true
  })()`)

  // 4. A table in a box under 760 wide is cards, and nothing on a phone scrolls sideways.
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  check('gallery has a Data tab', await clickTab('Data'))
  await sleep(400)
  const cards = await cdp.evaluate(`(() => {
    const row = document.querySelector('[data-gallery="narrow-table"] tbody tr')
    if (!row) return { ok: false, why: 'no narrow table' }
    const cell = row.querySelector('td:nth-child(2)')
    const label = cell ? getComputedStyle(cell, '::before').content : ''
    const de = document.documentElement
    return {
      ok: getComputedStyle(row).display === 'grid' && label.includes('Specialty') && de.scrollWidth <= innerWidth,
      why: getComputedStyle(row).display + ', label ' + label + ', page ' + de.scrollWidth + ' wide at ' + innerWidth,
    }
  })()`)
  check('a narrow table renders as labelled cards, with no sideways scroll', cards.ok, cards.why)
  const noSideways = await cdp.evaluate(`(() => {
    const bad = [...document.querySelectorAll('*')].filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX))
    return { ok: bad.length === 0, why: bad.slice(0, 3).map((el) => el.tagName + '.' + String(el.className).slice(0, 40)).join(' | ') || 'none' }
  })()`)
  check('no element scrolls sideways', noSideways.ok, noSideways.why)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })

  // 5. One notice at a time, however many are sent.
  check('gallery has a Feedback tab', await clickTab('Feedback'))
  await sleep(300)
  check('gallery can send three notices', await clickButton('Three at once'))
  await sleep(300)
  const oneNotice = await cdp.evaluate(`(() => {
    const region = document.querySelector('[role="region"][aria-label="Notifications"]')
    const shown = region ? region.querySelectorAll('[role="status"], [role="alert"]').length : -1
    return { ok: shown === 1 && /2 more/.test(region.textContent), why: shown + ' shown: ' + (region ? region.textContent.slice(0, 60) : 'no region') }
  })()`)
  check('three notices show one at a time', oneNotice.ok, oneNotice.why)

  // 6. Tabs wrap rather than scroll.
  const tabsWrap = await cdp.evaluate(`(() => {
    const bar = document.querySelector('[role="tablist"]')
    if (!bar) return { ok: false, why: 'no tab bar' }
    const cs = getComputedStyle(bar)
    return { ok: cs.flexWrap === 'wrap' && !['auto', 'scroll'].includes(cs.overflowX), why: cs.flexWrap + ', overflow-x ' + cs.overflowX }
  })()`)
  check('tab bars wrap and never scroll', tabsWrap.ok, tabsWrap.why)

  // A navigation replaces the document, so the old page is marked first: a
  // check that waits for a new page can tell a stale page from the next one.
  const navigateTo = async (url) => {
    try { await cdp.evaluate('window.__uiCheckOld = true') } catch { /* no page yet */ }
    await cdp.send('Page.navigate', { url })
  }
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })

  // 9. A standing notice holds still under the pointer.
  // On Settings at a desk, with the pointer on the ticket-answer notice, the
  // page once bounced until the window was closed: each re-read of the
  // notice's place moved it, the move replayed its entrance, and the
  // entrance's end asked again. Real transitions (no reduced motion) and a
  // real pointer, on two reported monitor setups: 1280x1024 at 100 % (here 900 tall, with
  // Chrome's bar) and 1920x1080 at 150 %.
  for (const size of [{ width: 1280, height: 900, deviceScaleFactor: 1 }, { width: 1280, height: 620, deviceScaleFactor: 1.5 }]) {
    const label = `${size.width}x${size.height} at ${size.deviceScaleFactor * 100} %`
    await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, mobile: false })
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    await navigateTo(freshUrl(base, '/ui-shell?role=steward#/settings'))
    let spot = null
    for (let i = 0; i < 40 && !spot; i++) {
      try {
        spot = await cdp.evaluate(`!window.__uiCheckOld && (() => {
          const t = document.querySelector('[data-notice-dock] .toast')
          if (!t || getComputedStyle(t).opacity !== '1') return null
          const r = t.getBoundingClientRect()
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        })()`)
      } catch { /* between documents */ }
      if (!spot) await sleep(250)
    }
    if (!spot) {
      check(`Settings shows a settled standing notice at ${label}`, false, 'no docked notice reached full opacity in 10 s')
      continue
    }
    await sleep(500)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x, y: spot.y })
    const still = await cdp.evaluate(`(async () => {
      const tops = []
      const end = performance.now() + 1500
      while (performance.now() < end) {
        await new Promise((r) => requestAnimationFrame(r))
        const t = document.querySelector('[data-notice-dock] .toast')
        tops.push(t ? Math.round(t.getBoundingClientRect().top) : -1)
      }
      const moves = tops.filter((v, i) => i > 0 && v !== tops[i - 1]).length
      return { ok: tops.length > 20 && moves === 0, why: moves + ' moves in ' + tops.length + ' frames, tops ' + [...new Set(tops)].slice(0, 6).join(' ') }
    })()`)
    check(`standing notice holds still under the pointer on Settings at ${label}`, still.ok, still.why)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 })
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [] })
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })

  // 8. Containment. Nothing pokes past its box; a
  // check that only asks whether the page scrolls sideways misses a word
  // running past its panel. The same page-side function layout-check runs
  // (scripts/screens/containment.mjs), sent over the DevTools protocol: four
  // sizes in both themes, then the narrowest phone and a phone at 125 % text.
  // One check line per failure; "..." with the full text on hover is
  // allowed and counted, never failed.
  await runContainment(cdp, base, navigateTo)

  cdp.close()
  }
} finally {
  if (browser) browser.kill()
  if (server) {
    // On Windows, server.kill() only kills the immediate node process; vite
    // and its esbuild/rollup children survive and keep the port bound. Kill
    // the whole tree instead.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
    else server.kill()
  }
  await sleep(300)
  // Chrome can still be flushing its profile right after kill (seen as ENOTEMPTY on the CI runner after
  // every check had passed). Retry, and never let a temp-dir cleanup fail the checks.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  } catch (e) {
    console.warn(`  note  could not remove temp profile ${profile}: ${e.code || e.message}`)
  }
}

console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed')
process.exit(failures.length ? 1 : 0)
