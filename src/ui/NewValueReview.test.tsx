import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import NewValueReview from './NewValueReview'
import type { NewValue } from '../lib/types'

afterEach(cleanup)

const value = (over: Partial<NewValue> = {}): NewValue => ({
  field: 'specialty', value: 'Cardiolgy', kind: 'specialty',
  suggestions: [{ value: 'Cardiology', similarity: 0.92 }], also_pending: 0, ...over,
})

describe('NewValueReview', () => {
  it('names each value by kind and offers the existing name in plain words', () => {
    render(<NewValueReview values={[value(), value({ field: 'location', kind: 'location', value: 'Sample Town', suggestions: [] })]} remap={{}} onRemap={vi.fn()} />)
    expect(screen.getByText('Adds two new names to the directory')).toBeInTheDocument()
    expect(screen.getByText('New specialty')).toBeInTheDocument()
    expect(screen.getByText('New town')).toBeInTheDocument()
    expect(screen.getByLabelText('Correct “Cardiolgy”')).toBeInTheDocument()
    expect(screen.getByText('Nothing like it is on the list yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Remap|catalog/i)).toBeNull()
  })

  it('shows a correction struck through beside its replacement', () => {
    render(<NewValueReview values={[value()]} remap={{ specialty: 'Cardiology' }} onRemap={vi.fn()} />)
    expect(screen.getByText('“Cardiolgy”')).toHaveClass('struck')
    expect(screen.getAllByText('Cardiology').length).toBeGreaterThan(0)
  })

  it('renders nothing when there is nothing new', () => {
    const { container } = render(<NewValueReview values={[]} remap={{}} onRemap={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
