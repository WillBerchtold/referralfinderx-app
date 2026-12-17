/**
 * The loading screen React shows, the same screen as the pre-React one in
 * index.html: both wear the `.boot` rules in src/styles/boot.css, so they
 * cannot drift apart.
 *
 * There are two waits, and to a user they are one wait:
 *
 *   1. Before the bundle mounts. index.html paints that one; React does not
 *      exist yet.
 *   2. After mounting, while the session is resolved and `api.me()` answers.
 *      That second call is the long one — the API sleeps after 15 minutes idle,
 *      so the first sign-in of the day pays a cold start.
 *
 * If the two looked different, the handover would read as a flash or a jump at
 * a moment the user is already wondering whether anything is happening. So this
 * reproduces the same logo, busy rule and copy. Editing one means editing both.
 *
 * Unlike the HTML version this can use a timer, and it escalates once more:
 * past the point where "waking up" stops being reassuring, it says what to do
 * instead of repeating itself.
 *
 * A BootScreen in the page's first React render counts its wait from the start
 * of the page (`performance.timeOrigin`), not from the moment React mounts it. The
 * HTML screen has been counting since the page began; on a slow load the
 * bundle can take longer than the first delay to arrive, and a count that
 * restarted at the handover would take the lines away and bring them back
 * five seconds later. Any BootScreen after that first render (even the first one to appear, when
 * another screen such as the leave-your-account prompt came before it) starts from its own mount.
 */
import { useEffect, useState } from 'react'
import { resolveContactEmail } from '../lib/contactEmail'
import { isFirstBoot, waitStart } from './bootClock'
import { APP_NAME } from '../lib/appName'
import { sitePath } from '../lib/site'

/** Seconds before each line appears. The first mirrors the CSS delay in boot.css. */
const WAKING_AFTER = 5
const STUCK_AFTER = 45

export default function BootScreen({ label = `Loading ${APP_NAME}` }: { label?: string }) {
  // The help line's address: VITE_CONTACT_EMAIL, or the placeholder (the same value index.html shows).
  const contactEmail = resolveContactEmail(import.meta.env.VITE_CONTACT_EMAIL)
  // Decided at the first render and kept. Only a BootScreen in the page's first React
  // render is "first": the app root claims it (ui/FirstBootClaim.tsx) once that render
  // has committed, so a StrictMode double render sees the same answer both times, and a
  // BootScreen that comes after another screen (the Stay choice, a route change) never
  // does.
  const [started] = useState(() => waitStart(isFirstBoot()))
  const [elapsed, setElapsed] = useState(() => Math.floor((Date.now() - started) / 1000))

  useEffect(() => {
    const tick = () => setElapsed(Math.floor((Date.now() - started) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [started])

  return (
    <div role="status" aria-live="polite" className="boot">
      <img className="boot__logo rfx-mark rfx-mark--on-dark" src={sitePath('/rfx-mark.svg')} alt="" />
      <img className="boot__logo rfx-mark rfx-mark--on-light" src={sitePath('/rfx-mark-on-light.svg')} alt="" />
      {/* The busy rule: the accent printing across a track, as the fax header line's does
          while it searches (boot.css); full and still under reduced motion. */}
      <div className="boot__ring" aria-hidden="true" />
      <p className="boot__title">{label}</p>

      {/* Reserved whether or not it is filled, so nothing moves when it appears. */}
      <p className="boot__sub">
        {elapsed >= STUCK_AFTER
          ? 'Still waiting on the server. It should arrive shortly — if this screen stays, reload the page.'
          : elapsed >= WAKING_AFTER
            ? 'The first visit of the day takes longer while the server wakes up. This can take up to a minute.'
            : ''}
      </p>
      {/* The way out, from the same moment as the line
          above (index.html shows it after the same delay). Reserved too. */}
      <p className="boot__help">
        {elapsed >= WAKING_AFTER && (
          <>
            Still not loading? Email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </>
        )}
      </p>
    </div>
  )
}
