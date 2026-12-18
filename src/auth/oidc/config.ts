/**
 * An OpenID Connect build's one sign-in client (oidc-client-ts), from the settings in ./settings.ts.
 *
 * The web app is a public client: the authorization code flow with PKCE, no secret. The client keeps what it holds
 * (the signed-in user's tokens, and each sign-in's state and PKCE verifier) in sessionStorage, never localStorage,
 * so it ends with the tab and is not shared with other tabs.
 */
import { UserManager, WebStorageStateStore, type INavigator, type UserManagerSettings } from 'oidc-client-ts'
import { settingsFrom, type OidcSettings } from './settings'

/** Where the identity system sends the browser back after a sign-in. Registered as a redirect address. */
export const CALLBACK_PATH = '/sign-in/callback'

/** The client's settings for one origin. Exported for the tests. */
export function clientSettings(s: OidcSettings, origin: string, storage: Storage): UserManagerSettings {
  const store = new WebStorageStateStore({ store: storage })
  return {
    authority: s.issuer,
    client_id: s.clientId,
    redirect_uri: `${origin}${CALLBACK_PATH}`,
    post_logout_redirect_uri: `${origin}/`,
    response_type: 'code',
    // openid for the sign-in itself, offline_access for a refresh token (a single-page app's lasts at most a day at
    // Microsoft), and this API's own scope, so the access token is one this API accepts.
    scope: `openid profile email offline_access ${s.apiScope}`,
    userStore: store,
    stateStore: store,
    automaticSilentRenew: true,
    // No hidden iframe to the issuer: the security headers allow no frames, and a refresh token renews instead.
    monitorSession: false,
    loadUserInfo: false,
    // The issuer's answer must name the issuer this build trusts (oidc-client-ts checks `iss` on the ID token).
    filterProtocolClaims: true,
  }
}

let manager: UserManager | null = null
let settings: OidcSettings | null = null
let testNavigator: INavigator | undefined

export function oidcSettings(): OidcSettings {
  const env = import.meta.env
  settings ??= settingsFrom({
    VITE_OIDC_ISSUER: env.VITE_OIDC_ISSUER,
    VITE_OIDC_CLIENT_ID: env.VITE_OIDC_CLIENT_ID,
    VITE_OIDC_SCOPE: env.VITE_OIDC_SCOPE,
    VITE_OIDC_BUTTON_LABEL: env.VITE_OIDC_BUTTON_LABEL,
  })
  return settings
}

/** The one client for this page. */
export function userManager(): UserManager {
  manager ??= new UserManager(clientSettings(oidcSettings(), window.location.origin, window.sessionStorage), testNavigator)
  return manager
}

/** A fresh random value for one sign-in's `nonce` (base64url, 32 bytes). */
export function freshNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Checks the ID token the token endpoint returned names this build's issuer and client. oidc-client-ts checks the
 * state, the PKCE exchange and the nonce, but not these; the API checks the access token in full on every request.
 * Throws when either is wrong.
 */
export function checkIdToken(claims: { iss?: unknown; aud?: unknown }, s: OidcSettings): void {
  if (claims.iss !== s.issuer) throw new Error('The ID token names another issuer.')
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!aud.includes(s.clientId)) throw new Error('The ID token was issued for another client.')
}

/** Tests only: start again with a fresh client, optionally one whose redirects go to `navigator`. */
export function resetOidcForTests(navigator?: INavigator): void {
  manager = null
  settings = null
  testNavigator = navigator
}
