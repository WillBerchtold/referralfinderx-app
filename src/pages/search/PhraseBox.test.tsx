import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PhraseBox, { SETTLE_MS } from './PhraseBox'
import type { PhraseVocabulary } from '../../lib/phrase'

const lists: PhraseVocabulary = {
  specialties: ['Cardiology', 'Pediatrics'],
  places: [{ id: 'town:5507953000', label: 'Milwaukee' }],
  plans: ['Medicare'],
}
const none = { specialty: null, location: null, plan: null, taking: false }

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the phrase box', () => {
  it('applies a phrase as it is typed', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cardiologist in Milwaukee' } })
    expect(onApply).toHaveBeenLastCalledWith({ specialty: 'Cardiology', location: 'town:5507953000', plan: null, taking: false })
  })

  it('waits a moment on words it does not know, then applies the rest and names what it left out', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pediatrician for tomorrow' } })
    expect(onApply).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(onApply).toHaveBeenLastCalledWith({ ...none, specialty: 'Pediatrics' })
    expect(screen.getByRole('status').textContent).toBe('Not used: tomorrow')
  })

  it('pauses on what looks like a patient’s details and never reads it', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cardiology 123-45-6789' } })
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toMatch(/^Search paused/)
  })

  it('shows the search the page holds when it changes from outside the box', () => {
    const { rerender } = render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Cardiology', location: 'town:5507953000' }} onApply={() => {}} />)
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('cardiologist in Milwaukee')
  })
})
