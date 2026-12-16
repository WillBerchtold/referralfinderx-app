/**
 * Slow and failing reads for the `/ui-shell` fixture (dev builds only; the
 * stress pass in scripts/screens/clickthrough.mjs drives it).
 *
 *   /ui-shell?reads=slow[&readsMs=2500]#/...   every fixture read waits readsMs
 *   /ui-shell?reads=fail#/...                  every fixture read rejects
 *   /ui-shell?reads=ok#/...                    reads as usual, but counted and switchable
 *
 * Without a `reads` query nothing is wrapped: the fixture behaves exactly as
 * before.
 *
 * The mode can also be switched while a screen is open, through
 * `window.__fixtureReads` (`mode`: 'ok' | 'slow' | 'fail', `delayMs`), so a
 * script can fail one step's read and then let the retry through. The same
 * object counts reads (`calls`, `failed`, `pending`, `pendingNames`) so a
 * script can tell whether a read is still out when it looks for a loading
 * state. Writes (anything that saves, sends or changes) pass through
 * untouched: only reads are slowed or failed. No storage is used.
 */

export type FixtureReadMode = 'ok' | 'slow' | 'fail'

export interface FixtureReadsControl {
  mode: FixtureReadMode
  delayMs: number
  calls: number
  failed: number
  pending: number
  pendingNames: string[]
  /** Every read in order, with when it started and ended (ms since page
   *  load) and its arguments, so a script can draw the waterfall. */
  log: FixtureReadEntry[]
}

export interface FixtureReadEntry {
  name: string
  args: string
  start: number
  end: number | null
}

declare global {
  interface Window { __fixtureReads?: FixtureReadsControl }
}

/** The message every failed read carries, so a script can tell it from a real error. */
export const FIXTURE_READ_FAILURE = 'Fixture read failed (reads=fail)'

/** Method names that save, send or change something: never slowed or failed. */
const WRITE = /^(verify|approve|reject|submit|answer|update|dismiss|log|save|delete|set|create|reply|touch|file|message|take|release|assign|move|send|resolve|withdraw|seen|export|phiReview)/

export const isFixtureRead = (name: string) => !WRITE.test(name)

function readControl(): FixtureReadsControl {
  const q = new URLSearchParams(window.location.search)
  const raw = q.get('reads')
  const mode: FixtureReadMode = raw === 'slow' || raw === 'fail' ? raw : 'ok'
  const ms = Number(q.get('readsMs'))
  return {
    mode,
    delayMs: Number.isFinite(ms) && ms > 0 ? Math.min(ms, 30_000) : 2500,
    calls: 0,
    failed: 0,
    pending: 0,
    pendingNames: [],
    log: [],
  }
}

/** A read's arguments, short, for the log. */
function logArgs(args: unknown[]): string {
  try {
    return JSON.stringify(args).slice(0, 300)
  } catch {
    return ''
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Wraps the named read methods of `target` (already the fixture's own
 * methods) so they follow `window.__fixtureReads`. Idempotent per target.
 */
export function wrapFixtureReads(target: object, names: readonly string[]): void {
  if (!new URLSearchParams(window.location.search).has('reads')) return
  const control = (window.__fixtureReads ??= readControl())
  const obj = target as Record<string, unknown>
  for (const name of names) {
    const fn = obj[name]
    if (typeof fn !== 'function' || !isFixtureRead(name) || (fn as { __fixtureRead?: true }).__fixtureRead) continue
    const original = fn as (...args: unknown[]) => unknown
    const wrapped = async function (this: unknown, ...args: unknown[]) {
      control.calls++
      control.pending++
      control.pendingNames.push(name)
      const entry: FixtureReadEntry = { name, args: logArgs(args), start: Math.round(performance.now()), end: null }
      ;(control.log ??= []).push(entry)
      try {
        if (control.mode === 'slow') await wait(control.delayMs)
        if (control.mode === 'fail') {
          control.failed++
          await wait(120)
          throw new Error(FIXTURE_READ_FAILURE)
        }
        return await original.apply(this, args)
      } finally {
        entry.end = Math.round(performance.now())
        control.pending--
        const i = control.pendingNames.indexOf(name)
        if (i !== -1) control.pendingNames.splice(i, 1)
      }
    }
    Object.defineProperty(wrapped, '__fixtureRead', { value: true })
    obj[name] = wrapped
  }
}
