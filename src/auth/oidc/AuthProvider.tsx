/**
 * The signed-in state for an OpenID Connect build (the Supabase build's is src/auth/AuthProvider.tsx, which this
 * file replaces at build time; vite.plugins.ts, signInChoice). The clinic's own identity system signs the person in;
 * this provider holds the result (oidc-client-ts, in this tab's sessionStorage), reads the account from the API, and
 * offers the same AuthState as the Supabase build, so the rest of the app does not know which is in use.
 *
 * - No passwords and no authenticator here: the identity system does both, so `passwordRecovery` is always false and
 *   the assurance level always reads as met. The API still decides (`/me`'s `mfa_required` is false in this mode).
 * - The callback (`/sign-in/callback?code=…&state=…`) is finished here, before anything else: oidc-client-ts checks the
 *   state against the one this tab stored, the PKCE verifier and the ID token's issuer, audience and nonce. A sign-in
 *   that started from a setup link carries the link's code in that stored state (never sent to the identity system),
 *   and it is used once, here, at the API.
 */
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { User } from 'oidc-client-ts'
import { api, ApiError, SESSION_EXPIRED_EVENT } from '../../lib/api'
import { forgetSignedOutReason, noteSessionIdleMinutes, peekSignedOutReason } from '../signedOutReason'
import type { CurrentUser } from '../../lib/types'
import { clearCatalogCache } from '../../lib/catalogCache'
import { SettingsContext } from '../../lib/useSettings'
import { forgetPerUserBrowserData } from '../../lib/signOutForget'
import { AuthContext } from '../authContext'
import { CALLBACK_PATH, userManager } from './config'
import { currentUser } from './session'
import { finishSignIn, lastSignInWasFresh, setAsideForSetupLink, NOT_CONNECTED, signinRefusalOf, STILL_ENDED } from './signIn'
import { forgetFreshSignIn, sessionHasEnded, wantsFreshSignIn } from '../freshSignIn'

// oxlint-disable-next-line react/only-export-components -- pass-through re-exports, as the Supabase build's file has
export { hasRole, ROLE_RANK, useAuth } from '../authAccess'

const RENEWAL_GRACE_MS = 30_000
const SIGN_OUT_API_WAIT_MS = 3_000


/**
 * The signed-in user in the shape the rest of the app reads (`session.user.id`, `last_sign_in_at`,
 * `access_token`). Only those fields exist; nothing else of Supabase's session is used outside the sign-in code.
 */
