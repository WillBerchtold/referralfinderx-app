import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useInstall } from '../lib/installPrompt'
import { APPEARANCE_KEYS, type Appearance } from '../lib/themes'
import {
  chaptersFor, INSTALL_CHAPTER, LOOK_TRIED, nextTourPref, readTourPref, TOUR_MODE, tourStart, withInstall,
} from '../lib/tutorial'
import type { TourPref } from '../lib/types'
import { useUiPref } from '../lib/uiPrefs'
import { SettingsContext } from '../lib/useSettings'
import Tutorial, { type TourAt } from './Tutorial'
import SamplePanel from './tour/SamplePanel'
import { TutorialContext, useTutorial } from './tutorialContext'

// Re-exported (rather than updating the import) because AppearanceTab.tsx
// imports `useTutorial` from this file, and its test mocks this path.
// oxlint-disable-next-line react/only-export-components -- pass-through re-export; real definition lives in ./tutorialContext
export { useTutorial }

/**
 * Owns when the tour runs, and where a person is in it.
 *
 * Progress lives on the account, in `ui_prefs.tour` (see `TourPref`): the
 * chapter to resume at, when it was paused, and when it was finished. The
 * backend keeps `ui_prefs` as a free, size-bounded dict and PATCH /me
 * replaces the whole of it, so every write goes through `useUiPref`, which
 * spreads the rest of the saved prefs (and any write still on its way)
 * around this one key. No browser storage.
 *
 * `TOUR_MODE` (lib/tutorial.ts) picks the rule:
 * - `required`: a new person gets the tour at their first sign-in. Pause
 *   keeps their place; it comes back at their next sign-in (not on a reload
 *   -- the pause is held until the session's own sign-in time passes it)
 *   until they have finished it once.
 * - `skippable`: offered the same way; Skip ends it for good.
 *
 * Replay (Settings, the account menu) runs it again from the start or from
 * a chapter. A replay by someone who has already finished writes nothing; a
 * replay by someone part-way through is their run, and saves as it goes.
 *
 * Writes that fail keep the tour closed for this visit anyway: re-opening a
 * tour someone just paused, because a save failed, would be the app not
 * listening. `useUiPref` says so with a toast.
 *
 * **The step on screen**: the tour says which step it is
 * on (`onStep`). A write step (`sample`) gets the in-memory sample panel
 * (`tour/SamplePanel`) for as long as it is on, a fresh one each time; the
 * Appearance step gets its done mark (`LOOK_TRIED` on <html>) once the
 * person's look moves from the one it had when the step began. Nothing else
 * is drawn here: the glide, the focus light and the phone sheet are the
 * tour's own (`Tutorial.tsx`).
 *
 * **The look is tried, never saved.** While
 * the tour runs, a press on Light, Dark or Same as computer -- on Settings or
 * in the account menu, by the person or by Show me -- is taken here before
 * the page's own control sees it: the look changes in this browser's mirror
 * only (`settings.update`), which paints at once and sends nothing, and when
 * the chapter ends (or the tour closes) the look the person had before is put
 * back. PATCH /me never carries `appearance` from the tour.
 */
