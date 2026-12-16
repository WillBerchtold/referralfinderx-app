import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

/**
 * Self-service reset: a recovery link opens a password-only
 * (aal1) session. The Gate in App.tsx must ask an account that already holds
 * an authenticator for its code BEFORE it may choose a new password -- a
 * reset is never a way around two-step sign-in. An invite (no factor yet)
 * still sets its password first.
 *
 * SetPassword and MfaGate are replaced by markers; only the Gate's ordering
 * is under test.
 */
const state: { aal: { current: string | null; next: string | null } | null; passwordRecovery: boolean } = {
  aal: null,
  passwordRecovery: true,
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
      profile: null,
      signOut: () => Promise.resolve(),
      passwordRecovery: state.passwordRecovery,
      aal: state.aal,
    }),
  }
})
vi.mock('./auth/SetPassword', () => ({ default: () => <div>SET_PASSWORD</div> }))
vi.mock('./auth/MfaGate', () => ({ default: () => <div>MFA_GATE</div> }))
vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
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

describe('Gate: a recovery session and two-step sign-in', () => {
  it('asks an enrolled account for its code before the new password', async () => {
    state.passwordRecovery = true
    state.aal = { current: 'aal1', next: 'aal2' }
    await renderApp()
    expect(screen.getByText('MFA_GATE')).toBeInTheDocument()
    expect(screen.queryByText('SET_PASSWORD')).toBeNull()
  })

  it('shows the new-password screen once the code has been entered', async () => {
    state.passwordRecovery = true
    state.aal = { current: 'aal2', next: 'aal2' }
    await renderApp()
    expect(screen.getByText('SET_PASSWORD')).toBeInTheDocument()
  })

  it('lets an account with no authenticator (an invite) set its password first', async () => {
    state.passwordRecovery = true
    state.aal = { current: 'aal1', next: 'aal1' }
    await renderApp()
    expect(screen.getByText('SET_PASSWORD')).toBeInTheDocument()
  })
})