function sessionOf(user: User | null): Session | null {
  if (!user) return null
  const started = typeof user.profile.auth_time === 'number' ? user.profile.auth_time : user.profile.iat
  return {
    access_token: user.access_token,
    expires_at: user.expires_at,
    user: {
      id: user.profile.sub,
      last_sign_in_at: typeof started === 'number' ? new Date(started * 1000).toISOString() : undefined,
    },
    // Only the fields the app reads; Supabase's Session type requires many this sign-in does not have.
  } as unknown as Session
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<CurrentUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [unprovisioned, setUnprovisioned] = useState(false)
  const [signinRefusal, setSigninRefusal] = useState<string | null>(null)
  const [setupLinkError, setSetupLinkError] = useState<string | null>(null)

  const settingsCtx = useContext(SettingsContext)
  const settingsRef = useRef(settingsCtx)
  useEffect(() => {
    settingsRef.current = settingsCtx
  })
  const forgetThisPerson = () => forgetPerUserBrowserData(settingsRef.current?.update)

  const loadProfile = async () => {
    try {
      const me = await api.me()
      forgetFreshSignIn()
      noteSessionIdleMinutes(me.session_idle_minutes)
      setProfile(me)
      setUnprovisioned(false)
      setSigninRefusal(null)
    } catch (err) {
      setProfile(null)
      setUnprovisioned(err instanceof ApiError && err.status === 403)
      setSigninRefusal(err instanceof ApiError && err.status === 403 ? (signinRefusalOf(err.message) ?? NOT_CONNECTED) : null)
      // The API refused the token itself: this tab's copy is dead, so drop it and show the sign-in page. Refused
      // as an ended session right after a fresh sign-in: say so, once (the next sign-in still asks afresh).
      if (err instanceof ApiError && err.status === 401) {
        if (wantsFreshSignIn() && lastSignInWasFresh()) setSetupLinkError(STILL_ENDED)
        await userManager().removeUser().catch(() => {})
      }
    }
  }

  const clearDeadSession = async () => {
    clearCatalogCache()
    forgetThisPerson()
    await userManager().removeUser().catch(() => {})
    setProfile(null)
    setUnprovisioned(false)
    setSigninRefusal(null)
  }

  useEffect(() => {
    const mgr = userManager()
    let live = true
    // While the boot runs (a callback being finished, a setup link being used) it reads the account itself, once
    // the link is in place; the client's own "signed in" event in that time would ask too early.
    let booting = true

    const boot = async () => {
      if (window.location.pathname === CALLBACK_PATH) {
        const { error } = await finishSignIn()
        if (error) setSetupLinkError(error)
      }
      await setAsideForSetupLink()
      const user = await currentUser()
      if (!live) return
      setSession(sessionOf(user))
      if (user) await loadProfile()
      booting = false
      setLoading(false)
    }
    void boot()

    const onLoaded = (user: User) => {
      if (booting) return
      forgetSignedOutReason()
      setSession(sessionOf(user))
      void loadProfile()
    }
    const onUnloaded = () => {
      setSession(null)
      clearCatalogCache()
      forgetThisPerson()
      setProfile(null)
      setUnprovisioned(false)
      setSigninRefusal(null)
    }
    // A renewal the identity system refused: the sign-in there has ended (disabled, signed out, a day passed).
    const onRenewFailed = () => {
      void clearDeadSession()
    }
    mgr.events.addUserLoaded(onLoaded)
    mgr.events.addUserUnloaded(onUnloaded)
    mgr.events.addSilentRenewError(onRenewFailed)

    let renewedAt = 0
    let renewing = false
    const onSessionExpired = () => {
      if (renewing) return
      // An ended session: a renewal keeps the same session, so it could only be refused again.
      if (peekSignedOutReason() !== null || sessionHasEnded()) {
        void clearDeadSession()
        return
      }
      void (async () => {
        if (Date.now() - renewedAt < RENEWAL_GRACE_MS) {
          await clearDeadSession()
          return
        }
        renewing = true
        try {
          await mgr.signinSilent()
        } catch {
          await clearDeadSession()
        } finally {
          renewedAt = Date.now()
          renewing = false
        }
      })()
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)

    return () => {
      live = false
      mgr.events.removeUserLoaded(onLoaded)
      mgr.events.removeUserUnloaded(onUnloaded)
      mgr.events.removeSilentRenewError(onRenewFailed)
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Sign out: the API first (POST /me/sign-out, not waited on for long), then this tab's copy, then the identity
   * system's own sign-out page, so the next person at a shared computer is asked to sign in again there too. That page
   * sends the browser back to this app's home page.
   */
  const signOut = async () => {
    const stop = new AbortController()
    let timer = 0
    const gaveUp = new Promise<void>((resolve) => {
      timer = window.setTimeout(() => {
        stop.abort()
        resolve()
      }, SIGN_OUT_API_WAIT_MS)
    })
    try {
      await Promise.race([api.signOutHere(stop.signal), gaveUp])
    } catch {
      /* the API could not be told; the sign-out here still happens */
    } finally {
      window.clearTimeout(timer)
    }
    clearCatalogCache()
    forgetThisPerson()
    setProfile(null)
    const mgr = userManager()
    try {
      await mgr.signoutRedirect()
    } catch {
      // The identity system's sign-out page could not be reached: this tab is signed out all the same.
      await mgr.removeUser().catch(() => {})
      setSession(null)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        unprovisioned,
        signinRefusal,
        passwordRecovery: false,
        clearPasswordRecovery: () => {},
        setupLinkError,
        aal: { current: 'aal2', next: 'aal2' },
        refreshAal: async () => {},
        signOut,
        refreshProfile: loadProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
