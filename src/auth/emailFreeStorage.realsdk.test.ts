import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// ZAP rule 120001: the REAL supabase-js client from lib/supabase.ts, with only
// `fetch` stood in. Sign in, "reload" (fresh modules, same localStorage), refresh the token: every
// localStorage value stays free of any `@`, and the session keeps working. Fictional only.

const world = vi.hoisted(() => {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  let n = 0
  const refresh = new Set<string>()
  const user = () => ({
    id: 'u-1', aud: 'authenticated', role: 'authenticated', email: 'dana.reyes@example.org',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { email: 'dana.reyes@example.org', email_verified: true },
    identities: [{ id: 'i-1', user_id: 'u-1', provider: 'email', identity_data: { email: 'dana.reyes@example.org', sub: 'u-1' } }],
    created_at: '2026-10-01T00:00:00Z', last_sign_in_at: '2026-10-22T09:00:00Z',
  })
  const session = () => {
    n += 1
    const now = Math.floor(Date.now() / 1000)
    const access = `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64({ sub: 'u-1', email: 'dana.reyes@example.org', aal: 'aal1', exp: now + 3600, iat: now, session_id: 's1', role: 'authenticated', aud: 'authenticated' })}.sig${n}`
    const r = `r${n}`
    refresh.add(r)
    return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: r, user: user() }
  }
  return { session, refresh, calls: [] as string[] }
})

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  const grant = url.searchParams.get('grant_type')
  world.calls.push(`${url.pathname}${grant ? `?${grant}` : ''}`)
  if (url.host !== 'supabase.test') return json(404, {})
  if (url.pathname === '/auth/v1/token' && grant === 'password') return json(200, world.session())
  if (url.pathname === '/auth/v1/token' && grant === 'refresh_token') {
    if (!world.refresh.delete(body.refresh_token)) return json(400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
    return json(200, world.session())
  }
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 })
  return json(404, {})
}

/** Every localStorage value, with any `@` it holds (raw or base64-decoded as a whole, as ZAP 120001 reads it). */
function storageWithAt(): string[] {
  const hits: string[] = []
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)!
    const value = localStorage.getItem(key) ?? ''
    let decoded = ''
    try { decoded = atob(value) } catch { /* not base64 */ }
    if (value.includes('@') || decoded.includes('@')) hits.push(key)
  }
  return hits
}

type Client = typeof import('../lib/supabase').supabase

const clients: Array<[string, () => Promise<Client>, string]> = [
  ['clinic client (lib/supabase.ts)', async () => (await import('../lib/supabase')).supabase, 'sb-supabase-auth-token'],
]

beforeEach(() => {
  localStorage.clear()
  world.calls.length = 0
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe.each(clients)('%s keeps no email in localStorage', (_name, load, key) => {
  it('sign-in persists with no `@` in any stored value', async () => {
    const client = await load()
    const { data, error } = await client.auth.signInWithPassword({ email: 'dana.reyes@example.org', password: 'pw-example-1' })
    expect(error).toBeNull()
    // The live answer still carries the email in memory for this page.
    expect(data.session?.user.email).toBe('dana.reyes@example.org')
    expect(localStorage.getItem(key)).not.toBeNull()
    expect(storageWithAt()).toEqual([])
    client.auth.stopAutoRefresh()
  })

  it('after a reload the session is still there, and a token refresh works and stays email-free', async () => {
    const first = await load()
    await first.auth.signInWithPassword({ email: 'dana.reyes@example.org', password: 'pw-example-1' })
    first.auth.stopAutoRefresh()
    const storedAccess = JSON.parse(localStorage.getItem(key)!).access_token as string

    // A reload: fresh modules, a fresh client, the same localStorage.
    vi.resetModules()
    const again = await load()
    const { data: loaded } = await again.auth.getSession()
    expect(loaded.session?.access_token).toBe(storedAccess)
    expect(loaded.session?.user.id).toBe('u-1')
    expect(loaded.session?.user.last_sign_in_at).toBe('2026-10-22T09:00:00Z')
    expect(loaded.session?.user.email).toBeUndefined()

    const { data: refreshed, error } = await again.auth.refreshSession()
    expect(error).toBeNull()
    expect(refreshed.session?.access_token).not.toBe(storedAccess)
    expect(world.calls).toContain('/auth/v1/token?refresh_token')
    expect(JSON.parse(localStorage.getItem(key)!).access_token).toBe(refreshed.session?.access_token)
    expect(storageWithAt()).toEqual([])
    again.auth.stopAutoRefresh()
  })

  it('sign-out removes the session', async () => {
    const client = await load()
    await client.auth.signInWithPassword({ email: 'dana.reyes@example.org', password: 'pw-example-1' })
    await client.auth.signOut()
    expect(localStorage.getItem(key)).toBeNull()
    client.auth.stopAutoRefresh()
  })
})
