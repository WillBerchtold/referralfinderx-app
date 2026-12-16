/**
 * Auth material that arrives in the address
 * fragment leaves the address bar here, before React, the router or either
 * Supabase client exist (`captureAuthFragment.ts` is imported by `main.tsx`
 * straight after the card capture). No router ever records a location that
 * holds it, so `CodePrefix`'s redirect (which copies `location.hash`) and
 * "Copy this search" can never put it back.
 *
 * Two shapes are taken:
 *
 * - The setup link, `#setup_token=<hash>&type=invite|recovery`
 *   (made by the API). The token is kept in this module's
 *   memory only, never storage or a log, until `AuthProvider` takes it
 *   once and exchanges it with `verifyOtp`.
 * - An implicit-grant fragment, `#access_token=…&refresh_token=…` (a default
 *   Supabase action link). The clients run PKCE, so the SDK refuses these and
 *   would leave live tokens in the address bar and history. They are dropped
 *   unread: nothing here signs anyone in from them.
 *
 * Any other fragment (for example a `#card=` link) is left alone.
 */

/** Keys that make a fragment an auth fragment. */
const AUTH_KEYS = ['setup_token', 'token_hash', 'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token']

/**
 * A mail program or link wrapper can percent-encode the `=` (`#setup_token%3D…`).
 * `URLSearchParams` then finds no key, so the fragment would stay; such a
 * fragment is still wiped (and its token treated as unreadable).
 */
const ENCODED_AUTH_KEY = new RegExp(`(?:^|&|%26)(?:${AUTH_KEYS.join('|')})%3[dD]`)

let setupToken: string | null = null
/** The link's `type` (not secret): read by the provider's first render to open the set-password screen. */
let linkType: string | null = null

/**
 * Reads an auth fragment and replaces the current history entry with the
 * same path and query and no fragment. The only entry that ever held it is
 * rewritten in place, so Back never returns to it. Synchronous, so it always
 * runs before any await. Safe to call more than once.
 */
export function captureAuthFragment(): void {
  if (typeof window === 'undefined') return
  const hash = window.location.hash
  if (!hash.startsWith('#')) return
  const raw = hash.slice(1)
  const params = new URLSearchParams(raw)
  const plain = AUTH_KEYS.some((k) => params.has(k))
  if (!plain && !ENCODED_AUTH_KEY.test(raw)) return
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  if (!plain) return
  const token = params.get('setup_token')
  if (token) {
    setupToken = token
    linkType = params.get('type') ?? ''
  } else if (params.has('type')) {
    linkType = params.get('type')
  }
}

/** The captured link's `type`, or null when no auth fragment was captured (or it was already taken). */
export function capturedLinkType(): string | null {
  return linkType
}

/**
 * Hands the captured setup token over once, then forgets it and the link's
 * type, so a later mount in the same document never acts on a spent link.
 */
export function takeSetupToken(): string | null {
  const token = setupToken
  setupToken = null
  linkType = null
  return token
}

/** Tests only: forget anything captured by an earlier test. */
export function resetAuthFragmentForTests(): void {
  setupToken = null
  linkType = null
}
