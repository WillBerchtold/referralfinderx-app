import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PhraseBox, { SETTLE_MS } from './PhraseBox'
import { findPlace, placeById, placeLabel, resetPlacesForTests, setZipsForTests } from '../../map/placeIndex'
import type { PhraseVocabulary } from '../../lib/phrase'

const lists: PhraseVocabulary = {
  specialties: ['Cardiology', 'Pediatrics'],
  places: [{ id: 'town:5507953000', label: 'Milwaukee' }],
  plans: ['Medicare'],
}
const none = { specialty: null, location: null, plan: null, taking: false }

afterEach(() => { cleanup(); vi.useRealTimers(); resetPlacesForTests() })

describe('the phrase box', () => {
  it('applies a phrase as it is typed', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'cardiologist in Milwaukee' } })
    expect(onApply.mock.lastCall?.[0]).toEqual({ specialty: 'Cardiology', location: 'town:5507953000', plan: null, taking: false })
  })

  it('waits a moment on words it does not know, then applies the rest and names what it left out', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'pediatrician for tomorrow' } })
    expect(onApply).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Pediatrics' })
    expect(screen.getByRole('status').textContent).toBe('Not used: tomorrow')
  })

  it('pauses on what looks like a patient’s details and never reads it', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'cardiology 123-45-6789' } })
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toMatch(/^Search paused/)
  })

  it('shows the search the page holds when it changes from outside the box', () => {
    const { rerender } = render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Cardiology', location: 'town:5507953000' }} onApply={() => {}} />)
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('cardiologist in Milwaukee')
  })

  it('suggests as it is typed; arrow keys and Enter pick, Escape closes', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    fireEvent.change(box, { target: { value: 'pedi' } })
    const options = screen.getAllByRole('option')
    expect(options.map(o => o.textContent)).toEqual(['PediatricsSpecialty'])
    expect(box.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(box.getAttribute('aria-activedescendant')).toBe(options[0].id)
    expect(options[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Pediatrics' })
    expect((box as HTMLInputElement).value).toBe('pediatrician')
    fireEvent.change(box, { target: { value: 'cardio' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(box.getAttribute('aria-expanded')).toBe('false')
  })

  it('suggests offices by name: a pick, or the name and Enter, opens the office', async () => {
    const office = { id: 7, name: 'Hallowmere Clinic', detail: 'Ophthalmology · Milwaukee, WI', location: 'Milwaukee, WI' }
    const findOffices = vi.fn(async (text: string) => (office.name.toLowerCase().includes(text.toLowerCase()) ? [office] : []))
    const onOffice = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} findOffices={findOffices} onOffice={onOffice} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    await act(async () => { fireEvent.change(box, { target: { value: 'Hallowmere Clinic' } }) })
    const option = screen.getByRole('option')
    expect(option.textContent).toContain('Hallowmere Clinic')
    fireEvent.click(option)
    expect(onOffice).toHaveBeenLastCalledWith(office)
    await act(async () => { fireEvent.change(box, { target: { value: 'hallowmere' } }) })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onOffice).toHaveBeenCalledTimes(2)
  })

  it('reads a bare ZIP code as a place, never as a patient’s number', () => {
    setZipsForTests('0', { '02903': [-71.41, 41.819] })
    const onApply = vi.fn()
    const zips: PhraseVocabulary = {
      ...lists,
      findPlace: (words, filler) => {
        const m = findPlace(null, words, filler)
        return m && { id: m.place.id, from: m.from, to: m.to }
      },
      placeLabel: id => { const p = placeById(id); return p ? placeLabel(p) : undefined },
    }
    render(<PhraseBox vocabulary={zips} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '02903' } })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, location: 'zip:02903' })
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('makes one step for Back per typing: the first search adds it, the rest replace it', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'cardiology' } })
    fireEvent.change(box, { target: { value: 'cardiology in milwaukee' } })
    expect(onApply.mock.calls.map(c => c[1])).toEqual([false, true])
    fireEvent.blur(box)
    fireEvent.change(box, { target: { value: 'pediatrics in milwaukee' } })
    expect(onApply.mock.lastCall?.[1]).toBe(false)
  })
})
