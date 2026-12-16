import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import ForgotPassword from './ForgotPassword'
import { RESET_COPY, RESET_SENT } from './forgotPasswordCopy'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const forgotPassword = vi.fn()

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>()
  return {
    ...actual,
    api: { forgotPassword: (...args: unknown[]) => forgotPassword(...args) },
  }
})

const { ApiError } = await import('../lib/api')

function ask(identifier: string) {
  fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: identifier } })
  fireEvent.click(screen.getByRole('button', { name: 'Email me a reset link' }))
}

describe('ForgotPassword', () => {
  it('one field, the honest note, and a way back', () => {
    const onBack = vi.fn()
    render(<ForgotPassword onBack={onBack} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email or username')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByText(RESET_COPY.noEmail)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('carries over what was typed on the sign-in card', () => {
    render(<ForgotPassword initialIdentifier="sam.steward" onBack={() => {}} />)
    expect(screen.getByLabelText('Email or username')).toHaveValue('sam.steward')
  })

  it('sends the trimmed identifier and shows the one neutral confirmation', async () => {
    forgotPassword.mockResolvedValueOnce({ message: 'anything the server says' })
    render(<ForgotPassword onBack={() => {}} />)
    ask('  sam@example.org ')
    expect(await screen.findByText(RESET_SENT)).toBeInTheDocument()
    expect(forgotPassword).toHaveBeenCalledWith('sam@example.org', '')
    // The typed address is not echoed back: the page reads the same for any account.
    expect(screen.queryByText(/sam@clinic\.example/)).toBeNull()
    expect(screen.getByText(RESET_COPY.noEmail)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to sign in' })).toBeInTheDocument()
  })

  it.each([
    [new ApiError(400, 'captcha_failed'), "The security check didn't finish. Try again."],
    [new ApiError(429, 'Too many requests for this endpoint'), 'Too many tries. Wait a minute, then try again.'],
    [new ApiError(503, 'reset_unavailable'), RESET_COPY.unavailable],
    [new TypeError('Failed to fetch'), RESET_COPY.fallback],
  ])('a refusal (%s) says what to do, and never the raw detail', async (err, line) => {
    forgotPassword.mockRejectedValueOnce(err)
    render(<ForgotPassword onBack={() => {}} />)
    ask('sam')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(line)
    expect(alert).not.toHaveTextContent('reset_unavailable')
    expect(screen.getByRole('button', { name: 'Email me a reset link' })).not.toBeDisabled()
  })

})
