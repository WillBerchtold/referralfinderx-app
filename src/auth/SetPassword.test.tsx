import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import SetPassword from './SetPassword'
import { AuthContext, type AuthState } from './authContext'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const updateUser = vi.fn()
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { updateUser: (...args: unknown[]) => updateUser(...args) } },
}))

const clearPasswordRecovery = vi.fn()
const STATE: AuthState = {
  session: { user: { id: 'u1' } } as AuthState['session'],
  profile: null,
  loading: false,
  unprovisioned: false,
  passwordRecovery: true,
  clearPasswordRecovery,
  setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

function renderWith(state: Partial<AuthState> = {}) {
  return render(
    <AuthContext.Provider value={{ ...STATE, ...state }}>
      <SetPassword />
    </AuthContext.Provider>,
  )
}

function fill(a: string, b: string) {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: a } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: b } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
}

describe('SetPassword on the sign-in card', () => {
  it('is the same card: a heading, the sentence under it, the two fields', () => {
    renderWith()
    expect(screen.getByRole('heading', { level: 1, name: 'Set your password' })).toBeInTheDocument()
    expect(screen.getByText('Choose a password to finish setting up your account.')).toBeInTheDocument()
    expect(screen.getByText('At least 12 characters.')).toBeInTheDocument()
  })

  it('carries the privacy line under the card, once (site go-dark: the story column that held it is gone)', () => {
    renderWith()
    expect(
      [...document.querySelectorAll('p')].filter((p) => p.textContent === 'No patient information is stored in ReferralFinderX.'),
    ).toHaveLength(1)
  })

  it('one Show/Hide reveals both fields, as on Login', () => {
    renderWith()
    const next = screen.getByLabelText('New password')
    const again = screen.getByLabelText('Confirm password')
    expect(next).toHaveAttribute('type', 'password')
    expect(again).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show passwords' }))
    expect(next).toHaveAttribute('type', 'text')
    expect(again).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide passwords' }))
    expect(next).toHaveAttribute('type', 'password')
    expect(again).toHaveAttribute('type', 'password')
  })

  it('a mismatch is shown on the confirm field and sends nothing', async () => {
    renderWith()
    fill('long enough pass', 'different pass!!')
    expect(await screen.findByRole('alert')).toHaveTextContent("Passwords don't match.")
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('aria-invalid', 'true')
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('saves, clears must_change_password, and lets the app in', async () => {
    updateUser.mockResolvedValueOnce({ error: null })
    renderWith()
    fill('long enough pass', 'long enough pass')
    await vi.waitFor(() => expect(clearPasswordRecovery).toHaveBeenCalledTimes(1))
    expect(updateUser).toHaveBeenCalledWith({ password: 'long enough pass', data: { must_change_password: false } })
  })

  it.each([
    ['same_password', 'That is already your password. Choose a different one.'],
    ['weak_password', 'Too short — use at least 12 characters.'],
    ['over_request_rate_limit', 'Too many tries. Wait a minute, then try again.'],
    [undefined, 'Something went wrong saving your password. Try again.'],
  ])('error %s is shown by code, never by message', async (code, line) => {
    updateUser.mockResolvedValueOnce({ error: Object.assign(new Error('raw GoTrue detail'), { code }) })
    renderWith()
    fill('long enough pass', 'long enough pass')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(line)
    expect(alert).not.toHaveTextContent('raw GoTrue detail')
    expect(clearPasswordRecovery).not.toHaveBeenCalled()
  })

  it('a refused setup link says so in the card, with no form', () => {
    renderWith({ session: null, setupLinkError: 'This setup link has expired or was already used.' })
    expect(screen.getByRole('heading', { level: 1, name: "This link didn't work" })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('This setup link has expired or was already used.')
    expect(screen.queryByLabelText('New password')).toBeNull()
  })
})
