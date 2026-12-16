/**
 * SetPassword posts the "other devices may stay signed in"
 * notice only when the API call failed by network error, a 5xx or a 401. On a 403 (a clinic held "not open
 * yet", or "not proven") nothing is posted, no alert shows, and the person is let through. Fictional values only.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import SetPassword from './SetPassword'
import { AuthContext, type AuthState } from './authContext'
import { PASSWORD_CHANGED_NOT_TOLD, takePasswordNotice } from './passwordChangeMessage'

const updateUser = vi.fn()
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { updateUser: (...a: unknown[]) => updateUser(...a), getSession: async () => ({ data: { session: { access_token: 't' } } }) } },
}))

const clearPasswordRecovery = vi.fn()
const STATE: AuthState = {
  session: { user: { id: 'u1' } } as AuthState['session'], profile: null, loading: false, unprovisioned: false,
  passwordRecovery: true, clearPasswordRecovery, setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' }, refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}
const GOOD = 'long enough pass'

function submit() {
  render(<AuthContext.Provider value={STATE}><SetPassword /></AuthContext.Provider>)
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: GOOD } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: GOOD } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
}

beforeEach(() => {
  takePasswordNotice()
  updateUser.mockResolvedValue({ error: null })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals() })

describe('the notice follows the response status', () => {
  it.each([
    ['a network error', async () => { throw new TypeError('Failed to fetch') }, true],
    ['a 500', async () => new Response('{}', { status: 500 }), true],
    ['a 502', async () => new Response('{}', { status: 502 }), true],
    ['a 401', async () => new Response('{}', { status: 401 }), true],
    ['a 403 (not open yet)', async () => new Response(JSON.stringify({ detail: 'not open yet' }), { status: 403, headers: { 'Content-Type': 'application/json' } }), false],
    ['a 403 (not proven)', async () => new Response(JSON.stringify({ detail: 'not proven' }), { status: 403, headers: { 'Content-Type': 'application/json' } }), false],
  ])('%s', async (_n, answer, posted) => {
    vi.stubGlobal('fetch', vi.fn(answer as never))
    submit()
    await vi.waitFor(() => expect(clearPasswordRecovery).toHaveBeenCalledTimes(1))
    expect(takePasswordNotice()).toBe(posted ? PASSWORD_CHANGED_NOT_TOLD : null)
    // No red line on the card in any of these cases; the toast carries the notice.
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
