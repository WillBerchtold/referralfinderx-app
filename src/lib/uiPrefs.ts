import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../ui/Toast'
import { api } from './api'
import { useSettings } from './useSettings'
import type { Appearance } from './themes'
import type { UiPrefs } from './types'

/**
 * Account-scoped client preferences, saved to `users.ui_prefs` through
 * PATCH /me so they follow a person to any computer they sign in from.
 *
 * Distinct from the per-browser settings in SettingsProvider -- density,
 * zoom, the pinned rail. What goes where is a product decision, not a
 * technical one: how someone reads the directory (the columns, the grouping,
 * the theme, the shape of the chrome) should travel with them, while a zoom
 * level belongs to the screen in front of them.
 *
 * Two of the account preferences, `appearance` and `navigation`, also keep a
 * mirror in SettingsProvider's stored object. The mirror is what paints: the
 * boot script reads it before a session exists and the shell reads it on
 * every render, so nothing waits on /me. The account copy is what makes the
 * choice follow the person; UiPrefsMirror adopts it into the mirror when the
 * profile lands. Writes go to both -- the mirror first, so the screen answers
 * at once, then the account in the background, rolled back with a word if
 * the save fails.
 *
 * `navigation` is no longer offered: the top-rail navigation is retired. A stored or account value is still read
 * and mirrored as it was -- nothing is migrated or written back -- and the
 * shell draws the side menu whatever it says.
 */

interface PrefWrite {
  key: keyof UiPrefs
  stored: UiPrefs[keyof UiPrefs]
  saved: () => void
  rollback: () => void
  failureTitle: string
  toast: (t: { intent: 'negative'; title: string; body: string }) => void
  refresh: () => void
}

/**
 * The serialized save queue: one PATCH /me
 * in flight at a time; a change made meanwhile waits and then sends every
 * key still pending, and only those. The API merges `ui_prefs` key by key
 * under a row lock, so a save never resends values this tab
 * read earlier -- tour progress saved on another computer meanwhile, say --
 * and never puts an older copy of them back.
 */
/**
 * How long a PATCH /me may stay in flight before the save fails through the
 * normal error path (rollback + toast). Exported for tests.
 */
export const PREF_SEND_TIMEOUT_MS = 20_000

let serverPrefs: UiPrefs | null = null
/** The `ui_prefs` object `serverPrefs` was seeded from; the idle hook resets
 *  `serverPrefs` only when the profile object differs from this one. */
let serverPrefsSource: UiPrefs | null | undefined = undefined
let overlay: UiPrefs = {}
let queue: PrefWrite[] = []
let inFlight: { body: UiPrefs; covers: PrefWrite[]; gen: number } | null = null
let sendTimer: ReturnType<typeof setTimeout> | null = null
/** A superseded success skipped its refresh; the next terminal settle runs it. */
let refreshOwed = false
/** The account the module state belongs to; a change drops everything. */
let accountId: string | undefined = undefined
/** Bumped on every account change and test reset; an old generation's settle
 *  is a no-op (no rollback, no refresh, no toast, no send). */
let generation = 0

function clearSendTimer() {
  if (sendTimer !== null) {
    clearTimeout(sendTimer)
    sendTimer = null
  }
}

function send() {
  if (inFlight || queue.length === 0) return
  const covers = [...queue]
  const body: UiPrefs = { ...overlay }
  const gen = generation
  const flight = { body, covers, gen }
  inFlight = flight
  // A hung PATCH must not stall later saves forever: after the timeout the
  // send fails through the normal error path, and a late real response is
  // ignored (the in-flight identity no longer matches).
  sendTimer = setTimeout(() => {
    sendTimer = null
    if (inFlight !== flight) return
    settleErr(new Error('The save took too long and was stopped.'), covers, gen)
  }, PREF_SEND_TIMEOUT_MS)
  api.updateMe({ ui_prefs: body }).then(
    () => {
      if (inFlight !== flight) return
      clearSendTimer()
      settleOk(body, covers, gen)
    },
    (e: unknown) => {
      if (inFlight !== flight) return
      clearSendTimer()
      settleErr(e, covers, gen)
    },
  )
}

function settleOk(body: UiPrefs, covers: PrefWrite[], gen: number) {
  if (gen !== generation) return
  inFlight = null
  const covered = new Set(covers)
  const newer = queue.some((w) => !covered.has(w))
  // What the account now holds, as far as this tab knows: the API laid the
  // sent keys over what it had.
  serverPrefs = { ...serverPrefs, ...body }
  queue = queue.filter((w) => !covered.has(w))
  for (const w of covers) {
    w.saved()
    if (!queue.some((rest) => rest.key === w.key)) delete overlay[w.key]
  }
  if (!newer && covers.length > 0) {
    // Terminal success: the queue is idle, so a refresh skipped by an older
    // superseded success is owed -- the latest cover's refresh covers both.
    covers[covers.length - 1].refresh()
    refreshOwed = false
  } else if (newer) {
    // A superseded success never refreshes: only the last send's refresh runs.
    refreshOwed = true
  }
  if (queue.length > 0) send()
}

