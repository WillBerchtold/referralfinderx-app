import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

/**
 * The Gate in App.tsx shows the clinic code screen when the profile requires
 * a second factor and the token is not aal2. A clinic user's gate is
 * unchanged; an owner profile under a passkey unlock arrives with
 * `mfa_required: false` and reaches the shell at aal1.
 *
 * MfaGate and everything inside the Gate are replaced by markers; only the
 * Gate's decision is under test (the harness is App.recoveryMfa.test.tsx's).
 */
const state: { aal: { current: string | null; next: string | null }; mfaRequired: boolean; role: string } = {
  aal: { current: 'aal1', next: 'aal2' },
  mfaRequired: true,
  role: 'staff',
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({
      session: { user: { id: 'u1' } },
      loading: false,
      unprovisioned: false,
      profile: {
        id: 'u1', username: 'u1', email: null, display_name: 'U', role: state.role,
        tutorial_dismissed_at: null, disabled_at: null, mfa_required: state.mfaRequired, ui_prefs: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      signOut: () => Promise.resolve(),
      passwordRecovery: false,
      aal: state.aal,
    }),
  }
})
vi.mock('./auth/MfaGate', () => ({ default: () => <div>MFA_GATE</div> }))
vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: () => <div>SHELL</div>,
}))

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
})

async function renderApp() {
  const { default: App } = await import('./App')
  return render(<App />)
}

describe('Gate under a passkey unlock: clinic users and the owner role', () => {
  it('a clinic user whose account requires the code is still asked for it at aal1', async () => {
    Object.assign(state, { aal: { current: 'aal1', next: 'aal2' }, mfaRequired: true, role: 'staff' })
    await renderApp()
    expect(screen.getByText('MFA_GATE')).toBeInTheDocument()
    expect(screen.queryByText('SHELL')).toBeNull()
  })

  it('a clinic user reaches the shell once the code is entered', async () => {
    Object.assign(state, { aal: { current: 'aal2', next: 'aal2' }, mfaRequired: true, role: 'staff' })
    await renderApp()
    expect(screen.getByText('SHELL')).toBeInTheDocument()
  })

  it('an owner-role account with no code required reaches the shell at aal1 under a passkey unlock', async () => {
    Object.assign(state, { aal: { current: 'aal1', next: 'aal2' }, mfaRequired: false, role: 'owner' })
    await renderApp()
    expect(screen.getByText('SHELL')).toBeInTheDocument()
    expect(screen.queryByText('MFA_GATE')).toBeNull()
  })
})
