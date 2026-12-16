/**
 * The sign-in library's storage, without the person's email (ZAP rule 120001).
 *
 * supabase-js keeps the session in localStorage until sign-out. Its user object carries the email in plain
 * text (user.email, new_email, user_metadata.email, identities[].email and identity_data.email). This wrapper
 * over localStorage writes the same session with every email removed: any key named `email` or `new_email`,
 * and any string that looks like an address. The tokens, the expiry, the PKCE verifier and every other field
 * pass through unchanged, so sign-in persists across a reload and the token refresh works as before.
 *
 * - It uses the library's plain `storage` option, not the experimental `userStorage` (after a reload that one
 *   makes every read of `session.user.<field>` throw).
 * - It adds no key and sets no cookie (the app sets no cookies).
 * - The access token's JWT payload still holds the email claim, base64url-encoded inside a JSON value. The app
 *   reads it from there when it needs the sign-in identity (`emailFromAccessToken`, AccountTab's password check).
 * - A session stored before this change is cleaned the first time it is read.
 */

const EMAIL_KEYS = new Set(['email', 'new_email'])
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/

/** A copy of `value` with every email key and every address-like string removed. */
export function withoutEmails(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !(typeof item === 'string' && EMAIL_PATTERN.test(item)))
      .map(withoutEmails)
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      if (EMAIL_KEYS.has(key)) continue
      if (typeof item === 'string' && EMAIL_PATTERN.test(item)) continue
      out[key] = withoutEmails(item)
    }
    return out
  }
  return value
}

/** The stored text without emails, or the same text when it holds none (so other values stay byte for byte). */
function cleaned(text: string): string {
  if (!text.includes('@')) return text
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return text
  }
  if (!parsed || typeof parsed !== 'object') return text
  return JSON.stringify(withoutEmails(parsed))
}

function local(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export const emailFreeStorage = {
  getItem(key: string): string | null {
    const store = local()
    if (!store) return null
    try {
      const value = store.getItem(key)
      if (value === null) return null
      const clean = cleaned(value)
      if (clean !== value) store.setItem(key, clean)
      return clean
    } catch {
      return null
    }
  },
  setItem(key: string, value: string): void {
    const store = local()
    if (!store) return
    try {
      store.setItem(key, cleaned(value))
    } catch {
      // Storage full or blocked: the session lives in this page's memory only, as the library does itself.
    }
  },
  removeItem(key: string): void {
    const store = local()
    if (!store) return
    try {
      store.removeItem(key)
    } catch {
      // Blocked storage holds nothing to remove.
    }
  },
}

/** The `email` claim of an access token (a JWT), read locally with no network call; '' when absent. */
export function emailFromAccessToken(token: string | null | undefined): string {
  if (!token) return ''
  const part = token.split('.')[1]
  if (!part) return ''
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { email?: unknown }
    return typeof claims.email === 'string' ? claims.email : ''
  } catch {
    return ''
  }
}
