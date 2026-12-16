import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { AuthProvider } from './AuthProvider'
import { resetAuthFragmentForTests } from './authFragment'

/**
 * Auth material in the address fragment.
 *
 * A setup link's `#setup_token=` must be out of the address bar before
 * the router (mounted inside the provider) first reads the location, so no
 * router location ever holds it and nothing (CodePrefix's redirect, "Copy
 * this search") can write it back. It is still exchanged, once.
 *
 * An implicit-grant `#access_token=…&refresh_token=…` is refused by the
 * PKCE client and was left in the address bar; it is now cleared, unread.
 * Fictional tokens only.
 */

const sb = vi.hoisted(() => ({ verifyOtp: vi.fn(async (_a: unknown) => ({ data: {}, error: null })) }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      verifyOtp: (a: unknown) => sb.verifyOtp(a),
      signOut: vi.fn(async () => ({ error: null })),
      refreshSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: null, nextLevel: null } })) },
    },
  },
}))

const seen: string[] = []
function HashProbe() {
  const loc = useLocation()
  seen.push(loc.hash)
  return null
}

function mount() {
  return render(
    <AuthProvider>
      <BrowserRouter>
        <HashProbe />
      </BrowserRouter>
    </AuthProvider>,
  )
}

const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20))
  })
}

beforeEach(() => {
  seen.length = 0
  resetAuthFragmentForTests()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, headers: new Headers(), json: async () => ({}) })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  sb.verifyOtp.mockClear()
  window.history.replaceState(null, '', '/')
})

describe('a setup link token never reaches the router', () => {
  it('is gone from the address bar before the router reads it, and is exchanged once', async () => {
    window.history.replaceState(null, '', '/BAY/#setup_token=fictional-hash-123&type=recovery')
    mount()
    // Synchronously after the first render, before any await.
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/BAY/')
    await settle()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((h) => !h.includes('setup_token'))).toBe(true)
    expect(window.location.href).not.toContain('fictional-hash-123')
    expect(sb.verifyOtp).toHaveBeenCalledTimes(1)
    expect(sb.verifyOtp).toHaveBeenCalledWith({ type: 'recovery', token_hash: 'fictional-hash-123' })
  })

  it('is not restored by a later navigation or a remount', async () => {
    window.history.replaceState(null, '', '/#setup_token=fictional-hash-456&type=invite')
    const { unmount } = mount()
    await settle()
    unmount()
    mount()
    await settle()
    expect(window.location.href).not.toContain('fictional-hash-456')
    expect(seen.every((h) => !h.includes('setup_token'))).toBe(true)
    expect(sb.verifyOtp).toHaveBeenCalledTimes(1)
  })

  it('an encoded "=" still clears the fragment, and nothing is exchanged', async () => {
    window.history.replaceState(null, '', '/#setup_token%3Dfictional-hash-789%26type%3Drecovery')
    mount()
    expect(window.location.hash).toBe('')
    await settle()
    expect(sb.verifyOtp).not.toHaveBeenCalled()
  })
})

describe('an implicit-grant fragment is cleared', () => {
  it('drops #access_token / #refresh_token from the address bar without using them', async () => {
    window.history.replaceState(
      null,
      '',
      '/#access_token=fictional.jwt.value&refresh_token=fictional-refresh&expires_in=3600&token_type=bearer&type=invite',
    )
    mount()
    expect(window.location.hash).toBe('')
    await settle()
    expect(window.location.href).not.toContain('fictional')
    expect(seen.every((h) => !h.includes('access_token'))).toBe(true)
    expect(sb.verifyOtp).not.toHaveBeenCalled()
  })

  it('leaves an ordinary fragment alone', async () => {
    window.history.replaceState(null, '', '/#overview')
    mount()
    await settle()
    expect(window.location.hash).toBe('#overview')
  })
})

describe('a spent link is not acted on again', () => {
  it('a remount in the same document does not reopen the set-password screen', async () => {
    window.history.replaceState(null, '', '/#setup_token=fictional-hash-999&type=recovery')
    const { unmount } = mount()
    await settle()
    unmount()
    const { useAuth } = await import('./authAccess')
    function RecoveryProbe() {
      const { passwordRecovery } = useAuth()
      return <p>{`recovery: ${String(passwordRecovery)}`}</p>
    }
    const view = render(
      <AuthProvider>
        <RecoveryProbe />
      </AuthProvider>,
    )
    await settle()
    expect(view.getByText('recovery: false')).toBeInTheDocument()
  })
})
