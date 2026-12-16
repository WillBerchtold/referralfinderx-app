import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent, act } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'
import { api } from '../lib/api'

// Signing out empties the catalog lists kept for the account. The sign-in below stays the same user throughout, so what these
// tests see is the sign-out itself emptying the cache -- not a different
// account's key taking over.

const supa = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => Promise<void>),
}))
const SESSION = {
  access_token: 'tok', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 3600,
}
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => Promise<void>) => {
        supa.listener = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
      signOut: vi.fn(async () => ({ error: null })),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

const ME = {
  id: 'u1', username: 'a', email: null, display_name: 'A', role: 'steward',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: false, ui_prefs: null, created_at: '2026-01-01T00:00:00Z',
}

// The client sends `${VITE_API_URL}${path}` (lib/api.ts). Read the path off
// that prefix, not with `new URL()`: with no .env (a git worktree) the base is
// unset, the request is "undefined/specialties", and `new URL()` throws.
const API_URL = String(import.meta.env.VITE_API_URL)
const pathOf = (url: string) => url.slice(API_URL.length).split('?')[0]

let specialtyReads: number
beforeEach(() => {
  specialtyReads = 0
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = pathOf(url)
    const get = (init?.method ?? 'GET') === 'GET'
    if (get && path === '/specialties') specialtyReads += 1
    const body = path === '/me' ? ME : path === '/specialties' && get ? [{ value: 'Cardiology', count: 1 }] : {}
    return { ok: true, status: 200, headers: new Headers(), json: async () => body }
  }))
})

afterEach(async () => {
  cleanup()
  await api.addStandardNames(['reset']).catch(() => {}) // a write empties the kept lists
  vi.unstubAllGlobals()
  supa.listener = null
})

function Probe() {
  const { loading, signOut } = useAuth()
  if (loading) return <p>loading</p>
  return <button onClick={() => void signOut()}>Sign out</button>
}

async function signedInAndWarm() {
  render(<AuthProvider><Probe /></AuthProvider>)
  await screen.findByRole('button', { name: 'Sign out' })
  await api.listSpecialties()
  await api.listSpecialties()
  expect(specialtyReads).toBe(1) // kept while signed in
}

describe('signing out empties the kept catalog lists', () => {
  it('through the Sign out button', async () => {
    await signedInAndWarm()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(async () => {
      await api.listSpecialties()
      expect(specialtyReads).toBe(2)
    })
  })

  it('when the session ends some other way (another tab, the server)', async () => {
    await signedInAndWarm()
    await act(async () => { await supa.listener!('SIGNED_OUT', null) })
    await api.listSpecialties()
    expect(specialtyReads).toBe(2)
  })

  it('a token refresh for the same signed-in user does not', async () => {
    await signedInAndWarm()
    await act(async () => { await supa.listener!('TOKEN_REFRESHED', SESSION) })
    await api.listSpecialties()
    expect(specialtyReads).toBe(1)
  })
})
