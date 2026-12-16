import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import VerifiedPanel, { formatCheckedDate, sameValue } from './VerifiedPanel'
import type { ChangeRequestVerification } from '../lib/types'

// The check beside a change request. A verified field
// shows the checked value and the insurance credit line with the check's
// date; anything else says "Not confirmed yet" with no credit line, and a
// field that still read a value (differs) shows that value. No URL, no
// quote, no host, no standalone "RFX" anywhere in the document.

afterEach(cleanup)

const verification = (over: Partial<ChangeRequestVerification> = {}): ChangeRequestVerification => ({
  state: 'returned',
  checked_at: '2026-10-07T14:30:00Z',
  fields: [],
  ...over,
})

const CREDIT = 'Verified by the ReferralFinderX data hygiene engine\u00a0· 7 Oct 2026'

/** The credit line is several text runs; match the whole of it. */
const creditLines = () =>
  screen.queryAllByText((_c, el) => el?.textContent === CREDIT).filter((el) => el.tagName === 'P')

describe('VerifiedPanel', () => {
  it('a verified field shows the checked value and the credit line', () => {
    render(
      <VerifiedPanel
        verification={verification({ fields: [{ field: 'phone', status: 'verified', value: '(262) 555-0100' }] })}
      />,
    )
    expect(screen.getByText('(262) 555-0100')).toBeInTheDocument()
    const lines = creditLines()
    expect(lines).toHaveLength(1)
    expect(lines[0].classList.contains('hint')).toBe(true)
  })

  it('an unconfirmed field says Not confirmed yet and carries no credit line', () => {
    render(
      <VerifiedPanel
        verification={verification({ fields: [{ field: 'fax', status: 'could_not_verify', value: '' }] })}
      />,
    )
    expect(screen.getByText('Not confirmed yet')).toBeInTheDocument()
    expect(screen.queryByText(/Verified by the/)).toBeNull()
  })

  it('a differs field shows what was read beside Not confirmed yet, still with no credit line', () => {
    render(
      <VerifiedPanel
        verification={verification({ fields: [{ field: 'fax', status: 'differs', value: '(262) 555-0199' }] })}
      />,
    )
    const panel = screen.getByLabelText('Verification')
    expect(within(panel).getByText('Not confirmed yet')).toBeInTheDocument()
    expect(within(panel).getByText('(262) 555-0199')).toBeInTheDocument()
    expect(within(panel).queryByText(/Verified by the/)).toBeNull()
  })

  it('a mixed panel credits only the verified field', () => {
    render(
      <VerifiedPanel
        verification={verification({
          fields: [
            { field: 'phone', status: 'verified', value: '(262) 555-0100' },
            { field: 'fax', status: 'differs', value: '(262) 555-0199' },
          ],
        })}
      />,
    )
    expect(creditLines()).toHaveLength(1)
    expect(screen.getByText('Not confirmed yet')).toBeInTheDocument()
  })

  it('reads the check date in America/New_York, not UTC', () => {
    // 01:30 UTC is still the 7th in New York (21:30 EDT).
    expect(formatCheckedDate('2026-10-08T01:30:00Z')).toBe('7 Oct 2026')
    render(
      <VerifiedPanel
        verification={verification({
          checked_at: '2026-10-08T01:30:00Z',
          fields: [{ field: 'phone', status: 'verified', value: '(262) 555-0100' }],
        })}
      />,
    )
    expect(creditLines()).toHaveLength(1)
  })

  it('prints a checked_at that is not a date as it arrived', () => {
    expect(formatCheckedDate('not-a-date')).toBe('not-a-date')
    render(
      <VerifiedPanel
        verification={verification({
          checked_at: 'not-a-date',
          fields: [{ field: 'phone', status: 'verified', value: '(262) 555-0100' }],
        })}
      />,
    )
    expect(screen.getByText('(262) 555-0100')).toBeInTheDocument()
  })

  it('renders nothing when the job has returned no fields', () => {
    const { container } = render(<VerifiedPanel verification={verification()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('the document carries no standalone RFX and no source_url', () => {
    render(
      <VerifiedPanel
        verification={verification({
          fields: [
            { field: 'phone', status: 'verified', value: '(262) 555-0100' },
            { field: 'website', status: 'differs', value: 'https://sample-clinic.example' },
            { field: 'fax', status: 'could_not_verify', value: '' },
          ],
        })}
      />,
    )
    // The product name inside the credit line stays; a bare RFX must not.
    expect(document.body.textContent).not.toMatch(/\bRFX\b/)
    expect(document.body.textContent).not.toMatch(/source_url/)
  })
})

// A checked value that differs from the typed one must say so: "Phone
// 262-555-0172 · Verified by ..." above a typed 262-555-0171 with nothing
// saying they differ would leave remapping by hand to a second request.
describe('VerifiedPanel against the typed change', () => {
  const differing = verification({
    checked_at: '2026-10-08T14:30:00Z',
    fields: [{ field: 'phone', status: 'verified', value: '262-555-0172' }],
  })
  // One line says what the change says, rather than a sentence printing the
  // checked value twice; the checked value stays on top with its credit line.
  const SAYS = 'This change says 262-555-0171.'
  const saysLine = () => screen.queryByText((_c, el) => el?.tagName === 'SPAN' && el.textContent === SAYS)

  it('compares phones on their digits', () => {
    expect(sameValue('phone', '(262) 555-0171', '262.555.0171')).toBe(true)
    expect(sameValue('fax', '+1 262 555 0171', '262-555-0171')).toBe(true)
    expect(sameValue('phone', '262-555-0172', '262-555-0171')).toBe(false)
    expect(sameValue('provider_name', 'Sample  Clinic', 'sample clinic')).toBe(true)
  })

  it('a differing value says both values in plain words, and keeps one credit line', () => {
    render(<VerifiedPanel verification={differing} typed={{ phone: '262-555-0171' }} />)
    expect(saysLine()).not.toBeNull()
    expect(screen.getByText('262-555-0172')).toBeInTheDocument()
    expect(screen.queryByText(/Matches this change/)).toBeNull()
    expect(screen.queryAllByText(/Verified by the/)).toHaveLength(1)
    // No onTake (a decided request, or a reader who cannot decide): no button.
    expect(screen.queryByRole('button', { name: 'Use the checked value' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/\bRFX\b/)
  })

  it('a matching value says Matches this change, even printed differently', () => {
    render(
      <VerifiedPanel
        verification={verification({ fields: [{ field: 'phone', status: 'verified', value: '(262) 555-0171' }] })}
        typed={{ phone: '262-555-0171' }}
        onTake={vi.fn()}
      />,
    )
    expect(screen.getByText('Matches this change.')).toBeInTheDocument()
    expect(saysLine()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Use the checked value' })).toBeNull()
  })

  it('a field the change did not type says neither', () => {
    render(<VerifiedPanel verification={differing} typed={{ fax: '262-555-0173' }} onTake={vi.fn()} />)
    expect(saysLine()).toBeNull()
    expect(screen.queryByText(/Matches this change/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Use the checked value' })).toBeNull()
  })

  // The choice is a `take` for the field (the API contract), never the
  // checked value itself.
  it('"Use the checked value" takes the checked value for that field', () => {
    const onTake = vi.fn()
    render(<VerifiedPanel verification={differing} typed={{ phone: '262-555-0171' }} take={{}} onTake={onTake} />)
    fireEvent.click(screen.getByRole('button', { name: 'Use the checked value' }))
    expect(onTake).toHaveBeenCalledWith('phone', 'verified')
  })

  it('once used, says Approving writes the checked value, and Undo clears it', () => {
    const onTake = vi.fn()
    render(
      <VerifiedPanel
        verification={differing}
        typed={{ phone: '262-555-0171' }}
        take={{ phone: 'verified' }}
        onTake={onTake}
      />,
    )
    expect(screen.getByText('Approving writes the checked value.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use the checked value' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo: keep 262-555-0171' }))
    expect(onTake).toHaveBeenCalledWith('phone', null)
  })

  it('a job still queued or checking says Being checked', () => {
    for (const state of ['queued', 'checking']) {
      render(<VerifiedPanel verification={verification({ state, checked_at: null })} />)
      const panel = screen.getByLabelText('Verification')
      expect(within(panel).getByText('Being checked')).toBeInTheDocument()
      // The merged hint, with the one allowed turnaround.
      expect(within(panel).getByText('You can approve once the check is back. We aim to check it within 1 business day.'))
        .toBeInTheDocument()
      cleanup()
    }
  })

  it('an empty job in any other state shows nothing', () => {
    const { container } = render(<VerifiedPanel verification={verification({ state: 'cancelled' })} />)
    expect(container).toBeEmptyDOMElement()
  })
})
