import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import Login from './Login'

/**
 * The sign-in address resolver's answer: POST /sign-in-address answers one fixed shape and never echoes what
 * was typed -- `{ sign_in: <the account's stored address> }` for a known
 * contact email, `{ sign_in: null }` for everything else. On null the form
 * hands Supabase what the person typed, exactly as before the resolver.
 */

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const signInWithPassword = vi.fn()
const signInAddress = vi.fn()

vi.mock('../lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: (...args: unknown[]) => signInWithPassword(...args) } },
}))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  api: { signInAddress: (...args: unknown[]) => signInAddress(...args), forgotPassword: vi.fn() },
}))

function submit(identifier: string) {
  fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: identifier } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse battery' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

async function emailSentToSupabase(): Promise<string> {
  await waitFor(() => expect(signInWithPassword).toHaveBeenCalledTimes(1))
  return (signInWithPassword.mock.calls[0][0] as { email: string }).email
}

describe('Login: the resolver answer', () => {
  it("uses the account's stored sign-in address when the server has one", async () => {
    signInAddress.mockResolvedValueOnce({ sign_in: 'stf-7@users.referralfinderx.internal' })
    signInWithPassword.mockResolvedValueOnce({ error: null })
    render(<Login />)
    submit('Staff@Example.org')
    expect(await emailSentToSupabase()).toBe('stf-7@users.referralfinderx.internal')
    expect(signInAddress).toHaveBeenCalledWith('Staff@Example.org')
  })

  it('uses the typed address (trimmed, lower case) when the server answers null', async () => {
    signInAddress.mockResolvedValueOnce({ sign_in: null })
    signInWithPassword.mockResolvedValueOnce({ error: null })
    render(<Login />)
    submit('  Owner@Example.org ')
    expect(await emailSentToSupabase()).toBe('owner@example.org')
  })

  it('a null answer for an unknown email still ends in the plain wrong-password line', async () => {
    signInAddress.mockResolvedValueOnce({ sign_in: null })
    signInWithPassword.mockResolvedValueOnce({
      error: Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials', status: 400 }),
    })
    render(<Login />)
    submit('nobody@example.com')
    expect(await emailSentToSupabase()).toBe('nobody@example.com')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That email or username and password don't match. Check both and try again.",
    )
  })

  it('a username never calls the resolver', async () => {
    signInWithPassword.mockResolvedValueOnce({ error: null })
    render(<Login />)
    submit('a.reviewer')
    expect(await emailSentToSupabase()).toBe('a.reviewer@users.referralfinderx.internal')
    expect(signInAddress).not.toHaveBeenCalled()
  })
})
