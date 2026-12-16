/**
 * A tab opened before a release keeps running the old app
 * until it is reloaded. The running page knows its own entry script -- Vite
 * emits one `<script type="module" src="/assets/index-HASH.js">` and the hash
 * changes with every release -- so it can ask the live `/` which entry it
 * names now and offer a reload when the two differ.
 *
 * No server change, no version endpoint, no storage key, no new origin: `/` is
 * same-origin and the fetch skips the browser cache. Each check also asks for
 * `/?release-check=<time>`, a URL no cache has seen, so an edge copy of `/`
 * (production HTML is `s-maxage=300`) cannot answer it; Cloudflare static
 * assets serve `index.html` for `/` whatever the query. Anything short of a clear
 * 200 HTML answer naming a different entry is `'unknown'`, which never shows a
 * notice. This is a page load, not an API call: it does not go through
 * `lib/api.ts`.
 */

export type ReleaseCheck = 'new' | 'same' | 'unknown'

/** Where the build's Vite entry lives. */
export const ENTRY_PREFIX = '/assets/'

/** How long one check may take before it counts as `'unknown'`. */
export const CHECK_TIMEOUT_MS = 10_000
/** How often a visible tab checks on its own. */
export const CHECK_EVERY_MS = 10 * 60_000
/** Never more than one check in this window, whatever fired it. */
export const MIN_GAP_MS = 60_000

const SCRIPT_TAG = /<script\b([^>]*)>/gi
const ATTR = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

function attrsOf(raw: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of raw.matchAll(ATTR)) {
    const name = m[1].toLowerCase()
    if (!out.has(name)) out.set(name, m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

function isEntry(type: string | null | undefined, src: string | null | undefined): src is string {
  return (type ?? '').trim().toLowerCase() === 'module' && typeof src === 'string' && src.startsWith(ENTRY_PREFIX)
}

/** The `src` of the first module script under `/assets/` in an HTML text, or null. */
export function entryOf(html: string): string | null {
  for (const m of html.matchAll(SCRIPT_TAG)) {
    const attrs = attrsOf(m[1])
    const src = attrs.get('src')
    if (isEntry(attrs.get('type'), src)) return src
  }
  return null
}

/** The same, read from the running page's own DOM. */
export function ownEntry(doc: Document = document): string | null {
  for (const s of Array.from(doc.querySelectorAll('script[src]'))) {
    const src = s.getAttribute('src')
    if (isEntry(s.getAttribute('type'), src)) return src
  }
  return null
}

export interface CheckOptions {
  /** The running page's own entry (from `ownEntry`). */
  own: string | null
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
  /** The clock for the cache-busting query (tests pin it). */
  now?: () => number
}

/** The URL one check asks: `/` with a query no edge cache holds a copy for. */
export function checkUrl(t: number): string {
  return `/?release-check=${Math.floor(t)}`
}

/** Ask the live `/` which entry it names; `'new'` only on a clear, different answer. */
export async function checkRelease({
  own,
  fetchImpl = globalThis.fetch,
  signal,
  timeoutMs = CHECK_TIMEOUT_MS,
  now = () => Date.now(),
}: CheckOptions): Promise<ReleaseCheck> {
  if (!own || typeof fetchImpl !== 'function') return 'unknown'
  const ctl = new AbortController()
  const stopOnOuter = () => ctl.abort()
  if (signal?.aborted) return 'unknown'
  signal?.addEventListener('abort', stopOnOuter, { once: true })
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(checkUrl(now()), {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'follow',
      signal: ctl.signal,
    })
    if (res.status !== 200) return 'unknown'
    const type = res.headers.get('content-type') ?? ''
    if (!type.toLowerCase().includes('text/html')) return 'unknown'
    const entry = entryOf(await res.text())
    if (!entry) return 'unknown'
    return entry === own ? 'same' : 'new'
  } catch {
    return 'unknown'
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stopOnOuter)
  }
}

export interface WatchOptions {
  own: string | null
  onNew: () => void
  fetchImpl?: typeof fetch
  win?: Window
  doc?: Document
  now?: () => number
  everyMs?: number
  minGapMs?: number
  /**
   * Check once right away. Used after a reload: if the reload was answered
   * with an old edge copy of the page, the notice comes straight back.
   */
  checkNow?: boolean
}

/**
 * Whether this page load was a reload (Reload in the notice, or the browser's
 * own). Read from the navigation timing entry: nothing is stored.
 */
export function pageWasReloaded(win: Window = window): boolean {
  try {
    const nav = win.performance?.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined
    return nav?.type === 'reload'
  } catch {
    return false
  }
}

/**
 * Check on return to the tab (visible again, focus, back online) and every ten
 * minutes while visible; at most once a minute; never two at once. Stops for
 * good after the first `'new'`. With `checkNow`, also once at the start.
 * Returns a stop function. Does nothing without an own entry (dev server,
 * fixtures, tests).
 */
export function watchRelease({
  own,
  onNew,
  fetchImpl,
  win = window,
  doc = document,
  now = () => Date.now(),
  everyMs = CHECK_EVERY_MS,
  minGapMs = MIN_GAP_MS,
  checkNow = false,
}: WatchOptions): () => void {
  if (!own) return () => {}
  let stopped = false
  let busy = false
  let last = -Infinity
  const outer = new AbortController()

  const visible = () => doc.visibilityState !== 'hidden'

  const run = () => {
    if (stopped || busy || !visible()) return
    const t = now()
    if (t - last < minGapMs) return
    last = t
    busy = true
    void checkRelease({ own, fetchImpl, signal: outer.signal, now }).then((result) => {
      busy = false
      if (stopped || result !== 'new') return
      stop()
      onNew()
    })
  }

  const onVisibility = () => {
    if (visible()) run()
  }
  doc.addEventListener('visibilitychange', onVisibility)
  win.addEventListener('focus', run)
  win.addEventListener('online', run)
  const tick = win.setInterval(run, everyMs)
  if (checkNow) run()

  function stop() {
    if (stopped) return
    stopped = true
    outer.abort()
    doc.removeEventListener('visibilitychange', onVisibility)
    win.removeEventListener('focus', run)
    win.removeEventListener('online', run)
    win.clearInterval(tick)
  }
  return stop
}