function settleErr(e: unknown, covers: PrefWrite[], gen: number) {
  if (gen !== generation) return
  inFlight = null
  const covered = new Set(covers)
  const newer = queue.some((w) => !covered.has(w))
  if (newer) {
    // An older failure while a newer change waits: ignored -- the covered
    // writes stay queued and ride the next send.
    if (queue.length > 0) send()
    return
  }
  queue = queue.filter((w) => !covered.has(w))
  const seen = new Set<string>()
  // Newest first: each rollback resolves its own write, and the last one to
  // run -- the oldest write, whose confirmed value is the latest known good
  // -- must win (the appearance mirror applies each in turn).
  for (const w of [...covers].reverse()) {
    w.rollback()
    if (!queue.some((rest) => rest.key === w.key)) delete overlay[w.key]
    if (!seen.has(w.failureTitle)) {
      seen.add(w.failureTitle)
      w.toast({
        intent: 'negative',
        title: w.failureTitle,
        body: e instanceof Error ? e.message : 'It has been reverted -- try again.',
      })
    }
  }
  // A terminal failure may follow superseded successes whose refreshes were
  // skipped; the account profile is stale either way, so re-read it.
  if (covers.length > 0) covers[covers.length - 1].refresh()
  refreshOwed = false
  if (queue.length > 0) send()
}

/** Drops the queue, overlay and server state: the account changed, or tests reset. */
function switchAccount(id: string | undefined) {
  generation += 1
  accountId = id
  serverPrefs = null
  serverPrefsSource = undefined
  overlay = {}
  queue = []
  inFlight = null
  clearSendTimer()
  refreshOwed = false
}

function enqueue(
  profile: { id?: string; ui_prefs?: UiPrefs | null } | null | undefined,
  write: PrefWrite,
) {
  if (profile?.id !== accountId) switchAccount(profile?.id)
  if (serverPrefs === null) {
    serverPrefs = { ...(profile?.ui_prefs ?? {}) }
    serverPrefsSource = profile?.ui_prefs
  }
  ;(overlay as Record<string, unknown>)[write.key] = write.stored
  queue.push(write)
  if (!inFlight) send()
}

/**
 * While the guided tour runs (`Tutorial.tsx` sets `data-touring` on <html>),
 * a signed-in clinic's account is never written to except for the tour's own
 * place in it (`ui_prefs.tour`).
 * A choice made during the tour -- a results view, columns, the layout -- is
 * tried on this page only, in memory, and when the tour ends each hook puts
 * the person's own value back.
 */
const TOURING_ATTR = 'data-touring'
/** The one key the tour writes while it runs. */
const TOUR_KEY: keyof UiPrefs = 'tour'

/** Whether the guided tour is running on this page. */
export function isTouring(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute(TOURING_ATTR)
}

/** Calls `fn` each time the tour stops running (`data-touring` leaves <html>). */
function onTourEnd(fn: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  const root = document.documentElement
  let was = root.hasAttribute(TOURING_ATTR)
  const observer = new MutationObserver(() => {
    const now = root.hasAttribute(TOURING_ATTR)
    if (was && !now) fn()
    was = now
  })
  observer.observe(root, { attributes: true, attributeFilter: [TOURING_ATTR] })
  return () => observer.disconnect()
}

/** Whether a write for this key is still on its way to the account. */
export function isPrefInFlight(key: keyof UiPrefs): boolean {
  return key in overlay
}

/** Test-only: empties the save queue's module state. */
export function resetPrefQueueForTests(): void {
  switchAccount(undefined)
}

/** Test-only: whether a superseded success skipped a refresh the next terminal settle still owes. */
export function isRefreshOwedForTests(): boolean {
  return refreshOwed
}

/**
 * One account-scoped preference, read from the signed-in profile and written
 * back in the background.
 *
 * The local value moves immediately -- the grid must not wait on a round trip
 * to reshape itself -- and a failed save puts it back and says so, since a
 * preference that quietly didn't save is indistinguishable from one that did
 * until the next sign-in proves otherwise.
 *
 * `read` maps the raw stored value to whatever the caller wants, so an absent
 * or stale key falls back rather than reaching the UI as undefined.
 */
