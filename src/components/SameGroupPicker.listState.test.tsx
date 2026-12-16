import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'

// "Another site
// of…" never says a list is open when none is drawn, and never says "No
// matches" before the answer for the typed text has come back. Fictional names.

const listOffices = vi.fn()
vi.mock('../lib/api', () => ({ api: { listOffices: (...a: unknown[]) => listOffices(...a) } }))

import SameGroupPicker from './SameGroupPicker'

afterEach(() => { cleanup(); vi.useRealTimers(); listOffices.mockReset() })

const box = () => document.querySelector('input[role="combobox"]') as HTMLInputElement

describe('the same-group picker\'s list state', () => {
  it('focused with nothing typed it stays collapsed and draws no list', () => {
    render(<span id="lbl">Another site of…</span>)
    render(<SameGroupPicker officeId={1} value={null} onChange={() => {}} labelledBy="lbl" />)
    fireEvent.focus(box())
    fireEvent.click(box())
    expect(box().getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById('cl-same-listbox')).toBeNull()
  })

  it('says nothing until its answer arrives, then lists the offices; "No matches" only after an empty answer', async () => {
    vi.useFakeTimers()
    let answer: (v: unknown) => void = () => {}
    listOffices.mockImplementation(() => new Promise((r) => { answer = r }))
    render(<SameGroupPicker officeId={1} value={null} onChange={() => {}} labelledBy="lbl" />)
    fireEvent.focus(box())
    fireEvent.change(box(), { target: { value: 'Harbor' } })
    expect(document.body.textContent).not.toContain('No matches')
    await act(async () => { vi.advanceTimersByTime(400) })
    expect(listOffices).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).not.toContain('No matches')
    expect(box().getAttribute('aria-expanded')).toBe('false')
    await act(async () => {
      answer({ rows: [{ id: 7, provider_name: 'Hartlemere View Pediatrics', location: 'Caledonia' }], total: 1 })
    })
    expect(document.querySelectorAll('#cl-same-listbox [role="option"]')).toHaveLength(1)
    expect(box().getAttribute('aria-expanded')).toBe('true')

    // An unrelated text: the old rows go, and still no "No matches" until its own answer.
    fireEvent.change(box(), { target: { value: 'Zz' } })
    expect(document.body.textContent).not.toContain('No matches')
    await act(async () => { vi.advanceTimersByTime(400) })
    await act(async () => { answer({ rows: [], total: 0 }) })
    expect(document.body.textContent).toContain('No matches for “Zz”.')
  })
})
