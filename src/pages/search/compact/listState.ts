import { createContext, startTransition, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { api } from '../../../lib/api'
import type { OfficeDirectoryData, PersonRecordData, PlaceRecordData } from '../../../lib/directory'

/**
 * What a page of compact results shares between its offices: the records read on open, kept by id for the page, and which
 * offices are open and which groups are folded. Nothing here reads ahead: a
 * record is read only when a person opens an office that needs it, once
 * per place or office however many offices open it, and a failed read is
 * never read again by itself -- only "Try again" reads it.
 */

export type RecordKind = 'place' | 'office' | 'person'
export type RecordEntry<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error' }

/** What each kind of record reads as. */
export interface RecordData {
  place: PlaceRecordData
  office: OfficeDirectoryData
  person: PersonRecordData
}

export interface RecordLoaders {
  loadPlace: (id: number) => Promise<PlaceRecordData>
  loadOffice: (id: number) => Promise<OfficeDirectoryData>
  /** A person's sheet in an open block: kept by id for the page like the others. */
  loadPerson: (id: number) => Promise<PersonRecordData>
}

/** Reads `api` at call time (the /ui-shell fixture swaps it): api.getDirectoryPlace / Office / Person. */
export const defaultRecordLoaders: RecordLoaders = {
  loadPlace: (id) => api.getDirectoryPlace(id),
  loadOffice: (id) => api.getDirectoryOffice(id),
  loadPerson: (id) => api.getDirectoryPerson(id),
}

export interface RecordCache {
  place: (id: number) => RecordEntry<PlaceRecordData> | undefined
  office: (id: number) => RecordEntry<OfficeDirectoryData> | undefined
  person: (id: number) => RecordEntry<PersonRecordData> | undefined
  /** Starts a read only when the entry is undefined (never asked). In-flight reads are shared. */
  ensure: (kind: RecordKind, id: number) => void
  /** Starts a read only when the entry is 'error' ("Try again"). */
  retry: (kind: RecordKind, id: number) => void
  /** For a reader that needs the record itself, on a person's click (a
   *  person's sheet; Suggest a change's "every office here"): the copy the
   *  page holds, else the read already out (shared), else one new read --
   *  also after a failure, since a person asked. */
  load: <K extends RecordKind>(kind: K, id: number) => Promise<RecordData[K]>
  subscribe: (listener: () => void) => () => void
  getVersion: () => number
}

/** One cache: a map by id per kind, the reads still out, a version that
 *  moves on every place or office change, and the listeners
 *  `useSyncExternalStore` hands it. The loaders are read when a read starts,
 *  so a list that re-renders with new loader objects keeps its cache. */
/** The cache plus the list's way to hand it newer loaders (not part of the
 *  shared interface: only `useRecordCache` calls it, from an effect). */
type OwnedRecordCache = RecordCache & { setLoaders: (next: RecordLoaders) => void }

type Entries = { [K in RecordKind]: Map<number, RecordEntry<RecordData[K]>> }
type Pending = { [K in RecordKind]: Map<number, Promise<RecordData[K]>> }

const noop = () => {}

function createRecordCache(initial: RecordLoaders): OwnedRecordCache {
  let loaders = initial
  const entries: Entries = { place: new Map(), office: new Map(), person: new Map() }
  const pending: Pending = { place: new Map(), office: new Map(), person: new Map() }
  const listeners = new Set<() => void>()
  let version = 0

  // A person's entry is only ever read through `load` (the sheet holds what
  // it shows), so it moves no version: no open block re-renders for it.
  const changed = (kind: RecordKind) => {
    if (kind === 'person') return
    version += 1
    for (const l of [...listeners]) l()
  }

  const loaderOf = <K extends RecordKind>(kind: K): ((id: number) => Promise<RecordData[K]>) =>
    (kind === 'place' ? loaders.loadPlace : kind === 'office' ? loaders.loadOffice : loaders.loadPerson) as
      (id: number) => Promise<RecordData[K]>

  const read = <K extends RecordKind>(kind: K, id: number): Promise<RecordData[K]> => {
    const map = entries[kind] as Map<number, RecordEntry<RecordData[K]>>
    const out = pending[kind] as Map<number, Promise<RecordData[K]>>
    map.set(id, { state: 'loading' })
    changed(kind)
    const p = loaderOf(kind)(id).then(
      (data) => { out.delete(id); map.set(id, { state: 'ready', data }); changed(kind); return data },
      (err: unknown) => { out.delete(id); map.set(id, { state: 'error' }); changed(kind); throw err },
    )
    // `ensure` and `retry` keep the outcome in the map, not the promise.
    p.catch(noop)
    out.set(id, p)
    return p
  }

  const entry = (kind: RecordKind, id: number) => entries[kind].get(id)

  return {
    place: (id) => entries.place.get(id),
    office: (id) => entries.office.get(id),
    person: (id) => entries.person.get(id),
    ensure: (kind, id) => {
      if (entry(kind, id) === undefined) read(kind, id)
    },
    retry: (kind, id) => {
      if (entry(kind, id)?.state === 'error') read(kind, id)
    },
    load: <K extends RecordKind>(kind: K, id: number): Promise<RecordData[K]> => {
      const held = entries[kind].get(id) as RecordEntry<RecordData[K]> | undefined
      if (held?.state === 'ready') return Promise.resolve(held.data)
      const out = (pending[kind] as Map<number, Promise<RecordData[K]>>).get(id)
      return held?.state === 'loading' && out ? out : read(kind, id)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getVersion: () => version,
    setLoaders: (next) => { loaders = next },
  }
}

/** One cache per page of results: emptied when `pageKey` (the entries / offices array) changes. Stable identity otherwise. */
export function useRecordCache(loaders: RecordLoaders, pageKey: unknown): RecordCache {
  const [held, setHeld] = useState(() => ({ key: pageKey, cache: createRecordCache(loaders) }))
  // The latest loaders, used when a read starts. A layout effect, so a list's
  // new loaders are in place before any open block's passive effect reads.
  useLayoutEffect(() => { held.cache.setLoaders(loaders) }, [held, loaders])
  if (held.key !== pageKey) {
    // A new page: a new, empty cache (React's "adjust state on a prop
    // change" pattern). Reads still out for the old page land in the old
    // cache, which nothing reads any more.
    const next = { key: pageKey, cache: createRecordCache(loaders) }
    setHeld(next)
    return next.cache
  }
  return held.cache
}

export const RecordCacheContext = createContext<RecordCache | null>(null)

const noSubscribe = () => () => {}
const noVersion = () => 0

/** Re-renders the caller whenever any cache entry changes (useSyncExternalStore over subscribe/getVersion). */
export function useRecordCacheVersion(): number {
  const cache = useContext(RecordCacheContext)
  return useSyncExternalStore(cache ? cache.subscribe : noSubscribe, cache ? cache.getVersion : noVersion)
}

export interface OpenState {
  open: ReadonlySet<number>     // office ids open now
  built: ReadonlySet<number>    // office ids opened at least once (details stay mounted)
  folded: ReadonlySet<string>   // ResultBlock keys folded (groups start open)
  /** Office ids whose "N others in this building" fold is open: kept here, not in the block, so a Cards/List switch keeps it. */
  othersOpen: ReadonlySet<number>
  toggle: (id: number) => void  // stable
  toggleFold: (key: string) => void // stable
  toggleOthers: (id: number) => void // stable
}

interface OpenSets {
  key: unknown
  open: ReadonlySet<number>
  built: ReadonlySet<number>
  folded: ReadonlySet<string>
  othersOpen: ReadonlySet<number>
}

const emptySets = (key: unknown): OpenSets => ({ key, open: new Set(), built: new Set(), folded: new Set(), othersOpen: new Set() })

/** One item in or out of a set, as a new set. */
function flipped<T>(set: ReadonlySet<T>, item: T): Set<T> {
  const next = new Set(set)
  if (next.has(item)) next.delete(item)
  else next.add(item)
  return next
}

/** Emptied when `pageKey` changes. Not saved anywhere. */
export function useOpenState(pageKey: unknown): OpenState {
  const [sets, setSets] = useState(() => emptySets(pageKey))
  let current = sets
  if (sets.key !== pageKey) {
    current = emptySets(pageKey)
    setSets(current)
  }

  // In the background: an office's details are built in slices and land in
  // one commit, never as one long frame redrawing the list in the click.
  const toggle = useCallback((id: number) => {
    startTransition(() => setSets((s) => {
      const open = new Set(s.open)
      if (open.has(id)) {
        open.delete(id)
        return { ...s, open }
      }
      open.add(id)
      // Once built, the details stay mounted (closed = hidden), so a second
      // open shows what was read without a request or a re-render of it.
      const built = s.built.has(id) ? s.built : new Set(s.built).add(id)
      return { ...s, open, built }
    }))
  }, [])

  const toggleFold = useCallback((key: string) => {
    setSets((s) => ({ ...s, folded: flipped(s.folded, key) }))
  }, [])

  const toggleOthers = useCallback((id: number) => {
    setSets((s) => ({ ...s, othersOpen: flipped(s.othersOpen, id) }))
  }, [])

  return {
    open: current.open, built: current.built, folded: current.folded, othersOpen: current.othersOpen,
    toggle, toggleFold, toggleOthers,
  }
}

/** The open block's "others" fold, from the list's OpenState.
 *  Its own context, so a fold reaches only the blocks' folds, never a face. */
export interface OthersFold {
  othersOpen: ReadonlySet<number>
  toggleOthers: (id: number) => void
}
export const OthersFoldContext = createContext<OthersFold | null>(null)