export function useUiPref<T>(
  key: keyof UiPrefs,
  read: (prefs: UiPrefs | null | undefined) => T,
  failureTitle: string,
) {
  const { profile, refreshProfile } = useAuth()
  const { toast } = useToast()
  const [value, setValue] = useState<T>(() => read(profile?.ui_prefs))
  // The last value confirmed saved -- what a failed write rolls back to,
  // distinct from `value`, which may be ahead of the server while in flight.
  const lastSavedRef = useRef<T>(value)
  /** A value tried during the tour is on screen: put back when it ends. */
  const triedRef = useRef(false)

  // The tour ended: the person's own value comes back.
  useEffect(() => onTourEnd(() => {
    if (!triedRef.current) return
    triedRef.current = false
    setValue(lastSavedRef.current)
  }), [])

  // Re-derives once the real profile lands (this runs before the first /me
  // response) or changes underneath the page -- signing out and back in as
  // someone else, most notably. While the queue is idle the next write
  // starts from this fresh profile; a refresh landing mid-change never flips
  // a newer choice back.
  useEffect(() => {
    if (profile?.id !== accountId) {
      switchAccount(profile?.id)
    } else if (queue.length === 0 && !inFlight && profile?.ui_prefs !== serverPrefsSource) {
      // Idle and the profile object moved on (a refresh landed): the next
      // write starts from the fresh profile. A remount with the same object
      // keeps `serverPrefs`, so a key a superseded send already saved is
      // never rebuilt from a stale profile and PATCHed away.
      serverPrefs = null
      serverPrefsSource = undefined
    }
    if (isPrefInFlight(key)) return
    const next = read(profile?.ui_prefs)
    lastSavedRef.current = next
    // A choice tried in the tour stays on screen until the tour ends, even
    // when a profile refresh (after the tour saves its place) lands meanwhile.
    if (triedRef.current) return
    setValue(next)
    // `read` is redefined every render by callers that close over nothing;
    // depending on it would re-run this on every render and fight local state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile])

  const set = (next: T, stored: UiPrefs[typeof key]) => {
    setValue(next)
    if (key !== TOUR_KEY && isTouring()) {
      // Tried, not saved: the tour writes nothing but its own place.
      // `lastSavedRef` keeps the person's own value for the tour's end.
      triedRef.current = true
      return
    }
    enqueue(profile, {
      key,
      stored,
      saved: () => {
        lastSavedRef.current = next
      },
      rollback: () => {
        setValue(lastSavedRef.current)
      },
      failureTitle,
      toast,
      // Keeps the cached profile in step, so navigating away and back does
      // not show a stale value -- the same pattern AccountTab uses after its
      // own PATCH /me.
      refresh: () => {
        void refreshProfile()
      },
    })
  }

  return { value, set }
}

/**
 * Whether the Search grid collapses each practice to one row.
 *
 * Off for every account that has not asked for it, so nothing about the grid
 * changes until somebody turns it on.
 *
 * Kept for its old callers (the Appearance settings tab). Search itself
 * reads `useSearchViewPref` below; a stored `organization` reads here as not
 * grouped, and turning grouping off from here stores `none` (Offices).
 */
export function useSearchGroupPref() {
  const { value, set } = useUiPref<boolean>(
    'search_group_by',
    (prefs) => prefs?.search_group_by === 'practice',
    'Could not save your grouping choice',
  )
  return {
    grouped: value,
    setGrouped: (next: boolean) => set(next, next ? 'practice' : 'none'),
    toggleGrouped: () => set(!value, !value ? 'practice' : 'none'),
  }
}

/** The three shapes the Search results take: Organizations (organization,
 *  then place, then office), Practices (the grouped view) and Offices (the
 *  flat list). */
export type SearchView = 'organization' | 'practice' | 'office'

/** Each view as `ui_prefs.search_group_by` stores it -- the values
 *  `useSearchGroupPref` already reads, plus `organization`. */
const STORED_VIEW: Record<SearchView, NonNullable<UiPrefs['search_group_by']>> = {
  organization: 'organization',
  practice: 'practice',
  office: 'none',
}

/** A stored value read as a view. Anything unknown, and an account that
 *  never chose, is Offices -- nothing about the grid changes until somebody
 *  picks another view. */
function viewFromStored(stored: unknown): SearchView {
  if (stored === 'organization') return 'organization'
  if (stored === 'practice') return 'practice'
  return 'office'
}

/**
 * Which of the three views the Search results take, stored in the same
 * preference the old grouping chip wrote, so an account that grouped by
 * practice before this control existed still opens on Practices.
 */
export function useSearchViewPref() {
  const { value, set } = useUiPref<SearchView>(
    'search_group_by',
    (prefs) => viewFromStored(prefs?.search_group_by),
    'Could not save your view',
  )
  return {
    view: value,
    setView: (next: SearchView) => set(next, STORED_VIEW[next]),
  }
}

export type SearchLayout = 'cards' | 'list'

/**
 * The results layout. An account that chose keeps its choice; one
 * that never chose (or holds an unknown value) reads `fallback` -- Cards
 * unless the caller says otherwise. Search passes List at a desk, where the Referral desk is one line per
 * office, and Cards on a phone. The fallback is never written back; a pick
 * that differs from it is.
 */
export function useSearchLayoutPref(fallback: SearchLayout = 'cards'): { layout: SearchLayout; setLayout: (next: SearchLayout) => void } {
  const { value, set } = useUiPref<SearchLayout>(
    'search_layout',
    (p) => (p?.search_layout === 'list' ? 'list' : p?.search_layout === 'cards' ? 'cards' : fallback),
    'Could not save your layout',
  )
  return {
    layout: value,
    setLayout: (next: SearchLayout) => {
      if (next === value) return
      set(next, next)
    },
  }
}

/*
 * `show_how_do_i` rides inside the existing `ui_prefs` object -- no column,
 * no `MeUpdate` field, no browser key. Declared here beside its one hook;
 * moving the line into `UiPrefs` in `types.ts` changes nothing else.
 */
declare module './types' {
  interface UiPrefs {
    /**
     * Whether the "How do I…?" links show on the screens (Settings →
     * Appearance). Absent means on: only an explicit `false` hides them.
     */
    show_how_do_i?: boolean
  }
}

/**
 * The switch the last `useShowHowDoI` caller set, and the profile prefs it was
 * set over. Every "How do I…?" link on the screen reads it, so the link on the
 * Settings tab row answers the switch at once instead of after the round
 * trip. It holds only until the profile moves on: the refresh after the save
 * carries the saved value (or, after a failed save, the old one back).
 */
let howDoIPending: { value: boolean; over: UiPrefs | null | undefined; tried?: boolean } | undefined
const howDoIListeners = new Set<() => void>()
/** Stops watching for the tour's end once no link is listening. */
let howDoITourWatch: (() => void) | null = null
const subscribeHowDoI = (fn: () => void) => {
  howDoIListeners.add(fn)
  // A switch flipped during the tour is tried only: when the tour
  // ends, every link reads the account's own value again.
  howDoITourWatch ??= onTourEnd(() => {
    if (!howDoIPending?.tried) return
    howDoIPending = undefined
    howDoIListeners.forEach((l) => l())
  })
  return () => {
    howDoIListeners.delete(fn)
    if (howDoIListeners.size === 0) {
      howDoITourWatch?.()
      howDoITourWatch = null
    }
  }
}
const readHowDoIPending = () => howDoIPending

/**
 * Whether this person sees the "How do I…?" links (each user can turn them
 * off). Saved on the account, so the choice follows the
 * person to another computer and stays theirs on a shared clinic computer.
 * On for every account that has not turned it off.
 */
export function useShowHowDoI(): { shown: boolean; setShown: (next: boolean) => void } {
  const { profile } = useAuth()
  const { value, set } = useUiPref<boolean>(
    'show_how_do_i',
    (p) => p?.show_how_do_i !== false,
    'Could not save your “How do I…?” choice',
  )
  const pending = useSyncExternalStore(subscribeHowDoI, readHowDoIPending, readHowDoIPending)
  const shown = pending !== undefined && pending.over === profile?.ui_prefs ? pending.value : value
  return {
    shown,
    setShown: (next: boolean) => {
      if (next === shown) return
      howDoIPending = { value: next, over: profile?.ui_prefs, ...(isTouring() ? { tried: true } : {}) }
      set(next, next)
      howDoIListeners.forEach((fn) => fn())
    },
  }
}

/**
 * Sends one key to the account. Resolves true when it landed, false after a
 * toast when it did not -- the caller owns the mirror and puts it back.
 */
function useAccountWriter() {
  const { profile, refreshProfile } = useAuth()
  const { toast } = useToast()
  return (key: keyof UiPrefs, stored: UiPrefs[keyof UiPrefs], failureTitle: string): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      enqueue(profile, {
        key,
        stored,
        saved: () => resolve(true),
        rollback: () => resolve(false),
        failureTitle,
        toast,
        refresh: () => {
          void refreshProfile()
        },
      })
    })
}

/** dark | light | system, on the account and in the browser's mirror. */
export function useAppearancePref() {
  const { appearance, update } = useSettings()
  const write = useAccountWriter()
  const set = (next: Appearance) => {
    if (next === appearance) return
    update({ appearance: next })
    void write('appearance', next, 'Could not save your appearance').then((ok) => {
      if (!ok) update({ appearance })
    })
  }
  return { value: appearance, set }
}
