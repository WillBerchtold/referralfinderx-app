import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Login from './Login'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const signInWithPassword = vi.fn()
const resetPasswordForEmail = vi.fn()

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
      resetPasswordForEmail: (...args: unknown[]) => resetPasswordForEmail(...args),
    },
  },
}))

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  api: { signInAddress: vi.fn().mockRejectedValue(new Error('offline')), forgotPassword: vi.fn() },
}))

/** supabase-js AuthError shape: the developer message and the stable code. */
const failWith = (code: string | undefined, message = 'GoTrue says: raw developer detail') =>
  signInWithPassword.mockResolvedValueOnce({ error: Object.assign(new Error(message), { code, status: 400 }) })

function submit(identifier = 'a.reviewer', password = 'correct horse battery') {
  fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: identifier } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('Login copy', () => {
  it('names the card, and says what to type in plain words', () => {
    render(<Login />)
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText('Use the email or username your clinic gave you.')).toBeInTheDocument()
  })

  it('carries the privacy line in the footer, not a strapline above the card', () => {
    render(<Login />)
    // Once, under the card's form at every width (site go-dark, Dec 2026: the
    // story column that carried a second copy at a desk is gone).
    // Read per paragraph: the foot keeps the lock with the first word in its own span.
    expect([...document.querySelectorAll('p')].filter((p) => p.textContent === 'No patient information is stored in ReferralFinderX.')).toHaveLength(1)
    expect(screen.queryByText(/A staff directory of specialist offices/)).toBeNull()
  })

  it('the rendered sign-in page names no engine, data hygiene or dual cycle', () => {
    const { container } = render(<Login />)
    // The words people read, and every attribute (alt, aria-label, title) too.
    const page = container.innerHTML.toLowerCase()
    for (const banned of ['engine', 'data hygiene', 'dual cycle']) {
      expect(container.textContent!.toLowerCase()).not.toContain(banned)
      expect(page).not.toContain(banned)
    }
    // The mark and the name stay.
    expect(screen.getByRole('main')).toHaveTextContent('ReferralFinderX')
    expect(container.querySelector('img.rfx-mark')).not.toBeNull()
  })

  it('"Forgot password?" opens the reset screen, carries the identifier over, and comes back', async () => {
    render(<Login />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'sam.steward' } })
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email or username')).toHaveValue('sam.steward')
    // Supabase's own reset mail is never used: the server sends the link.
    expect(resetPasswordForEmail).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('Login errors by error.code, never error.message', () => {
  it.each([
    ['invalid_credentials', "That email or username and password don't match. Check both and try again."],
    ['over_request_rate_limit', 'Too many tries. Wait a minute, then try again.'],
    ['captcha_failed', "The security check didn't finish. Try again."],
    ['mfa_verification_failed', "That code didn't match. Codes change every 30 seconds, so enter the one showing now."],
    ['something_new', 'Something went wrong signing in. Try again.'],
    [undefined, 'Something went wrong signing in. Try again.'],
  ])('%s', async (code, line) => {
    failWith(code)
    render(<Login />)
    submit()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(line)
    expect(alert).not.toHaveTextContent('GoTrue says')
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toBe(alert.id)
  })

  it('a thrown failure still ends with the fallback, and the button is usable again', async () => {
    signInWithPassword.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<Login />)
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong signing in. Try again.')
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled()
  })

  it('Login.tsx never renders error.message', () => {
    // Code only: the comments name the rule they follow.
    const src = readFileSync(resolve(__dirname, 'Login.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(src).not.toMatch(/\.message\b/)
  })
})

describe('Login password field', () => {
  it('Show/Hide reveals the password and says what it will do', () => {
    render(<Login />)
    const field = screen.getByLabelText('Password')
    expect(field).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(field).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('keeps the autocomplete hints password managers rely on', () => {
    render(<Login />)
    expect(screen.getByLabelText('Email or username')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })
})

describe('self-service password reset', () => {
  it('Login.tsx no longer calls the Supabase reset mail', () => {
    const src = readFileSync(resolve(__dirname, 'Login.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(src).not.toMatch(/resetPasswordForEmail\(/)
    expect(src).not.toMatch(/EMAIL_RESET_ENABLED/)
  })
})

describe('the sign-in layout of the design system', () => {
  it('the two boxes are one joined box; "Forgot password?" sits under it and Sign in comes last', () => {
    render(<Login />)
    const email = screen.getByLabelText('Email or username')
    const password = screen.getByLabelText('Password')
    const emailCell = email.closest('.field-cell')!
    const passwordCell = password.closest('.field-cell')!
    expect(emailCell).not.toBeNull()
    expect(passwordCell).not.toBeNull()
    // One box around both cells.
    expect(emailCell.parentElement!.parentElement).toBe(passwordCell.parentElement!.parentElement)
    // Show sits inside the password's own box.
    expect(passwordCell.contains(screen.getByRole('button', { name: 'Show password' }))).toBe(true)
    const forgot = screen.getByRole('button', { name: 'Forgot password?' })
    const signIn = screen.getByRole('button', { name: 'Sign in' })
    expect(passwordCell.compareDocumentPosition(forgot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(forgot.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // A 44 target, the green word, no box.
    expect(forgot.className).toContain('min-h-[var(--ds-size-touch)]')
    expect(forgot.className).toContain('text-[var(--ds-color-accent)]')
    // As wide as its words in the phone's flex column too (align-self), so a
    // tap beside the words does not open the reset.
    expect(forgot.className).toMatch(/(^| )self-start( |$)/)
  })

  it('a refused sign-in turns the joined box\'s edge to the declined ink', async () => {
    signInWithPassword.mockResolvedValueOnce({ error: failWith('invalid_credentials') })
    render(<Login />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'sam.steward' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('alert')
    const box = screen.getByLabelText('Password').closest('.field-cell')!.parentElement!.parentElement!
    expect(box.className).toContain('has-[[aria-invalid=true]]:border-[var(--ds-color-no)]')
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })
})
