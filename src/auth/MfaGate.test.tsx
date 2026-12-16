import type { Session } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AuthContext, type AuthState } from './authContext'
import MfaGate from './MfaGate'

const listFactors = vi.fn()
const challengeAndVerify = vi.fn()
const enroll = vi.fn()

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      refreshSession: vi.fn().mockResolvedValue({}),
      mfa: {
        listFactors: (...a: unknown[]) => listFactors(...a),
        challengeAndVerify: (...a: unknown[]) => challengeAndVerify(...a),
        enroll: (...a: unknown[]) => enroll(...a),
        unenroll: vi.fn().mockResolvedValue({}),
      },
    },
  },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const base: AuthState = {
  session: {} as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal1', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

function renderGate(over: Partial<AuthState> = {}) {
  const state = { ...base, ...over }
  render(<AuthContext.Provider value={state}><MfaGate /></AuthContext.Provider>)
  return state
}

/** A supabase-js AuthError: the developer message and the stable code. */
const authError = (code: string, message = 'Invalid TOTP code entered') =>
  Object.assign(new Error(message), { code, status: 422 })

function enterCode(code = '123456') {
  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: code } })
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
}

describe('MfaGate, the code screen', () => {
  it('reads as designed: title, lead, help line and the way out', () => {
    renderGate()
    expect(screen.getByRole('heading', { level: 1, name: 'Enter your code' })).toBeInTheDocument()
    expect(screen.getByText('Open your authenticator app and type the 6-digit code for ReferralFinderX.')).toBeInTheDocument()
    const help = screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'Lost your phone? A Master at your clinic can reset two-step sign-in for you.')
    // "two-step sign-in" never breaks at its hyphen.
    expect(screen.getByText('two-step sign-in')).toHaveClass('whitespace-nowrap')
    expect(help).toContainElement(screen.getByText('two-step sign-in'))
    expect(screen.getByRole('button', { name: 'Sign in as someone else' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
    // The privacy line under the card, once (site go-dark: the story column that held it is gone).
    expect(
      [...document.querySelectorAll('p')].filter((p) => p.textContent === 'No patient information is stored in ReferralFinderX.'),
    ).toHaveLength(1)
  })

  it('"Sign in as someone else" signs this account out', () => {
    const signOut = vi.fn().mockResolvedValue(undefined)
    renderGate({ signOut })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in as someone else' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('has one code field, and a short code neither enables Verify nor checks itself', () => {
    renderGate()
    expect(document.body.querySelectorAll('input')).toHaveLength(1)
    const verify = screen.getByRole('button', { name: 'Verify' })
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '12345' } })
    expect(verify).toBeDisabled()
    expect(challengeAndVerify).not.toHaveBeenCalled()
  })

  describe('the code checks itself once it is complete', () => {
    it('fires once, with no click, the moment the 6th digit lands (typed)', async () => {
      listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
      challengeAndVerify.mockResolvedValue({ error: null })
      const refreshAal = vi.fn().mockResolvedValue(undefined)
      renderGate({ refreshAal })
      fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } })
      await waitFor(() => expect(challengeAndVerify).toHaveBeenCalledTimes(1))
      expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' })
      await waitFor(() => expect(refreshAal).toHaveBeenCalledTimes(1))
    })

    it('fires once on a paste that lands all six digits in one change (dashes stripped)', async () => {
      listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
      challengeAndVerify.mockResolvedValue({ error: null })
      renderGate()
      fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123-456' } })
      await waitFor(() => expect(challengeAndVerify).toHaveBeenCalledTimes(1))
      expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' })
    })

    it('does not double-submit when Verify is also clicked right after the 6th digit', async () => {
      listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
      challengeAndVerify.mockResolvedValue({ error: null })
      renderGate()
      fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } })
      // The auto-submit above has already put the button into its busy,
      // disabled state; a Verify click landing right after must not start a
      // second check for the code already in flight.
      fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
      await waitFor(() => expect(challengeAndVerify).toHaveBeenCalledTimes(1))
    })

    it('does not re-check a wrong code on its own; typing it again is a fresh, explicit try', async () => {
      listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
      challengeAndVerify.mockResolvedValue({ error: authError('mfa_verification_failed') })
      renderGate()
      fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '111111' } })
      await screen.findByRole('alert')
      expect(challengeAndVerify).toHaveBeenCalledTimes(1)
      // The failed code cleared the field; nothing else changed, so nothing
      // fires again on its own.
      expect((screen.getByLabelText('6-digit code') as HTMLInputElement).value).toBe('')
      expect(challengeAndVerify).toHaveBeenCalledTimes(1)
      // Typing it again is the person's own action, and checks it again.
      fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '111111' } })
      await waitFor(() => expect(challengeAndVerify).toHaveBeenCalledTimes(2))
    })
  })

  it.each([
    ['mfa_verification_failed', "That code didn't match. Codes change every 30 seconds, so enter the one showing now."],
    ['over_request_rate_limit', 'Too many tries. Wait a minute, then try again.'],
    ['mfa_challenge_expired', 'Something went wrong signing in. Try again.'],
  ])('a %s error reads by its code, never the developer message', async (code, words) => {
    listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
    challengeAndVerify.mockResolvedValue({ error: authError(code) })
    const signOut = vi.fn()
    renderGate({ signOut })
    enterCode()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(words)
    expect(screen.queryByText(/Invalid TOTP code entered/)).toBeNull()
    // A wrong code keeps the session: nobody is signed out.
    expect(signOut).not.toHaveBeenCalled()
    expect((screen.getByLabelText('6-digit code') as HTMLInputElement).value).toBe('')
    expect(document.querySelector('.code-cells')).toHaveClass('bad')
  })

  it('a thrown error with no code gets the fallback, not its message', async () => {
    listFactors.mockRejectedValue(new Error('TypeError: Failed to fetch'))
    renderGate()
    enterCode()
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong signing in. Try again.')
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()
  })

  it('typing again clears the wrong-code line', async () => {
    listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
    challengeAndVerify.mockResolvedValue({ error: authError('mfa_verification_failed') })
    renderGate()
    enterCode()
    await screen.findByRole('alert')
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '9' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a right code re-reads the assurance level', async () => {
    listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }] }, error: null })
    challengeAndVerify.mockResolvedValue({ error: null })
    const refreshAal = vi.fn().mockResolvedValue(undefined)
    renderGate({ refreshAal })
    enterCode('654321')
    await waitFor(() => expect(refreshAal).toHaveBeenCalledTimes(1))
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '654321' })
  })
})

