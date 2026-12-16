import { useEffect, useRef, useState } from 'react'
import SITE_KEY from './turnstileConfig'
import { markTurnstileScriptRan, turnstileScriptRan } from './turnstileScript'

/**
 * Cloudflare Turnstile widget for the sign-in form.
 *
 * **Inert unless `VITE_TURNSTILE_SITE_KEY` is set.** With no key the component
 * renders nothing and reports no token, and `Login` sends no captcha field.
 * That is deliberate: this is the
 * login path, the single most critical screen in the app, and a captcha that
 * fails closed on a misconfiguration locks every user out at once. The failure
 * mode is "no captcha", never "no login".
 *
 * Turnstile rather than hCaptcha because it needs no interaction in the normal
 * case, which matters for staff signing in at a desk between patients. Supabase
 * supports both -- whichever is chosen here has to match the provider selected
 * in Authentication -> Attack Protection.
 *
 * A token is single-use and expires (~5 minutes). The widget is reset after
 * every submit so a second attempt after a wrong password gets a fresh one;
 * without that, retrying a failed sign-in fails again on a spent token and
 * looks like the password is wrong twice.
 */
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const SCRIPT_ID = 'cf-turnstile-script'

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/** Our own script element is taken out again when the last widget goes;
 *  only once it has loaded, so a remount mid-load does not fetch it twice. */
let mounted = 0
function removeScript() {
  if (turnstileScriptRan()) document.getElementById(SCRIPT_ID)?.remove()
}

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve()
    const existing = document.getElementById(SCRIPT_ID)
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('failed to load')))
      return
    }
    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.src = SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      markTurnstileScriptRan()
      resolve()
    }
    script.onerror = () => reject(new Error('failed to load'))
    document.head.appendChild(script)
  })
}

interface Props {
  onToken: (token: string | null) => void
  /** Incremented by the parent after a submit, to force a fresh token. */
  resetSignal: number
  /**
   * What the person can still do when the check fails to load, in the
   * caller's words: "You can still sign in." on the sign-in page, "You can
   * still change your password." on the account form.
   */
  stillCan: string
  /**
   * Where the "didn't load" line sits. Centered under the widget on the
   * sign-in pages; `start` on a form whose fields and button sit at the left
   * (the account form), so the line reads as part of the form.
   */
  align?: 'center' | 'start'
}

/* Turnstile's normal widget draws at a fixed 300 px; its compact one at 150.
   Below 300 px of room (a 360 phone's account form, a phone at 125 % text)
   the compact one is asked for, so the widget never runs past its box. The
   size is read once, when the widget is drawn: redrawing it on a resize
   would throw away a token the person has already earned. */
const NORMAL_WIDTH_PX = 300

export default function Turnstile({ onToken, resetSignal, stillCan, align = 'center' }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  const [failed, setFailed] = useState(false)

  // Held in a ref so re-rendering the parent doesn't tear down and re-render
  // the widget, which would drop a token the user has already earned.
  const onTokenRef = useRef(onToken)
  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!SITE_KEY) return
    let cancelled = false
    mounted += 1

    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return
        const room = boxRef.current?.clientWidth ?? 0
        const narrow = room > 0 && room < NORMAL_WIDTH_PX
        widgetId.current = window.turnstile.render(containerRef.current, {
          ...(narrow ? { size: 'compact' } : {}),
          sitekey: SITE_KEY,
          callback: (token: string) => {
            // A retry that got through: the widget shows again, the line goes.
            setFailed(false)
            onTokenRef.current(token)
          },
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => {
            // Cloudflare unreachable, or the key is wrong for this domain.
            // Report no token and let the form decide -- see Login.
            setFailed(true)
            onTokenRef.current(null)
          },
          theme: 'auto',
        })
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true)
          onTokenRef.current(null)
        }
      })

    return () => {
      cancelled = true
      if (widgetId.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetId.current)
        } catch {
          /* already gone */
        }
        widgetId.current = null
      }
      mounted -= 1
      if (mounted === 0) removeScript()
    }
  }, [])

  useEffect(() => {
    if (resetSignal === 0 || !widgetId.current || !window.turnstile) return
    window.turnstile.reset(widgetId.current)
    onTokenRef.current(null)
  }, [resetSignal])

  if (!SITE_KEY) return null

  /* Framing (the sign-in card, Settings > Account): the widget centered in
     the form's column, and the fallback line in the 13 muted hint.
     The box takes its column's width on one shrinkable track and never asks
     for the widget's: that width is the room measured above. At 300 px of
     room or more the normal widget is drawn; with less (a 360 phone, where
     the account form has about 280 inside, or 125 % text) the compact one,
     so the widget never runs past its box. The script and its origin are
     the same either way. When the check fails, only our line
     shows: Cloudflare's own failed widget ("Unable to connect") is hidden, so
     the failure is said once, with what the person can still do. */
  return (
    <div ref={boxRef} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] justify-items-center gap-1.5">
      <div ref={containerRef} hidden={failed} />
      {failed && (
        <p role="status" className={`hint ${align === 'start' ? 'justify-self-start text-start [text-wrap:pretty]' : 'text-center [text-wrap:balance]'}`}>
          The security check didn't load. {stillCan}
        </p>
      )}
    </div>
  )
}
