/**
 * Search's side reads -- the By-group tree's facts join (`useOfficeFacts`)
 * -- kept per filter set, so switching views or coming Back to the results
 * never reads them again (each costs seconds on the server).
 * Every office's group lines need no side read: they come on the office
 * rows (`group_name`).
 *
 * In memory only, never browser storage. Keys carry the account (the
 * caller's `scope`); an empty scope is never cached. At most MAX_ENTRIES,
 * each for TTL_MS, and any write this tab sends empties it (`lib/api.ts`),
 * so a change just made never reads stale here.
 */

const TTL_MS = 3 * 60_000
const MAX_ENTRIES = 24

const entries = new Map<string, { at: number; value: unknown }>()

/** The cached value for `key`, or undefined when there is none (or it is old). */
export function readCached<T>(key: string): T | undefined {
  const hit = entries.get(key)
  if (!hit) return undefined
  if (performance.now() - hit.at > TTL_MS) {
    entries.delete(key)
    return undefined
  }
  return hit.value as T
}

export function writeCached(key: string, value: unknown): void {
  entries.delete(key)
  entries.set(key, { at: performance.now(), value })
  // A Map keeps insertion order: the first key is the oldest.
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string)
}

/** Empties the cache: a write was sent, or the account changed. */
export function clearSearchReadCache(): void {
  entries.clear()
}
