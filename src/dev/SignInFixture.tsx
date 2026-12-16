import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { AuthContext, type AuthState } from '../auth/authContext'
import Login from '../auth/Login'
import MfaGate from '../auth/MfaGate'
import SetPassword from '../auth/SetPassword'
import PasswordNotice from '../auth/PasswordNotice'
import { api } from '../lib/api'
import { fixtureApi } from './fixtureApi'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'

/**
 * `/ui-signin?screen=login|code|enrol|set-password` (dev builds only,
 * App.tsx): the four sign-in screens rendered without a session -- `Login`, the two-step code prompt and enrolment (both inside
 * `MfaGate`, chosen by Supabase's own assurance level rather than a prop),
 * and `SetPassword`. `Login` needs nothing (it calls `supabase.auth` only
 * on submit); the other three read `useAuth()`, so this builds the same
 * `AuthContext` shape `ShellFixture.tsx` does, and monkeypatches the few
 * `supabase.auth.mfa` methods `MfaGate`/`MfaEnrollForm` call on mount --
 * `lib/supabase.ts` itself is never edited, only its exported client's
 * properties reassigned.
 */

let mfaInstalled = false
function installMfaFixture(): void {
  if (mfaInstalled) return
  mfaInstalled = true
  const mfa = supabase.auth.mfa as unknown as Record<string, unknown>
  mfa.listFactors = async () => ({ data: { all: [], totp: [] }, error: null })
  mfa.enroll = async () => ({
    data: {
      id: 'fx-factor-new',
      totp: {
        // A real-looking data: URI so the enrol screen's <img> has
        // something to paint -- `img-src 'self' data:` already permits it,
        // the same note MfaEnrollForm.tsx's own comment makes.
        qr_code: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIj48cmVjdCB3aWR0aD0iMTYwIiBoZWlnaHQ9IjE2MCIgZmlsbD0iI2ZmZiIvPjx0ZXh0IHg9IjgwIiB5PSI4NCIgZm9udC1zaXplPSIxMiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+Zml4dHVyZSBRUjwvdGV4dD48L3N2Zz4=',
        secret: 'FIXTURE2FASECRET',
      },
    },
    error: null,
  })
  mfa.unenroll = async () => ({ data: {}, error: null })
  mfa.challengeAndVerify = async () => ({ data: {}, error: null })
  // SetPassword sets the password through the sign-in service and then tells the API; both answer
  // here (`?told=fail` for the dropped-connection path), so the fixture never calls a real host.
  supabase.auth.updateUser = (async () => ({ data: { user: null }, error: null })) as unknown as typeof supabase.auth.updateUser
  api.passwordChanged = fixtureApi.passwordChanged!
  supabase.auth.refreshSession = (async () => ({ data: { session: null }, error: null })) as typeof supabase.auth.refreshSession
}

/**
 * A stand-in for Cloudflare's widget (`window.turnstile`, which
 * `Turnstile.tsx` uses as is when it is already there, so no script is
 * fetched): Cloudflare's normal widget box, 300 by 65, ticked, and a fixture
 * token handed over at once and again after every reset. Gallery only.
 * When `Turnstile.tsx` asks for the compact widget (under 300 px of room, a
 * 360 phone), it draws Cloudflare's compact size, 150 by 140, as the live
 * widget does (at 300 the stand-in would run 3 px past the Settings panel,
 * which the live widget never does).
 */
