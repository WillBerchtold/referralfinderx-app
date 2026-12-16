import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AuthApiError, type Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { api, ApiError, MFA_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from '../lib/api'
import { forgetSignedOutReason, noteSessionIdleMinutes, peekSignedOutReason } from './signedOutReason'
import type { CurrentUser } from '../lib/types'
import { clearCatalogCache } from '../lib/catalogCache'
import { SettingsContext } from '../lib/useSettings'
import { forgetPerUserBrowserData } from '../lib/signOutForget'
import { AuthContext, type AuthState } from './authContext'
import { captureAuthFragment, capturedLinkType, takeSetupToken } from './authFragment'
import { mustChangePassword } from './mustChangePassword'

/* How long a renewal is trusted to have fixed things. A second 401 inside
   this window means the fresh token was refused too, so the session is
   dead rather than merely stale. */
const RENEWAL_GRACE_MS = 30_000

/** How long Sign out waits for the API to hear it (POST /me/sign-out) before signing out here anyway. */
const SIGN_OUT_API_WAIT_MS = 3_000

// Re-exported (rather than updating every import) because a large number of
// importers -- several pages -- import `useAuth`, `ROLE_RANK` and `hasRole`
// from this file. The real definitions live in ./authAccess, which exports nothing but
// non-component values, satisfying fast refresh there.
// oxlint-disable-next-line react/only-export-components -- pass-through re-exports; real definitions live in ./authAccess, kept here so page importers keep working
export { hasRole, ROLE_RANK, useAuth } from './authAccess'

/** Belt-and-suspenders: read `type` straight off the redirect URL rather than
 *  relying only on the PASSWORD_RECOVERY event name, since Supabase's invite
 *  link (type=invite) isn't documented to fire that specific event the same
 *  way a recovery link (type=recovery) does. Both must gate entry the same way. */
function authRedirectType(): string {
  // An auth fragment is out of the address bar
  // before React (main.tsx); calling it here as well covers a provider mounted
  // without main.tsx (tests). The link's type comes from what was captured.
  captureAuthFragment()
  const captured = capturedLinkType()
  if (captured !== null) return captured
  return (
    new URLSearchParams(window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.search).get(
      'type',
    ) ?? ''
  )
}

/** Distinguishes "this token is gone for good" from a network blip. Read from
 *  the error code where the SDK supplies one and from the message otherwise, so
 *  the check survives the wording changing between releases. */
function isDeadSessionError(err: unknown): boolean {
  if (!(err instanceof AuthApiError)) return false
  const code = err.code ?? ''
  if (['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired'].includes(code)) {
    return true
  }
  return err.status === 400 && /refresh token/i.test(err.message)
}

/**
 * The sentence the API's `/me` answers 403 with while an organization's sign-in is held or after its case was
 * closed (the API's two fixed sentences for those cases), or null for any other 403.
 * Only these two are shown as sent: an unknown 403 text is never put on the screen.
 */
const SIGNIN_REFUSAL = /^ReferralFinderX is (?:closed|not open yet) for your organisation\./
function signinRefusalOf(detail: string): string | null {
  const d = (detail ?? '').trim()
  return SIGNIN_REFUSAL.test(d) ? d : null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<CurrentUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [unprovisioned, setUnprovisioned] = useState(false)
  const [signinRefusal, setSigninRefusal] = useState<string | null>(null)
  const [passwordRecovery, setPasswordRecovery] = useState(
    () => ['invite', 'recovery'].includes(authRedirectType()),
  )
  const [setupLinkError, setSetupLinkError] = useState<string | null>(null)
  const [aal, setAal] = useState<AuthState['aal']>(null)

  const settingsCtx = useContext(SettingsContext)
  // The auth listener below is set up once, so it reads the settings
  // context through a ref rather than the first render's copy.
  const settingsRef = useRef(settingsCtx)
  useEffect(() => {
    settingsRef.current = settingsCtx
  })
  const forgetThisPerson = () => forgetPerUserBrowserData(settingsRef.current?.update)

  const loadProfile = async () => {
    try {
      const me = await api.me()
      // This session's idle limit at the API, for the idle line if it ends.
      noteSessionIdleMinutes(me.session_idle_minutes)
      setProfile(me)
      setUnprovisioned(false)
      setSigninRefusal(null)
    } catch (err) {
      setProfile(null)
      // Only /me's 403 means "no account here". Everything else on this path is
      // a network or server problem and must not be reported as one -- /me is
      // deliberately reachable before the second factor precisely so this stays
      // unambiguous.
      setUnprovisioned(err instanceof ApiError && err.status === 403)
      // A held or closed organization's 403 carries the server's own
      // sentence, which Gate shows in place of "no account has been set up"; any other 403 keeps those words.
      setSigninRefusal(err instanceof ApiError && err.status === 403 ? signinRefusalOf(err.message) : null)

      // A 401 means the token itself was refused: expired beyond what the SDK
      // could refresh, or revoked server-side by "Sign out everywhere", by an
      // account being disabled, or by a break-glass factor reset.
      //
      // The SDK does not know any of that happened -- it still holds a session
      // in localStorage and hands it back on every getSession(). Without this,
      // Gate sees a session but no profile and sits on "Signing you in" for
      // ever, with no route to the login form and no reachable sign-out. That
      // is a lockout.
      //
      // Local scope on purpose: the server has already decided this session is
      // over, so there is nothing to revoke upstream. All this does is drop the
      // dead copy in this browser so the user lands on Login and can sign in
      // again -- which issues a token newer than the cutoff and works.
      if (err instanceof ApiError && err.status === 401) {
        try {
          await supabase.auth.signOut({ scope: 'local' })
        } catch {
          // If even that fails the next reload retries it; better than throwing
          // out of an auth-state callback.
        }
      }
    }
  }

  /** Read where this session stands on multi-factor. Never throws: a failure
   *  here must not take down sign-in, and the server refuses under-authenticated
   *  requests regardless of what this returns.
   *
   *  A failed read keeps the previous answer rather than reporting null, because
   *  null reads as "nothing is enrolled" everywhere downstream. A read that
   *  merely failed -- mid token refresh, say -- would otherwise send MfaGate to
   *  the enrollment form for an account that already has a verified factor, and
   *  every mount of that form would spend an enroll() that could only come back
   *  422 mfa_factor_name_conflict. */
  const refreshAal = async () => {
    try {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (error || !data) return
      setAal({ current: data.currentLevel ?? null, next: data.nextLevel ?? null })
    } catch {
      /* keep the last known reading; the next refresh corrects it */
    }
  }

  // True once the account's must_change_password flag says so -- set on
  // accounts an administrator creates/resets directly (Master Settings -> Users),
  // since those hand out a temporary password instead of an email link. The
  // server's app_metadata flag cannot be lifted from the browser.
  const needsForcedPasswordChange = (s: Session | null) => mustChangePassword(s?.user)

  /** Drop a session this browser can no longer use. Local scope because the
   *  server has already forgotten it -- there is nothing left to revoke, and a
   *  global call here would end the user's other sessions for no reason. */
  const clearDeadSession = async () => {
    clearCatalogCache()
    forgetThisPerson()
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch {
      /* the next load retries it */
    }
    setProfile(null)
    setUnprovisioned(false)
    setSigninRefusal(null)
    setAal(null)
  }

  /**
   * The stored session, or null when this browser is holding one the server has
   * already discarded.
   *
   * A refresh token dies whenever the session behind it is deleted -- a
   * global sign-out on another machine, an account disabled, a Master using
   * "sign out everywhere". Supabase answers the refresh with 400
   * refresh_token_not_found, but the SDK leaves the dead session in localStorage
   * and hands it straight back from every getSession(), so the tab re-presents
   * the same doomed token on every load: Gate sees a session, the API refuses
   * it, and the login form is never reached. Forcing the refresh here turns that
   * into one clean fall-through to Login.
   */
  const resolveStoredSession = async (): Promise<Session | null> => {
    const { data, error } = await supabase.auth.getSession()
    if (error) {
      if (isDeadSessionError(error)) await clearDeadSession()
      return null
    }
    const stored = data.session
    if (!stored) return null

    // Anything already expired, or close enough that the SDK would renew it
    // anyway, is renewed here instead -- so a dead token fails in front of us
    // rather than in a background retry.
    const expiresAtMs = (stored.expires_at ?? 0) * 1_000
    if (expiresAtMs > Date.now() + 60_000) return stored

    const { data: renewed, error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError) {
      if (isDeadSessionError(refreshError)) await clearDeadSession()
      return null
    }
    return renewed.session
  }

  useEffect(() => {
    const linkType = authRedirectType()

    // A setup link carries a one-time hashed token in the fragment, minted by
    // the API when it makes the link. It is exchanged here via verifyOtp,
    // which works regardless of the client's flow type -- Supabase's
    // action_link format could not be used, because its verify redirect
    // returns session tokens in the fragment and the PKCE-configured SDK
    // refuses that callback ("Auth session missing" at the set-password
    // screen was the visible symptom). The fragment left the address bar
    // before React mounted (authFragment.ts), so no
    // router location ever held it and nothing can write it back; the token
    // is taken from memory once.
    const setupToken = takeSetupToken()

    const boot = async () => {
      if (setupToken && (linkType === 'invite' || linkType === 'recovery')) {
        const { error } = await supabase.auth.verifyOtp({ type: linkType, token_hash: setupToken })
        if (error) {
          // One-time token refused: expired, or already used (a second click,
          // a link-previewing mail scanner). Nothing to retry client-side.
          setSetupLinkError('This setup link has expired or was already used. Ask a Master at your clinic for a new one.')
        }
        // On success verifyOtp saved the session and fired SIGNED_IN; the
        // listener below and the getSession() read both see it.
      }
      const live = await resolveStoredSession()
      setSession(live)
      if (needsForcedPasswordChange(live)) setPasswordRecovery(true)
      if (live) await Promise.all([loadProfile(), refreshAal()])
      setLoading(false)
    }
    void boot()

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (event === 'PASSWORD_RECOVERY' || needsForcedPasswordChange(newSession)) setPasswordRecovery(true)
      setSession(newSession)
      // A new sign-in in this tab drops any signed-out reason Login did not get to show, so a
      // later ordinary 401 still gets its one renewal (auth/signedOutReason.ts).
      if (event === 'SIGNED_IN') forgetSignedOutReason()
      // Signed out (here, in another tab, or by the server): nothing kept for
      // that account is read again.
      if (!newSession || event === 'SIGNED_OUT') clearCatalogCache()
      // A real sign-out (here, idle, in another tab, or by the server)
      // forgets this person's recent searches and clinic code. Not on a load
      // that simply has no session, which would drop a code typed at the code
      // box before signing in.
      if (event === 'SIGNED_OUT') forgetThisPerson()
      if (newSession) {
        // Both, because a token refresh re-fires this and the assurance level
        // rides on the token: reading only the profile would leave the gate
        // deciding on a stale value.
        await Promise.all([loadProfile(), refreshAal()])
      } else {
        setProfile(null)
        setUnprovisioned(false)
        setSigninRefusal(null)
        setAal(null)
      }
    })

    // Enforcement can be switched on while people are already signed in. Their
    // cached profile still says no second factor is needed, so Gate has no
    // reason to intervene, and every call they make starts coming back 403.
    // The first refusal re-reads the profile, which flips Gate to the enrolment
    // screen -- rather than leaving the user staring at "mfa_required" on
    // whatever page they happened to be on until their token next refreshes.
    const onMfaRequired = () => { void Promise.all([loadProfile(), refreshAal()]) }
    window.addEventListener(MFA_REQUIRED_EVENT, onMfaRequired)

    // A 401 means the API will not take this token, whatever the SDK still
    // believes about it. One renewal is worth trying, because a token can go
    // stale in the seconds around a refresh and the next call would have
    // succeeded anyway. A second refusal after that renewal is the server
    // saying the session is gone for good -- an expired refresh token, or a
    // revocation this browser cannot see, which is exactly what
    // sign-out-everywhere does. Then the session is dropped and Gate falls
    // through to Login, instead of the tab polling a door that will not open.
    //
    // A page's first requests go out together, so one
    // stale token comes back refused several times at once (api.ts raises one
    // event per refused request). Those refusals are one refusal: every event
    // that arrives while the renewal it started is still running joins that
    // renewal, and the grace counts from the moment the renewal finished, so
    // only a refusal of the renewed token reads as "refused again".
    let renewedAt = 0
    let renewing = false
    const onSessionExpired = () => {
      if (renewing) return
      // The server ended this session for a newer sign-in on another device of the same
      // kind (auth/signedOutReason.ts). A renewal keeps the same session, so it would only be refused again:
      // signed out here at once, and Login shows why.
      if (peekSignedOutReason() !== null) {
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
          const { data, error } = await supabase.auth.refreshSession()
          if (error || !data.session) await clearDeadSession()
        } finally {
          renewedAt = Date.now()
          renewing = false
        }
      })()
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)

    return () => {
      sub.subscription.unsubscribe()
      window.removeEventListener(MFA_REQUIRED_EVENT, onMfaRequired)
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired)
    }
    // Once per mount, like the boot it starts: every helper it calls reads
    // its own refs and setters, which are stable for the provider's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Sign out ends the sign-in on the server, not
   * only in this browser. The menu's Sign out and the idle sign-out both come
   * here.
   *
   * 1. The API is told first (POST /me/sign-out), while this browser still
   *    holds the token that proves who is asking. Its answer is not waited on
   *    for long and never matters: a network failure, an error or silence
   *    still ends in a signed-out browser.
   * 2. Then Supabase, with scope 'local': this session's refresh token is
   *    revoked (POST /logout?scope=local) and the local copy removed. Only
   *    this device: the computer and the phone are separate sign-ins
   *    (one computer and one phone at a time), and the server ends only the caller's
   *    session_id, so an idle sign-out on the computer leaves the phone
   *    signed in. (Signing out everywhere is a separate action.) The SDK
   *    removes the local copy even when the logout call fails, and a throw
   *    here is caught, so the browser is always signed out.
   *
   * The 401 paths above (clearDeadSession, loadProfile) stay 'local': there
   * the server has already ended the session and there is nothing left to
   * revoke.
   */
  const signOut = async () => {
    const stop = new AbortController()
    let timer = 0
    // Raced as well as aborted: the wait ends on time even if a fetch ignores its signal.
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
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch {
      /* the SDK has dropped what it could; the rest below still runs */
    }
    clearCatalogCache()
    forgetThisPerson()
    setProfile(null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        unprovisioned,
        signinRefusal,
        passwordRecovery,
        clearPasswordRecovery: () => setPasswordRecovery(false),
        setupLinkError,
        aal,
        refreshAal,
        signOut,
        refreshProfile: loadProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
