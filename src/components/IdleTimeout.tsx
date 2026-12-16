import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../auth/AuthProvider'
import { useSettings } from '../lib/SettingsProvider'
import { IDLE_TIMEOUT_CHOICES, IDLE_WARNING_SECONDS } from '../lib/themes'
import Button from '../ui/Button'
import Icon from '../ui/Icon'

/**
 * Signs the session out after a period of no interaction, with a warning first.
 *
 * The API ends a clinic sign-in after 60 minutes
 * untouched or 12 hours however busy, and refuses the next call with the
 * reason. This timer is the friendly half of that rule: it warns for a minute
 * and signs out cleanly (the same `signOut` as the menu's Sign out, which tells
 * the API too), so a person is not met by a refusal on their next click. Its
 * longest choice is the server's 60 minutes; the shorter ones are for a
 * workstation other people can reach.
 *
 * It is not the security boundary -- anyone who controls the browser can stop
 * the timer. The server's limit is.
 *
 * Two implementation points worth keeping:
 *
 * - Activity is recorded in a ref, not state. Writing state on every keystroke
 *   and scroll would re-render the whole authenticated tree continuously.
 * - The countdown warns before acting. Dropping someone straight to the login
 *   screen mid-task destroys whatever they had typed and reads as a crash.
 */
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

/** The server's daily limit (12 hours): no idle limit from `/me` can sensibly be longer. */
const SERVER_MAX_AGE_MINUTES = 12 * 60

/** The standard server idle limit, which is also the longest choice a person can make (lib/themes.ts). */
const STANDARD_IDLE_MINUTES = Math.max(...IDLE_TIMEOUT_CHOICES)

/**
 * The minutes this timer waits. The API sends this session's own idle limit on `/me` (`session_idle_minutes`,
 * normally the standard 60). Only a limit longer than the standard changes anything: then the timer waits the longer of the
 * person's choice and the server's. The standard 60, an absent field (an older API) or a value that makes no sense
 * leave the person's choice as it was, so a shorter choice for a shared workstation still holds.
 */
function idleMinutesFor(choice: number, serverMinutes: unknown): number {
  if (typeof serverMinutes !== 'number' || !Number.isFinite(serverMinutes)) return choice
  if (serverMinutes <= STANDARD_IDLE_MINUTES || serverMinutes > SERVER_MAX_AGE_MINUTES) return choice
  return choice > 0 ? Math.max(choice, serverMinutes) : choice
}

export default function IdleTimeout() {
  const { session, signOut, profile } = useAuth()
  const { idleTimeoutMinutes: chosen } = useSettings()
  const idleTimeoutMinutes = idleMinutesFor(chosen, profile?.session_idle_minutes)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)

  const lastActivity = useRef(0)
  const signedOut = useRef(false)

  // AuthProvider builds its context value inline, so `signOut` has a new
  // identity on every one of its renders. Depending on it directly would tear
  // down and restart the interval each time -- and since the effect stamps
  // `lastActivity` on entry, that would silently reset the idle clock and the
  // timeout could never elapse. The ref keeps the effect's dependencies down to
  // the two values that genuinely change it.
  const signOutRef = useRef(signOut)
  useEffect(() => {
    signOutRef.current = signOut
  }, [signOut])

  const enabled = Boolean(session) && idleTimeoutMinutes > 0
  const limitMs = idleTimeoutMinutes * 60_000

  const markActive = useCallback(() => {
    lastActivity.current = Date.now()
  }, [])

  const staySignedIn = () => {
    markActive()
    setSecondsLeft(null)
  }

  useEffect(() => {
    if (!enabled) {
      return
    }

    signedOut.current = false
    lastActivity.current = Date.now()

    // `passive` because none of these ever call preventDefault, and a
    // non-passive wheel listener on document blocks scroll compositing.
    for (const event of ACTIVITY_EVENTS) {
      document.addEventListener(event, markActive, { passive: true })
    }
    // Returning to the tab is activity; leaving it is not. Without this, a
    // laptop closed on a signed-in session wakes to a modal it can't explain.
    const onVisible = () => {
      if (document.visibilityState === 'visible') markActive()
    }
    document.addEventListener('visibilitychange', onVisible)

    const tick = window.setInterval(() => {
      const idleMs = Date.now() - lastActivity.current
      const remainingMs = limitMs - idleMs

      if (remainingMs <= 0) {
        if (signedOut.current) return
        signedOut.current = true
        setSecondsLeft(null)
        void signOutRef.current()
        return
      }

      const warnMs = IDLE_WARNING_SECONDS * 1_000
      setSecondsLeft(remainingMs <= warnMs ? Math.ceil(remainingMs / 1_000) : null)
    }, 1_000)

    return () => {
      for (const event of ACTIVITY_EVENTS) document.removeEventListener(event, markActive)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(tick)
    }
  }, [enabled, limitMs, markActive])

  if (!enabled || secondsLeft === null) return null

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[var(--backdrop)]" aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-title"
        aria-describedby="idle-body"
        className="relative w-full max-w-sm rounded-[var(--r-s)] bg-[var(--surface)]
          border border-[var(--line)] shadow-[var(--shadow-l)] p-[var(--panel-pad)]"
      >
        <div className="flex items-start gap-3">
          <span className="shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-[var(--r-xs)]
            bg-[var(--warn-soft)] text-[var(--warn)]">
            <Icon name="clock" />
          </span>
          <div className="min-w-0">
            <h2 id="idle-title" className="text-[length:var(--fs-14)] font-semibold text-[var(--ink)]">
              Still there?
            </h2>
            {/* aria-live so the countdown is announced as it changes rather
                than only when the dialog first appears. */}
            <p id="idle-body" className="mt-1.5 text-[length:var(--fs-14)] text-[var(--muted)]">
              You'll be signed out in{' '}
              <span role="timer" aria-live="assertive" className="numeric font-medium text-[var(--ink)]">
                {secondsLeft}s
              </span>{' '}
              because this screen has been idle.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-4">
          <Button variant="ghost" size="sm" onClick={() => void signOutRef.current()}>Sign out now</Button>
          {/* autoFocus so pressing Enter or Space on a woken machine is the
              safe action, not the destructive one. */}
          <Button variant="primary" size="sm" autoFocus onClick={staySignedIn}>
            Stay signed in
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
