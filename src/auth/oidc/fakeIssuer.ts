/**
 * A fake OpenID Connect issuer for the tests: discovery, an authorize step a test drives by hand, and a token
 * endpoint that checks the code, the redirect address and the PKCE verifier (S256), all answered from `fetch` in
 * memory. No network. Its ID tokens are shaped like real ones (the client decodes them; the API checks access tokens).
 *
 * Like Microsoft Entra, it keeps one browser session: every sign-in from it carries the same `sid` and the same
 * `auth_time` (single sign-on), until `signOutHere()` (its sign-out page). Only a sign-in with `prompt=login` sets a
 * new `auth_time`; a refresh keeps both.
 */
import type { INavigator, NavigateParams, NavigateResponse } from 'oidc-client-ts'

export const ISSUER = 'https://login.example.test/tenant-a/v2.0'
export const CLIENT_ID = 'rfx-web'
export const API_SCOPE = 'api://rfx-api/access_as_user'
export const ORIGIN = window.location.origin

const b64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const jwt = (claims: Record<string, unknown>) =>
  `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'k1' }))}.${b64url(JSON.stringify(claims))}.c2lnbmF0dXJl`

async function sha256url(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

interface Grant {
  challenge: string
  redirect: string
  nonce: string | null
  sid: string
  authTime: number
}

export class FakeIssuer {
  /** The last address the client sent the browser to (authorize or end-session). */
  lastRedirect: URL | null = null
  grants = new Map<string, Grant>()
  tokenCalls = 0
  /** Changes to the next ID token (a wrong issuer, audience or nonce). */
  idTokenChanges: Record<string, unknown> = {}
  /** The browser session at the issuer: null until someone signs in, and after its sign-out page. */
  session: { sid: string; authTime: number } | null = null
  /** The issuer's clock, in seconds (a test moves it). */
  now = Math.floor(Date.now() / 1000)
  private sessions = 0
  private refreshes = new Map<string, Grant>()

  navigator: INavigator = {
    prepare: async () => ({
      navigate: async (params: NavigateParams): Promise<NavigateResponse> => {
        this.lastRedirect = new URL(params.url)
        return new Promise<NavigateResponse>(() => {})
      },
      close: () => {},
    }),
    callback: async () => {},
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.href === `${ISSUER}/.well-known/openid-configuration`) {
      return json(200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        end_session_endpoint: `${ISSUER}/logout`,
        jwks_uri: `${ISSUER}/keys`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      })
    }
    if (url.href === `${ISSUER}/token` && init?.method === 'POST') {
      this.tokenCalls += 1
      const form = new URLSearchParams(String(init.body))
      if (form.get('grant_type') === 'refresh_token') {
        const kept = this.refreshes.get(form.get('refresh_token') ?? '')
        return kept && this.session ? json(200, this.tokens(kept)) : json(400, { error: 'invalid_grant' })
      }
      const grant = this.grants.get(form.get('code') ?? '')
      if (!grant || form.get('client_id') !== CLIENT_ID || form.get('redirect_uri') !== grant.redirect) {
        return json(400, { error: 'invalid_grant' })
      }
      if ((await sha256url(form.get('code_verifier') ?? '')) !== grant.challenge) {
        return json(400, { error: 'invalid_grant', error_description: 'PKCE' })
      }
      this.grants.delete(form.get('code') ?? '')
      return json(200, this.tokens(grant))
    }
    return json(404, { error: 'not_found' })
  }

  private tokens(grant: Grant) {
    const now = this.now
    const idClaims: Record<string, unknown> = {
      iss: ISSUER, aud: CLIENT_ID, sub: 'person-1', iat: now, exp: now + 3600, nonce: grant.nonce,
      sid: grant.sid, auth_time: grant.authTime, email: 'pat.master@eastside.example.org', ...this.idTokenChanges,
    }
    const refresh = `refresh-${this.refreshes.size + 1}`
    this.refreshes.set(refresh, { ...grant, nonce: null })
    return {
      access_token: jwt({
        iss: ISSUER, aud: 'rfx-api', sub: 'person-1', scp: 'access_as_user', iat: now, exp: now + 3600,
        sid: grant.sid, auth_time: grant.authTime,
      }),
      id_token: jwt(idClaims),
      refresh_token: refresh,
      token_type: 'Bearer',
      expires_in: 3600,
      scope: `openid profile email offline_access ${API_SCOPE}`,
    }
  }

  /** The issuer's sign-out page: the browser session ends; the next sign-in is a new one, with a new sid. */
  signOutHere(): void {
    this.session = null
  }

  /** The person picks themselves at the issuer: the callback address it sends the browser back to. */
  approve(changes: { state?: string; code?: string } = {}): string {
    const auth = this.lastRedirect
    if (!auth) throw new Error('no sign-in was started')
    const p = auth.searchParams
    const code = changes.code ?? `code-${this.grants.size + 1}`
    // No session: a real sign-in, a new sid. A session: single sign-on, unless the app asked to check again.
    if (!this.session) {
      this.sessions += 1
      this.session = { sid: `sid-${this.sessions}`, authTime: this.now }
    } else if (p.get('prompt') === 'login') {
      this.session = { ...this.session, authTime: this.now }
    }
    this.grants.set(code, {
      challenge: p.get('code_challenge') ?? '', redirect: p.get('redirect_uri') ?? '', nonce: p.get('nonce'),
      sid: this.session.sid, authTime: this.session.authTime,
    })
    const back = new URL(p.get('redirect_uri') ?? '')
    back.searchParams.set('code', code)
    back.searchParams.set('state', changes.state ?? p.get('state') ?? '')
    return back.href
  }
}
