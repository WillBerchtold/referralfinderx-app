import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

// After a session limit, the sign-in screen says which one, in plain words, once.

vi.mock('../lib/supabase', () => ({ supabase: { auth: { signInWithPassword: vi.fn() } } }))
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  api: { signInAddress: vi.fn(), forgotPassword: vi.fn() },
}))

import Login from './Login'
import { noteSignedOutReason, peekSignedOutReason } from './signedOutReason'

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
})

describe('the session-limit notice on Sign in', () => {
  it('says 60 minutes without activity', () => {
    noteSignedOutReason(401, { code: 'session_idle' })
    render(<Login />)
    expect(screen.getByRole('status')).toHaveTextContent('You were signed out after 60 minutes without activity.')
    expect(peekSignedOutReason()).toBeNull()
  })

  it('says 12 hours, and to sign in again', () => {
    noteSignedOutReason(401, { code: 'session_max_age' })
    render(<Login />)
    expect(screen.getByRole('status')).toHaveTextContent('You were signed out after 12 hours. Please sign in again.')
  })
})
