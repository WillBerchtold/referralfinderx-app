import { vi } from 'vitest'
import type { ComponentType } from 'react'

/**
 * The helpers the auto-verify acceptance tests share. Nothing here asserts; it only reads the screen and fakes the wire.
 *
 * Fixtures are fictional: `.example` hosts, 555 numbers, invented names.
 */

// --- the sealed-word test -----------------------------------------------------

/** Words no clinic-facing string may carry (README "Word test"). */
export const BANNED_CLINIC_WORDS: ReadonlyArray<readonly [string, RegExp]> = [
  ['site', /\bsites?\b/i],
  ['website', /\bwebsites?\b/i],
  ['registry', /\bregistry\b/i],
  ['NPPES', /\bNPPES\b/i],
  ['CMS', /\bCMS\b/],
  ['public data', /public data/i],
  ['master', /\bmasters?\b/i],
  ['AI', /\bAI\b/],
  ['model', /\bmodels?\b/i],
  ['harvest', /harvest/i],
  ['scrape', /\bscrap(e|es|ed|er|ing)\b/i],
  ['crawl', /crawl/i],
  ['bot', /\bbots?\b/i],
  ['referee', /referee/i],
  ['source', /\bsources?\b/i],
  ['page', /\bpages?\b/i],
  ['NPI', /\bNPI\b/],
]

/** Said nowhere, console included. */
export const BANNED_EVERYWHERE: ReadonlyArray<readonly [string, RegExp]> = [
  ['RFX', /\bRFX\b/i],
  ['verify_mode', /verify_mode/i],
  ['source_class', /source_class/i],
  ['two-touch', /two-touch/i],
  ['cycle 2', /cycle[ -]?2/i],
]

/**
 * Every string a person could read inside `root`: visible text, plus the
 * aria-label, title, alt and placeholder of each element (the root too).
 */
export function readStrings(root: Element): string[] {
  const out: string[] = []
  const walk = (el: Element) => {
    for (const attr of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = el.getAttribute(attr)
      if (v) out.push(v)
    }
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) {
        const t = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (t) out.push(t)
      } else if (node.nodeType === 1) {
        walk(node as Element)
      }
    }
  }
  walk(root)
  return out
}

/** Which banned words appear in these strings: `[word, string]` pairs. */
export function bannedHits(
  strings: readonly string[],
  lists: ReadonlyArray<ReadonlyArray<readonly [string, RegExp]>>,
): Array<[string, string]> {
  const hits: Array<[string, string]> = []
  for (const s of strings) {
    for (const list of lists) {
      for (const [word, re] of list) if (re.test(s)) hits.push([word, s])
    }
  }
  return hits
}

/** One line of whitespace-normalised visible text. */
export const flat = (el: Element | null | undefined): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

// --- the wire -------------------------------------------------------------------

export interface SentRequest {
  method: string
  path: string
  body: unknown
}

/**
 * A fake `fetch` for the clinic API: the lists the queue reads, the approve it
 * posts, and `{}` for anything else. Every request is recorded, so a test can
 * read the body that really went out (RULEBOOK 1: prove what he sees).
 */
export function fakeClinicFetch(opts: {
  list?: unknown[]
  mine?: unknown[]
  approved?: unknown
  /** An answer for any other route: return a Response to take it. */
  other?: (req: SentRequest) => Response | undefined
}) {
  const sent: SentRequest[] = []
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname
    const method = (init.method ?? 'GET').toUpperCase()
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    const req = { method, path, body }
    sent.push(req)
    const taken = opts.other?.(req)
    if (taken) return taken
    if (method === 'GET' && path === '/change-requests') return json(opts.list ?? [])
    if (method === 'GET' && path === '/change-requests/mine') return json(opts.mine ?? [])
    if (method === 'POST' && /^\/change-requests\/[^/]+\/approve$/.test(path)) return json(opts.approved ?? {})
    return json({})
  })
  return {
    fn,
    sent,
    approves: () => sent.filter((r) => r.method === 'POST' && /\/approve$/.test(r.path)),
  }
}

// --- auto-verify screens -----------------------------------------------------------

type AnyComponent = ComponentType<Record<string, unknown>>

/**
 * Loads a screen module by name. `import.meta.glob` finds nothing before
 * the file exists, so a missing screen fails its own test with a plain reason
 * instead of crashing the whole file at collection.
 */
export async function loadBuilt(
  name: string,
  globbed: Record<string, () => Promise<unknown>>,
): Promise<AnyComponent> {
  const load = Object.values(globbed)[0]
  if (!load) throw new Error(`${name} is not built yet`)
  const mod = (await load()) as { default?: AnyComponent }
  if (!mod.default) throw new Error(`${name} has no default export`)
  return mod.default
}

// --- dates -------------------------------------------------------------------------

/** 16 Oct 2026, the fixed day the auto-verify tests use. */
export const CHECKED_ISO = '2026-10-16T18:05:00Z'
export const CHECKED_DAY = '16 Oct 2026'
