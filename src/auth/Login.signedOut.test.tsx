import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

// The sign-in screen says plainly why the person was signed out, once.

vi.mock('../lib/supabase', () => ({ supabase: { auth: { signInWithPassword: vi.fn() } } }))
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  api: { signInAddress: vi.fn(), forgotPassword: vi.fn() },
}))

import Login from './Login'
import { SIGNED_OUT_SENTENCES, noteSignedOutReason, peekSignedOutReason } from './signedOutReason'

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
})

describe('the signed-out notice on Sign in', () => {
  it('shows the reason as a status line and forgets it', () => {
    noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: 'phone' })
    render(<Login />)
    const line = screen.getByRole('status')
    expect(line).toHaveTextContent(SIGNED_OUT_SENTENCES.phone)
    expect(peekSignedOutReason()).toBeNull()
  })

  it('shows nothing without a reason', () => {
    render(<Login />)
    expect(screen.queryByText(SIGNED_OUT_SENTENCES.computer)).toBeNull()
    expect(screen.queryByText(SIGNED_OUT_SENTENCES.phone)).toBeNull()
  })
})