describe('MfaGate, the enroll screen', () => {
  it('reads as designed and offers the same way out', async () => {
    listFactors.mockResolvedValue({ data: { all: [], totp: [] }, error: null })
    enroll.mockResolvedValue({ data: { id: 'f-new', totp: { qr_code: 'data:image/svg+xml;base64,AA==', secret: 'JBSWY3DPEHPK3PXP' } }, error: null })
    renderGate({ aal: { current: 'aal1', next: 'aal1' } })
    expect(screen.getByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeInTheDocument()
    expect(screen.getByText('Your clinic asks for a code from your phone each time you sign in. This takes about a minute.')).toBeInTheDocument()
    expect(screen.getByText("Keep the app on a phone you'll have with you. If you lose it, a Master at your clinic can reset this.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in as someone else' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Turn on two-step sign-in' })).toBeInTheDocument()
    // The privacy line under the card, once (site go-dark: the story column that held it is gone).
    expect(
      [...document.querySelectorAll('p')].filter((p) => p.textContent === 'No patient information is stored in ReferralFinderX.'),
    ).toHaveLength(1)
  })

  it('while the level is unread, still leaves a way out', () => {
    renderGate({ aal: null })
    expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in…')
    expect(screen.getByRole('button', { name: 'Sign in as someone else' })).toBeInTheDocument()
  })
})
