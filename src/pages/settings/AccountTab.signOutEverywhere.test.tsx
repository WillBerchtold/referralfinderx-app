import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type { CurrentUser } from '../../lib/types'

/**
 * A clinic person can sign their own account out on every
 * device from Settings > Account. The API ends every session first
 * (POST /me/sign-out-everywhere); only then does this browser sign out. If the
 * API refuses, nothing is signed out and the card says so.
 */

const { signOutEverywhere } = vi.hoisted(() => ({ signOutEverywhere: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithPassword: vi.fn(), updateUser: vi.fn() } } }))
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  }
  return { api: { updateMe: vi.fn(), signOutEverywhere }, ApiError }
})
vi.mock('../../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 60, update: () => {} }) }))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
vi.mock('../../auth/MfaEnrollForm', () => ({ default: () => null }))

const profile: CurrentUser = {
  id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
}

async function renderTab(signOut: () => Promise<void>) {
  const { default: AccountTab } = await import('./AccountTab')
  const value: AuthState = {
    session: { user: { email: 'ben@example.com' } } as Session, profile, loading: false, unprovisioned: false,
    passwordRecovery: false, clearPasswordRecovery: () => {}, setupLinkError: null,
    aal: { current: 'aal1', next: 'aal1' }, refreshAal: async () => {}, signOut, refreshProfile: async () => {},
  }
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter><AccountTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

async function pressAndConfirm() {
  fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, sign out everywhere' }))
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Account > Sign out everywhere', () => {
  it('says what it does, this device included', async () => {
    await renderTab(async () => {})
    expect(screen.getByText(/every computer and phone signed in to your account, this one included/)).toBeInTheDocument()
  })

  it('asks before it acts', async () => {
    await renderTab(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }))
    expect(signOutEverywhere).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Stay signed in' })).toBeInTheDocument()
  })

  it('ends every session on the server first, then signs this browser out', async () => {
    const order: string[] = []
    signOutEverywhere.mockImplementation(async () => { order.push('api') })
    const signOut = vi.fn(async () => { order.push('here') })
    await renderTab(signOut)
    await pressAndConfirm()
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    expect(order).toEqual(['api', 'here'])
  })

  it('a refusal signs nobody out and says the devices are still signed in', async () => {
    signOutEverywhere.mockRejectedValue(new Error('503'))
    const signOut = vi.fn(async () => {})
    await renderTab(signOut)
    await pressAndConfirm()
    expect(await screen.findByRole('alert')).toHaveTextContent(/still signed in/)
    expect(signOut).not.toHaveBeenCalled()
  })
})
