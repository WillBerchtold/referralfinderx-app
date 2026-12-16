import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import MfaEnrollForm, { ENROL_START_FAILED } from './MfaEnrollForm'

const listFactors = vi.fn()
const enroll = vi.fn()
const challengeAndVerify = vi.fn()
const unenroll = vi.fn()

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      refreshSession: vi.fn().mockResolvedValue({}),
      mfa: {
        listFactors: (...a: unknown[]) => listFactors(...a),
        enroll: (...a: unknown[]) => enroll(...a),
        challengeAndVerify: (...a: unknown[]) => challengeAndVerify(...a),
        unenroll: (...a: unknown[]) => unenroll(...a),
      },
    },
  },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const QR = 'data:image/svg+xml;base64,AA=='

function started() {
  listFactors.mockResolvedValue({ data: { all: [], totp: [] }, error: null })
  enroll.mockResolvedValue({ data: { id: 'f-new', totp: { qr_code: QR, secret: 'JBSWY3DPEHPK3PXP' } }, error: null })
  unenroll.mockResolvedValue({ data: {}, error: null })
}

describe('MfaEnrollForm, the setup steps', () => {
  it('numbers the three steps with their designed names', async () => {
    started()
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    const steps = screen.getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('Get an authenticator app')
    expect(steps[1]).toHaveTextContent('Scan this code with the app')
    expect(steps[2]).toHaveTextContent('Enter the code it shows')
    expect(await screen.findByRole('img', { name: 'Setup code for your authenticator app' })).toHaveAttribute('src', QR)
  })

  it('sits the QR on the standard qr-tile token, not a hard-coded white', async () => {
    started()
    const { container } = render(<MfaEnrollForm onEnrolled={() => {}} />)
    await screen.findByRole('img', { name: 'Setup code for your authenticator app' })
    const tile = container.querySelector('[data-qr-tile]')
    expect(tile?.className).toContain('bg-[var(--ds-color-qr-tile)]')
    expect(container.innerHTML).not.toMatch(/\bbg-white\b/)
  })

  it('"Can\'t scan? Type a key instead" opens the key, grouped in fours', async () => {
    started()
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    // The summary splits its last word off (nowrap, beside the chevron), so
    // the whole line is matched on the summary itself.
    const summary = await screen.findByText(
      (_, el) => el?.tagName === 'SUMMARY' && el.textContent === "Can't scan? Type a key instead",
    )
    expect(summary).toHaveClass('inline')
    expect(summary).not.toHaveClass('inline-flex')
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeInTheDocument()
  })

  it('confirms with "Turn on two-step sign-in", through one one-time-code field', async () => {
    started()
    challengeAndVerify.mockResolvedValue({ error: null })
    const onEnrolled = vi.fn()
    const { container } = render(<MfaEnrollForm onEnrolled={onEnrolled} />)
    await screen.findByRole('img', { name: 'Setup code for your authenticator app' })
    expect(container.querySelectorAll('input')).toHaveLength(1)
    const input = screen.getByLabelText('6-digit code')
    expect(input).toHaveAttribute('autocomplete', 'one-time-code')
    expect(input).toHaveAttribute('inputmode', 'numeric')
    const turnOn = screen.getByRole('button', { name: 'Turn on two-step sign-in' })
    expect(turnOn).toBeDisabled()
    fireEvent.change(input, { target: { value: '123 456' } })
    fireEvent.click(turnOn)
    await waitFor(() => expect(onEnrolled).toHaveBeenCalledTimes(1))
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f-new', code: '123456' })
  })

  it('checks the code by itself once six digits are in, with no click at all', async () => {
    started()
    challengeAndVerify.mockResolvedValue({ error: null })
    const onEnrolled = vi.fn()
    render(<MfaEnrollForm onEnrolled={onEnrolled} />)
    await screen.findByRole('img', { name: 'Setup code for your authenticator app' })
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } })
    await waitFor(() => expect(challengeAndVerify).toHaveBeenCalledTimes(1))
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f-new', code: '123456' })
    await waitFor(() => expect(onEnrolled).toHaveBeenCalledTimes(1))
  })

  it('a wrong code reads by its code, never the developer message', async () => {
    started()
    challengeAndVerify.mockResolvedValue({ error: Object.assign(new Error('Invalid TOTP code entered'), { code: 'mfa_verification_failed' }) })
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    await screen.findByRole('img', { name: 'Setup code for your authenticator app' })
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Turn on two-step sign-in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That code didn't match. Codes change every 30 seconds, so enter the one showing now.",
    )
    expect(screen.queryByText(/Invalid TOTP/)).toBeNull()
  })

  it('a failed start says so in plain words, never the raw message', async () => {
    listFactors.mockResolvedValue({ data: null, error: Object.assign(new Error('AuthApiError: mfa_factor_name_conflict detail'), { code: 'mfa_factor_name_conflict' }) })
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(ENROL_START_FAILED)
    expect(screen.queryByText(/AuthApiError/)).toBeNull()
  })

  it('a rate-limited start gets the rate-limit line', async () => {
    listFactors.mockResolvedValue({ data: { all: [] }, error: null })
    enroll.mockResolvedValue({ data: null, error: Object.assign(new Error('raw'), { code: 'over_request_rate_limit' }) })
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many tries. Wait a minute, then try again.')
  })

  it('Cancel (settings only) drops the half-made factor', async () => {
    started()
    const onCancel = vi.fn()
    render(<MfaEnrollForm onEnrolled={() => {}} onCancel={onCancel} />)
    await screen.findByRole('img', { name: 'Setup code for your authenticator app' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1))
    expect(unenroll).toHaveBeenCalledWith({ factorId: 'f-new' })
  })
})

/* At the sign-in gate the card's heading is the h1, so the steps are h2
   there (h3 would skip a level: axe heading-order). Inside Settings' panel they stay a level under
   the panel's title. */
describe('MfaEnrollForm, heading levels', () => {
  it('draws the steps one level under the heading it sits beneath', async () => {
    started()
    render(<MfaEnrollForm onEnrolled={() => {}} stepLevel={2} />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Get an authenticator app' })).toBeInTheDocument()
    cleanup()
    render(<MfaEnrollForm onEnrolled={() => {}} />)
    expect(await screen.findByRole('heading', { level: 3, name: 'Get an authenticator app' })).toBeInTheDocument()
  })
})