export default function TutorialHost({ children }: { children: ReactNode }) {
  const { profile, session } = useAuth()
  // Read softly: the ordinary host tests render with no settings provider.
  const settings = useContext(SettingsContext)
  const allChapters = useMemo(() => chaptersFor(profile), [profile])
  // The install step goes just before the finish
  // card unless the app is in its own window already (the step then has
  // nothing to say).
  const canInstall = useInstall().way !== 'none'
  const [run, setRun] = useState<{ startAt: string | null; n: number; install: boolean } | null>(null)
  // Fixed for the run: after an accepted install the page is in the app's
  // own window (`none`), and the steps must not shift under the tour.
  const withStep = run ? run.install : canInstall
  const chapters = useMemo(() => withInstall(allChapters, withStep), [allChapters, withStep])
  const { value: pref, set } = useUiPref<TourPref>('tour', readTourPref, 'Could not save your place in the tour')
  const [closedThisVisit, setClosedThisVisit] = useState(false)
  /** The step on screen while the tour runs, as the tour reports it. */
  const [at, setAt] = useState<TourAt | null>(null)
  const signedInAt = session?.user?.last_sign_in_at ?? null

  const prefRef = useRef(pref)
  const updateSettingsRef = useRef(settings?.update)
  useLayoutEffect(() => {
    prefRef.current = pref
    updateSettingsRef.current = settings?.update
  })

  useEffect(() => {
    if (run || closedThisVisit) return
    const start = tourStart(profile, pref, { signedInAt, chapters })
    // oxlint-disable-next-line react/set-state-in-effect -- opens the tour once the profile (and its saved progress) arrives from useAuth; not a render-time derivation
    if (start.autoStart) setRun({ startAt: start.chapter, n: 0, install: canInstall })
  }, [profile, pref, run, closedThisVisit, signedInAt, chapters, canInstall])

  const save = useCallback((next: TourPref) => {
    set(next, next)
  }, [set])

  const onChapter = useCallback((id: string) => {
    const current = prefRef.current
    // Reaching the install step finishes the tour: the app's own window,
    // opened by the install, or the next visit never shows the finish card
    // again. The tour stays on screen until Finish.
    if (id === INSTALL_CHAPTER.id) {
      if (!current.finished_at) save(nextTourPref(current, { kind: 'finish' }))
      return
    }
    if (current.finished_at || current.chapter === id) return
    save(nextTourPref(current, { kind: 'chapter', chapter: id }))
  }, [save])

  const onPause = useCallback((id: string) => {
    setRun(null)
    setClosedThisVisit(true)
    const current = prefRef.current
    if (!current.finished_at) save(nextTourPref(current, { kind: 'pause', chapter: id }))
  }, [save])

  const onFinish = useCallback((skipped: boolean) => {
    setRun(null)
    setClosedThisVisit(true)
    const current = prefRef.current
    if (current.finished_at) return
    save(nextTourPref(current, { kind: 'finish', skipped }))
    // The old walkthrough's flag (`tutorial_dismissed`) is not sent: the
    // tour writes nothing but its own place, `ui_prefs.tour`. `finished_at` is what `tourStart` reads; an
    // old flag already on file still reads as it did.
  }, [save])

  const replay = useCallback((chapterId?: string) => {
    setRun((r) => ({ startAt: chapterId ?? null, n: (r?.n ?? 0) + 1, install: canInstall }))
  }, [canInstall])

  const controls = useMemo(
    () => ({
      replay,
      available: Boolean(profile) && chapters.length > 0,
      // The finish card and the install step are no place to start a replay from.
      chapters: chapters.filter((c) => c.id !== 'finish' && c.id !== INSTALL_CHAPTER.id).map((c) => ({ id: c.id, title: c.title })),
    }),
    [replay, profile, chapters],
  )

  const step = useMemo(() => {
    if (!at) return null
    return chapters.find((c) => c.id === at.chapter)?.steps.find((s) => s.key === at.step) ?? null
  }, [at, chapters])
  const watchesLook = step?.doIt?.done === LOOK_TRIED
  const appearance = settings?.appearance

  // The Appearance step: the look it had when the step began, and the mark
  // once the person moves it. Off again when the step ends.
  const lookAtStart = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!watchesLook) return
    lookAtStart.current = appearance
    const root = document.documentElement
    return () => {
      lookAtStart.current = undefined
      delete root.dataset.tourTried
    }
    // Only when the step starts or ends: the look is read at its start.
  }, [watchesLook, at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!watchesLook || appearance === undefined || appearance === lookAtStart.current) return
    document.documentElement.dataset.tourTried = 'look'
  }, [watchesLook, appearance])

  // The look, tried and put back: the person's own look before the first
  // try in this chapter (null: nothing tried). Restored when the chapter
  // ends and when the tour closes.
  const lookBefore = useRef<Appearance | null>(null)
  const appearanceRef = useRef(appearance)
  useLayoutEffect(() => { appearanceRef.current = appearance })
  const putLookBack = useCallback(() => {
    const before = lookBefore.current
    lookBefore.current = null
    if (before !== null && appearanceRef.current !== before) updateSettingsRef.current?.({ appearance: before })
  }, [])
  const touring = run !== null
  const canTryLook = touring && settings !== undefined
  useEffect(() => {
    if (!canTryLook) return
    const tryLook = (radio: Element) => {
      const group = radio.closest(APPEARANCE_GROUP)
      const options = group ? [...group.querySelectorAll('[role="radio"]')] : []
      const key = APPEARANCE_KEYS[options.indexOf(radio)]
      if (!key) return
      if (lookBefore.current === null) lookBefore.current = appearanceRef.current ?? null
      updateSettingsRef.current?.({ appearance: key })
    }
    const onPress = (e: MouseEvent) => {
      const radio = e.target instanceof Element ? e.target.closest(`${APPEARANCE_GROUP} [role="radio"]`) : null
      if (!radio) return
      // The page's own control never hears it: its handler saves to the account.
      e.preventDefault()
      e.stopPropagation()
      tryLook(radio)
    }
    const onKey = (e: KeyboardEvent) => {
      const radio = e.target instanceof Element ? e.target.closest(`${APPEARANCE_GROUP} [role="radio"]`) : null
      if (!radio || !LOOK_KEYS.has(e.key)) return
      const options = [...(radio.closest(APPEARANCE_GROUP)?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])]
      const at = options.indexOf(radio as HTMLElement)
      const last = options.length - 1
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? last
        : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (at === last ? 0 : at + 1)
          : (at === 0 ? last : at - 1)
      e.preventDefault()
      e.stopPropagation()
      tryLook(options[next])
      options[next]?.focus()
    }
    document.addEventListener('click', onPress, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('click', onPress, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [canTryLook])
  // A new chapter, or the tour closing, puts the look back.
  const atChapter = at?.chapter ?? null
  useEffect(() => { putLookBack() }, [atChapter, putLookBack])
  useEffect(() => { if (!touring) putLookBack() }, [touring, putLookBack])
  useEffect(() => () => putLookBack(), [putLookBack])

  return (
    <TutorialContext.Provider value={controls}>
      {children}
      <Tutorial
        key={run?.n ?? -1}
        chapters={chapters}
        open={run !== null}
        startAt={run?.startAt ?? null}
        mode={TOUR_MODE}
        onChapter={onChapter}
        onStep={setAt}
        onPause={onPause}
        onFinish={onFinish}
      />
      {run !== null && step?.sample && <SamplePanel key={`${run.n}:${at?.chapter}:${at?.step}`} kind={step.sample} />}
    </TutorialContext.Provider>
  )
}

/** The Appearance choice, on Settings or in the account menu (SegmentedControl, in APPEARANCE_KEYS order). */
const APPEARANCE_GROUP = '[role="radiogroup"][aria-label="Appearance"]'
/** The keys SegmentedControl moves the choice with. */
const LOOK_KEYS = new Set(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'])
