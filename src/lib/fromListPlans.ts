import { useSyncExternalStore } from 'react'
import { api } from './api'
import { onCatalogCacheCleared } from './catalogCache'

/**
 * Which insurance plans came from the standard list
 * (`from_list`, and not hidden), by the name offices answer by. A plan from
 * the list with no answer for an office reads "Not yet checked"; any other
 * missing answer keeps "Not sure". App-side only: no new status, and the
 * filters still count a missing answer as unknown.
 *
 * One shared set for every cell and record on screen. The first component to
 * ask reads the plan list (the catalog read, kept per account for a short
 * while and emptied by any write, lib/catalogCache.ts); the Insurance tab
 * hands its own fresh list in too, so an insurer just added reads right
 * away. A failed or refused read leaves the set as it was: the cells then say
 * "Not sure", as they did before.
 */

type PlanLike = { name: string; from_list?: boolean; hidden?: boolean }

/** The words for a plan picked from the list with no answer yet. */
export const NOT_YET_CHECKED = 'Not yet checked'

const EMPTY: ReadonlySet<string> = new Set()
let fromList: ReadonlySet<string> = EMPTY
let reading = false
const listeners = new Set<() => void>()

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((n) => b.has(n))

/** Takes a plan list as read (any read of `/catalog/insurance-plans`). */
export function rememberPlans(plans: readonly PlanLike[]): void {
  const next = new Set(plans.filter((p) => p.from_list === true && p.hidden !== true).map((p) => p.name))
  if (sameSet(next, fromList)) return
  fromList = next
  for (const l of listeners) l()
}

let inFlight: Promise<unknown> | null = null
let known = false
// Bumped on every forget: an answer from a read started before it is not kept.
let generation = 0

/**
 * The one read of the plan list for this screen: callers that ask while a read is in flight share it, and the cells
 * never read again once any caller (the Search filters included) has handed a list in. A failed read is not kept.
 */
export function readInsurancePlans<T = unknown>(): Promise<T> {
  if (inFlight) return inFlight as Promise<T>
  let pending: Promise<unknown>
  try {
    // A screen whose test stubs `api` without this read still renders.
    const mine = generation
    pending = Promise.resolve(api.listInsurancePlans()).then((plans) => {
      if (Array.isArray(plans) && mine === generation) { known = true; rememberPlans(plans as PlanLike[]) }
      return plans
    })
  } catch (e) {
    pending = Promise.reject(e)
  }
  inFlight = pending
  const clear = () => { if (inFlight === pending) inFlight = null }
  pending.then(clear, clear)
  return pending as Promise<T>
}

function readPlans(): void {
  if (known || reading) return
  reading = true
  void readInsurancePlans().catch(() => {}).finally(() => { reading = false })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) readPlans()
  return () => { listeners.delete(listener) }
}

const snapshot = () => fromList
/** The same names as they stand now, for a file written once. */
export const fromListPlans = snapshot

/** The plan names from the standard list shown to this clinic. */
export function useFromListPlans(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/**
 * Forgets the shared read (sign-out, clinic switch, any write), so the next screen reads this account's own list. A
 * read still in flight is dropped; its late answer is not kept. With nothing on screen the set is emptied at once.
 * With cells on screen the set they show is kept until the re-read answers (a write must not flash every "Not yet
 * checked" to "Not sure" and back); the answer then replaces it, and a failed re-read empties it, so no earlier
 * account's list outlives the read.
 */
export function forgetFromListPlans(): void {
  known = false
  inFlight = null
  generation++
  if (listeners.size === 0) {
    // An earlier re-read is dropped with its generation, so its own finally never clears the flag: clear it here,
    // or the next screen's readPlans() would think a read is still running and never ask.
    fromList = EMPTY
    reading = false
    return
  }
  const mine = generation
  reading = true
  void readInsurancePlans()
    .then(
      (plans) => { if (mine === generation && !Array.isArray(plans)) emptySet() },
      () => { if (mine === generation) emptySet() },
    )
    .finally(() => { if (mine === generation) reading = false })
}

function emptySet(): void {
  if (fromList.size === 0) return
  fromList = EMPTY
  for (const l of listeners) l()
}
onCatalogCacheCleared(forgetFromListPlans)

/** Tests only: forget the set between cases. */
export function resetFromListPlansForTests(): void {
  fromList = EMPTY
  reading = false
  known = false
  inFlight = null
  listeners.clear()
}
