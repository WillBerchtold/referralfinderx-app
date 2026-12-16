import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'
import { mustChangePassword } from './mustChangePassword'

/**
 * The forced password change must not be liftable
 * from the browser. `user_metadata` is writable with the account's own token
 * (`updateUser({ data: { must_change_password: false } })`); `app_metadata`
 * is not. Either flag set means the change is required.
 */

const sb = vi.hoisted(() => ({ session: null as unknown }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: sb.session }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(async () => ({ error: null })),
      refreshSession: vi.fn(async () => ({ data: { session: sb.session }, error: null })),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

function Probe() {
  const { loading, passwordRecovery } = useAuth()
  return <p>{loading ? 'loading' : `recovery: ${String(passwordRecovery)}`}</p>
}

const sessionFor = (app_metadata: Record<string, unknown>, user_metadata: Record<string, unknown>) => ({
  access_token: 'fictional-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'u-temp', app_metadata, user_metadata },
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  sb.session = null
})

describe('mustChangePassword', () => {
  it('is required when the server flag (app_metadata) is set, whatever user_metadata says', () => {
    expect(mustChangePassword({ app_metadata: { must_change_password: true }, user_metadata: { must_change_password: false } })).toBe(true)
    expect(mustChangePassword({ app_metadata: { must_change_password: true }, user_metadata: {} })).toBe(true)
  })

  it('still honours the legacy user_metadata flag until the API writes app_metadata', () => {
    expect(mustChangePassword({ app_metadata: {}, user_metadata: { must_change_password: true } })).toBe(true)
  })

  it('is not required with neither flag, or no user', () => {
    expect(mustChangePassword({ app_metadata: { provider: 'email' }, user_metadata: {} })).toBe(false)
    expect(mustChangePassword(null)).toBe(false)
    expect(mustChangePassword({ app_metadata: { must_change_password: 'true' } })).toBe(false)
  })
})

describe('the clinic app keeps the set-password screen on a server flag', () => {
  it('a cleared user_metadata flag does not skip the forced change the server set', async () => {
    sb.session = sessionFor({ provider: 'email', must_change_password: true }, { must_change_password: false })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ id: 'u-temp', role: 'lite' }) })),
    )
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(screen.getByText('recovery: true')).toBeInTheDocument()
  })
})
