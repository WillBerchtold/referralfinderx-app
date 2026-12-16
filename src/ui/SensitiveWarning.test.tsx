import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import SensitiveWarning from './SensitiveWarning'
import type { Refusal } from '../lib/phiGuard'

afterEach(cleanup)

const ssnRefusal: Refusal = {
  field: 'notes',
  kinds: ['ssn'],
  message: 'Not saved. This looks like a Social Security number. Take it out and try again.',
}

describe('SensitiveWarning standing line', () => {
  it('is always rendered, even with no text and no refusal', () => {
    render(<SensitiveWarning text="" />)
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })

  it('is still rendered when the text has a live-advisory match', () => {
    render(<SensitiveWarning text="patient Alvarez" />)
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })

  it('is still rendered alongside a refusal', () => {
    render(<SensitiveWarning text="123-45-6789" refusal={ssnRefusal} />)
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('SensitiveWarning refusal', () => {
  it('renders nothing extra when refusal is absent', () => {
    render(<SensitiveWarning text="" />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders the refusal message as an alert that needs no dismissal', () => {
    render(<SensitiveWarning text="123-45-6789" refusal={ssnRefusal} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(ssnRefusal.message)
    // No button anywhere near it -- there is no close control to find.
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('disappears once the caller clears it (the text having changed)', () => {
    const { rerender } = render(<SensitiveWarning text="123-45-6789" refusal={ssnRefusal} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()

    // The caller's onChange is what clears the refusal when the text changes
    // (see phiGuard.ts and every guarded form) -- this is that state update,
    // reflected here as a rerender with refusal cleared.
    rerender(<SensitiveWarning text="a clean note" refusal={null} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // The standing line survives the clear.
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('SensitiveWarning live advisory', () => {
  it('still flags a match while typing, advisory only', () => {
    render(<SensitiveWarning text="patient Alvarez" />)
    expect(screen.getByText('Looks like a patient name')).toBeInTheDocument()
  })

  it('shows nothing extra for clean text', () => {
    render(<SensitiveWarning text="call the front desk" />)
    expect(screen.queryByText(/Looks like/)).not.toBeInTheDocument()
  })
})
