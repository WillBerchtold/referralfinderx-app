/**
 * The catalog lists the screens read on open -- specialties, subspecialties,
 * insurance plans, towns and counties -- kept for a short while so opening an
 * office, the add-office wizard, the bulk-edit drawer or Search never reads
 * them again straight after another screen did. Under load these five lists,
 * which change rarely, made up much of the request volume.
 *
 * One read per list is shared by everyone who asks while it is in flight, and
 * its answer is kept for TTL_MS. In memory only, never browser storage.
 *
 * Never across accounts: every key starts with the caller's `scope`
 * (`lib/api.ts` builds it from the signed-in user), and an empty scope is
 * never cached.
 *
 * Emptied by `clearCatalogCache`: any write this tab sends (`lib/api.ts`) and
 * a sign-out. A read that was
 * still in flight when that happened is dropped with the rest, so its answer
 * (possibly from before the change) is never kept.
 */

export const CATALOG_TTL_MS = 5 * 60_000

interface Entry {
  promise: Promise<unknown>
  /** When the answer landed; null while the read is still in flight. */
  at: number | null
}

const entries = new Map<string, Entry>()

/** Answers are JSON, so a copy is cheap -- and one caller sorting or editing
 *  its list can never change what the next caller is handed. */
const copyOf = <T,>(v: T): T => (v !== null && typeof v === 'object' ? structuredClone(v) : v)

/**
 * The list `name` for `scope`: the kept answer, the read already in flight, or
 * a new `read()` (whose failure is never kept). `fresh` always reads anew and
 * keeps that answer -- for the screens whose job is to show the catalog itself.
 */
export function cachedCatalogRead<T>(
  scope: string,
  name: string,
  read: () => Promise<T>,
  fresh = false,
): Promise<T> {
  if (!scope) return read()
  const key = `${scope}|${name}`
  const hit = entries.get(key)
  if (!fresh && hit && (hit.at === null || performance.now() - hit.at <= CATALOG_TTL_MS)) {
    return (hit.promise as Promise<T>).then(copyOf)
  }
  const entry: Entry = { promise: read(), at: null }
  entries.set(key, entry)
  entry.promise.then(
    () => { if (entries.get(key) === entry) entry.at = performance.now() },
    () => { if (entries.get(key) === entry) entries.delete(key) },
  )
  return (entry.promise as Promise<T>).then(copyOf)
}

const clearHooks = new Set<() => void>()

/** Runs `fn` whenever the cache is emptied (the shared from-list plan set forgets with it). */
export function onCatalogCacheCleared(fn: () => void): void {
  clearHooks.add(fn)
}

/** Empties the cache: a write was sent, or the account or clinic changed. */
export function clearCatalogCache(): void {
  entries.clear()
  for (const fn of clearHooks) fn()
}