function installTurnstileFixture(): () => void {
  if (window.turnstile) return () => {}
  const callbacks = new Map<string, (token: string) => void>()
  let next = 0
  const solve = (id: string) => window.setTimeout(() => callbacks.get(id)?.('fixture-turnstile-token'), 0)
  window.turnstile = {
    render: (el, opts) => {
      const id = `fx-${++next}`
      const box = document.createElement('div')
      const compact = opts.size === 'compact'
      box.className =
        (compact
          ? 'flex h-[140px] w-[150px] flex-col items-start justify-center gap-2 '
          : 'flex h-[65px] w-[300px] max-w-full items-center gap-2.5 ') +
        'rounded-[6px] border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[0.8rem] text-[var(--ink)]'
      const tick = document.createElement('span')
      tick.className = 'font-extrabold text-[var(--accent)]'
      tick.textContent = '\u2713'
      const word = document.createElement('span')
      word.textContent = 'Success!'
      const cf = document.createElement('span')
      cf.className = `${compact ? '' : 'ml-auto '}text-[0.62rem] font-bold tracking-[0.06em] text-[var(--muted)] uppercase`
      cf.textContent = 'Cloudflare'
      box.append(tick, word, cf)
      el.replaceChildren(box)
      const callback = opts.callback
      if (typeof callback === 'function') callbacks.set(id, callback as (token: string) => void)
      solve(id)
      return id
    },
    reset: (id) => { if (id) solve(id) },
    remove: (id) => { if (id) callbacks.delete(id) },
  }
  const installed = window.turnstile
  return () => {
    if (window.turnstile === installed) delete window.turnstile
  }
}

/**
 * The stand-in goes in from an effect, not during render, and
 * comes out when the screen leaves, so a client-side move to `screen=login`
 * meets the real component. Its children draw only once it is in: a child's
 * effect runs before its parent's, and `Turnstile` would otherwise look for
 * `window.turnstile` first and fetch Cloudflare's script.
 */
function WithTurnstileStandIn({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const remove = installTurnstileFixture()
    // oxlint-disable-next-line react/set-state-in-effect -- draw the children only after the stand-in exists (see above)
    setReady(true)
    return remove
  }, [])
  return ready ? children : null
}

const BASE_STATE: AuthState = {
  session: {} as AuthState['session'],
  profile: null,
  loading: false,
  unprovisioned: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

function screenFromQuery(): 'login' | 'login-check-failed' | 'code' | 'enrol' | 'set-password' {
  const raw = new URLSearchParams(window.location.search).get('screen')
  return raw === 'code' || raw === 'enrol' || raw === 'set-password' || raw === 'login-check-failed' ? raw : 'login'
}

export default function SignInFixture() {
  installMfaFixture()
  const screen = screenFromQuery()

  let body: ReactNode
  if (screen === 'login') {
    // The first-impression sign-in as a person meets it: Cloudflare's check
    // drawn (the stand-in), so no shot shows the failed-check line.
    // `login-check-failed` is the page with no check at all.
    body = <WithTurnstileStandIn><Login /></WithTurnstileStandIn>
  } else if (screen === 'login-check-failed') {
    body = <Login />
  } else if (screen === 'code') {
    // MfaGate shows the code prompt when a verified factor already exists
    // (`aal.next === 'aal2'`) and the current level has not reached it yet.
    const state: AuthState = { ...BASE_STATE, aal: { current: 'aal1', next: 'aal2' } }
    body = (
      <AuthContext.Provider value={state}>
        <MfaGate />
      </AuthContext.Provider>
    )
  } else if (screen === 'enrol') {
    // No verified factor yet -- MfaGate's other branch, MfaEnrollForm.
    const state: AuthState = { ...BASE_STATE, aal: { current: 'aal1', next: 'aal1' } }
    body = (
      <AuthContext.Provider value={state}>
        <MfaGate />
      </AuthContext.Provider>
    )
  } else {
    const state: AuthState = {
      ...BASE_STATE,
      passwordRecovery: true,
      session: { user: { id: 'fx-set-password', email: 'new.user@example.com' } } as AuthState['session'],
    }
    body = (
      <AuthContext.Provider value={state}>
        <SetPassword />
      </AuthContext.Provider>
    )
  }

  return (
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        {body}
        {/* The standing toast SetPassword leaves, as the real tree mounts it (App.tsx). */}
        <PasswordNotice />
      </ToastProvider>
    </SettingsProvider>
  )
}
