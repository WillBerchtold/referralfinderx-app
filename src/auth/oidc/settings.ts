/**
 * An OpenID Connect build's sign-in settings, read from its environment: VITE_OIDC_ISSUER, VITE_OIDC_CLIENT_ID,
 * VITE_OIDC_SCOPE and, optionally, VITE_OIDC_BUTTON_LABEL. Plain functions, so the build (vite.plugins.ts) checks
 * them before anything is built.
 */
export interface OidcSettings {
  issuer: string
  clientId: string
  /** The scope for this API, e.g. `api://<application id>/access_as_user`. */
  apiScope: string
  buttonLabel: string
}

/** Microsoft's sign-in hosts (Entra ID worldwide, US Government, operated by 21Vianet). */
const MICROSOFT_HOSTS = new Set(['login.microsoftonline.com', 'login.microsoftonline.us', 'login.partner.microsoftonline.cn'])

/** The button's words: the build's own setting, else "Sign in with Microsoft" for Entra, else a plain line. */
export function buttonLabelFor(issuer: string, configured?: string): string {
  const own = (configured ?? '').trim()
  if (own) return own
  let host = ''
  try {
    host = new URL(issuer).hostname
  } catch {
    /* checked by settingsFrom */
  }
  return MICROSOFT_HOSTS.has(host) ? 'Sign in with Microsoft' : 'Sign in with your organization'
}

/**
 * The issuer as the identity system writes it. Microsoft writes the tenant id in small letters in every token and
 * discovery document, and the ID token's issuer is compared character for character, so a tenant id pasted in
 * capitals is written the same way (as the API does).
 */
export function normalIssuer(issuer: string): string {
  const trimmed = issuer.trim().replace(/\/+$/, '')
  const url = new URL(trimmed)
  if (!MICROSOFT_HOSTS.has(url.hostname)) return trimmed
  return `${url.protocol}//${url.hostname}${url.pathname.toLowerCase()}`.replace(/\/+$/, '')
}

/** The settings from a build's environment, or an Error saying which one is missing or wrong. */
export function settingsFrom(env: Record<string, string | undefined>): OidcSettings {
  const issuer = (env.VITE_OIDC_ISSUER ?? '').trim()
  const clientId = (env.VITE_OIDC_CLIENT_ID ?? '').trim()
  const apiScope = (env.VITE_OIDC_SCOPE ?? '').trim()
  if (!issuer || !clientId || !apiScope) {
    throw new Error('VITE_OIDC_ISSUER, VITE_OIDC_CLIENT_ID and VITE_OIDC_SCOPE must all be set for VITE_AUTH_PROVIDER=oidc')
  }
  const url = new URL(issuer)
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('VITE_OIDC_ISSUER must be https (http only for localhost)')
  }
  return { issuer: normalIssuer(issuer), clientId, apiScope, buttonLabel: buttonLabelFor(issuer, env.VITE_OIDC_BUTTON_LABEL) }
}
