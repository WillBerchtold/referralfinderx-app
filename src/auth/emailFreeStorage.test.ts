import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emailFreeStorage, emailFromAccessToken, withoutEmails } from './emailFreeStorage'

// ZAP rule 120001: the sign-in library keeps its session in
// localStorage, and the session's user object carries the person's email in plain text. The storage wrapper writes
// the same session with every email removed; the tokens, the PKCE verifier and everything else pass through.
// Fictional names and hosts only.

const b64url = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/

/** ZAP 120001 reads the raw value and a base64 decode of the whole value. Neither may match. */
function zapWouldMatch(value: string): boolean {
  if (value.includes('@') || EMAIL.test(value)) return true
  try { return EMAIL.test(atob(value)) } catch { return false }
}

function accessToken(claims: Record<string, unknown>) {
  return `${b64url({ alg: 'ES256', typ: 'JWT' })}.${b64url(claims)}.sig`
}

function fullSession() {
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: accessToken({ sub: 'u-1', email: 'dana.reyes@example.org', exp: now + 3600 }),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'r-abc',
    user: {
      id: 'u-1',
      aud: 'authenticated',
      email: 'dana.reyes@example.org',
      new_email: 'dana.new@example.org',
      phone: '',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { email: 'dana.reyes@example.org', email_verified: true, must_change_password: false },
      identities: [{
        id: 'i-1', user_id: 'u-1', provider: 'email', email: 'dana.reyes@example.org',
        identity_data: { email: 'dana.reyes@example.org', sub: 'u-1', email_verified: true },
      }],
      // A field the library may add later, holding an address under another name.
      contact_hint: 'Reach me at dana.alt@example.org',
      factors: [{ id: 'f1', factor_type: 'totp', status: 'verified', friendly_name: 'Phone' }],
      last_sign_in_at: '2026-10-22T09:00:00Z',
    },
  }
}

beforeEach(() => { localStorage.clear() })
afterEach(() => { localStorage.clear(); vi.restoreAllMocks() })

describe('emailFreeStorage.setItem', () => {
  it('writes the session with no email anywhere, as ZAP 120001 reads it', () => {
    emailFreeStorage.setItem('sb-x-auth-token', JSON.stringify(fullSession()))
    const stored = localStorage.getItem('sb-x-auth-token')!
    expect(zapWouldMatch(stored)).toBe(false)
    const parsed = JSON.parse(stored)
    expect(parsed.user.email).toBeUndefined()
    expect(parsed.user.new_email).toBeUndefined()
    expect(parsed.user.user_metadata.email).toBeUndefined()
    expect(parsed.user.identities[0].email).toBeUndefined()
    expect(parsed.user.identities[0].identity_data.email).toBeUndefined()
    expect(parsed.user.contact_hint).toBeUndefined()
  })

  it('keeps the tokens, the expiry and every other user field exactly', () => {
    const s = fullSession()
    emailFreeStorage.setItem('sb-x-auth-token', JSON.stringify(s))
    const parsed = JSON.parse(localStorage.getItem('sb-x-auth-token')!)
    expect(parsed.access_token).toBe(s.access_token)
    expect(parsed.refresh_token).toBe(s.refresh_token)
    expect(parsed.expires_at).toBe(s.expires_at)
    expect(parsed.token_type).toBe('bearer')
    expect(parsed.user.id).toBe('u-1')
    expect(parsed.user.last_sign_in_at).toBe('2026-10-22T09:00:00Z')
    expect(parsed.user.factors).toEqual(s.user.factors)
    expect(parsed.user.app_metadata).toEqual(s.user.app_metadata)
    expect(parsed.user.user_metadata).toEqual({ email_verified: true, must_change_password: false })
    expect(parsed.user.identities[0].identity_data).toEqual({ sub: 'u-1', email_verified: true })
  })

  it('writes a session nested under currentSession the same way', () => {
    emailFreeStorage.setItem('k', JSON.stringify({ currentSession: fullSession(), expiresAt: 1 }))
    expect(zapWouldMatch(localStorage.getItem('k')!)).toBe(false)
  })

  it('passes the PKCE verifier and any value without an email through byte for byte', () => {
    const verifier = JSON.stringify('a1b2c3d4e5/PASSWORD_RECOVERY')
    emailFreeStorage.setItem('sb-x-auth-token-code-verifier', verifier)
    expect(localStorage.getItem('sb-x-auth-token-code-verifier')).toBe(verifier)
    const odd = '{"a": 1,  "b":[ 2 ]}'
    emailFreeStorage.setItem('k2', odd)
    expect(localStorage.getItem('k2')).toBe(odd)
    emailFreeStorage.setItem('k3', 'not json')
    expect(localStorage.getItem('k3')).toBe('not json')
  })

  it('adds no key of its own', () => {
    emailFreeStorage.setItem('sb-x-auth-token', JSON.stringify(fullSession()))
    expect(Object.keys(localStorage)).toEqual(['sb-x-auth-token'])
  })
})

describe('emailFreeStorage.getItem and removeItem', () => {
  it('a session stored before this change is read back without its email, and rewritten so', () => {
    localStorage.setItem('sb-x-auth-token', JSON.stringify(fullSession()))
    const read = emailFreeStorage.getItem('sb-x-auth-token')!
    expect(zapWouldMatch(read)).toBe(false)
    expect(JSON.parse(read).access_token).toMatch(/^[\w-]+\.[\w-]+\.sig$/)
    expect(zapWouldMatch(localStorage.getItem('sb-x-auth-token')!)).toBe(false)
  })

  it('reads an email-free value unchanged, and a missing key as null', () => {
    localStorage.setItem('k', '{"x":1}')
    expect(emailFreeStorage.getItem('k')).toBe('{"x":1}')
    expect(emailFreeStorage.getItem('missing')).toBeNull()
  })

  it('removes a key', () => {
    localStorage.setItem('k', '1')
    emailFreeStorage.removeItem('k')
    expect(localStorage.getItem('k')).toBeNull()
  })

  it('works with no localStorage (blocked site data): nothing thrown, nothing kept', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => emailFreeStorage.setItem('k', '{}')).not.toThrow()
    expect(emailFreeStorage.getItem('k')).toBeNull()
  })
})

describe('withoutEmails', () => {
  it('drops email strings inside arrays too', () => {
    expect(withoutEmails({ user: { list: ['a', 'b@example.com', 'd'] } })).toEqual({ user: { list: ['a', 'd'] } })
  })
})

describe('emailFromAccessToken', () => {
  it('reads the email claim from the token, with no network call', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    expect(emailFromAccessToken(accessToken({ sub: 'u', email: 'dana.reyes@example.org' }))).toBe('dana.reyes@example.org')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('reads non-ASCII claims (base64url, UTF-8)', () => {
    const payload = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ email: 'josé@clínica.example' }))))
      .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
    expect(emailFromAccessToken(`h.${payload}.s`)).toBe('josé@clínica.example')
  })

  it('answers empty for a missing, malformed or email-less token', () => {
    expect(emailFromAccessToken(undefined)).toBe('')
    expect(emailFromAccessToken('')).toBe('')
    expect(emailFromAccessToken('not-a-jwt')).toBe('')
    expect(emailFromAccessToken('a.!!!.c')).toBe('')
    expect(emailFromAccessToken(accessToken({ sub: 'u' }))).toBe('')
  })
})
