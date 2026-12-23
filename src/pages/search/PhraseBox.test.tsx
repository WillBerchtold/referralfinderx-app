import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PhraseBox, { ARRIVE_MS, SETTLE_MS } from './PhraseBox'
import { findPlace, placeById, placeLabel, resetPlacesForTests, setZipsForTests } from '../../map/placeIndex'
import { NO_PHRASE as none, type PhraseVocabulary } from '../../lib/phrase'

const lists: PhraseVocabulary = {
  specialties: ['Cardiology', 'Pediatrics'],
  places: [{ id: 'town:5507953000', label: 'Milwaukee' }],
  plans: ['Medicare'],
}

afterEach(() => { cleanup(); vi.useRealTimers(); resetPlacesForTests() })

describe('the phrase box', () => {
  it('applies a phrase as it is typed', () => {
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'cardiologist in Milwaukee' } })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Cardiology', location: 'town:5507953000' })
  })

  it('selects the old search on the click that enters the box, and leaves the caret alone after that', () => {
    render(<PhraseBox vocabulary={lists} current={{ ...none, location: 'town:5507953000' }} onApply={() => {}} />)
    const box = screen.getByRole<HTMLInputElement>('combobox')
    act(() => { box.focus() })
    box.setSelectionRange(2, 2)
    fireEvent.click(box)
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length])
    box.setSelectionRange(2, 2)
    fireEvent.click(box)
    expect([box.selectionStart, box.selectionEnd]).toEqual([2, 2])
  })

  it('waits a moment on words it does not know, then applies the rest and names what it left out', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'pediatrician for tomorrow' } })
    expect(onApply).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Pediatrics' })
    expect(screen.getByRole('status').textContent).toBe('Not used: tomorrow. Filters has more choices.')
  })

  it('keeps the page\'s town for words that name none, and says so; a new place or an empty box lets it go', () => {
    const onApply = vi.fn()
    const page = { ...none, location: 'town:5507953000' }
    const { rerender } = render(<PhraseBox vocabulary={lists} current={page} onApply={onApply} />)
    const box = screen.getByRole<HTMLInputElement>('combobox')
    fireEvent.change(box, { target: { value: 'cardiologist' } })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...page, specialty: 'Cardiology' })
    rerender(<PhraseBox vocabulary={lists} current={{ ...page, specialty: 'Cardiology' }} onApply={onApply} />)
    expect(box.value).toBe('cardiologist')
    expect(screen.getByRole('status').textContent).toBe('Still in Milwaukee.')
    // The town's own chip taken away: nothing is kept any more.
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Cardiology' }} onApply={onApply} />)
    expect(screen.getByRole('status').textContent).toBe('')
    rerender(<PhraseBox vocabulary={lists} current={{ ...page, specialty: 'Cardiology' }} onApply={onApply} />)
    expect(box.value).toBe('cardiologist in Milwaukee')
    fireEvent.change(box, { target: { value: '' } })
    expect(onApply.mock.lastCall?.[0]).toEqual(none)
  })

  it('says which words it left out while the list is open, but not the one a suggestion would finish', () => {
    vi.useFakeTimers()
    render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    fireEvent.change(box, { target: { value: 'pedi tomorrow in Milwaukee' } })
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(screen.getByRole('status').textContent).toBe('Not used: pedi, tomorrow. Filters has more choices.')
    fireEvent.change(box, { target: { value: 'pedi in Milwaukee' } })
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(screen.getByRole('option')).toHaveTextContent('Pediatrics')
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('says what it shows for a condition, and that the directory has none of a specialty or an insurer', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    const box = screen.getByRole('combobox')
    const type = (value: string) => { fireEvent.change(box, { target: { value } }); act(() => { vi.advanceTimersByTime(SETTLE_MS) }) }
    type('high blood pressure')
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Cardiology' })
    expect(screen.getByRole('status').textContent).toBe('High blood pressure: showing Cardiology, which treats this.')
    onApply.mockClear()
    type('counselor')
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('This directory has no offices under Behavioral Health (“counselor”).')
    type('counselor in Milwaukee')
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, location: 'town:5507953000' })
    expect(screen.getByRole('status').textContent).toBe('This directory has no offices under Behavioral Health (“counselor”). Every specialty is shown.')
    type('blue cross')
    expect(screen.getByRole('status').textContent).toBe('No plan in this directory has “Blue Cross” in its name. See every plan in Filters.')
    // Words that start a new search leave the last word's line behind.
    fireEvent.change(box, { target: { value: 'cardiologist' } })
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('names the words it did not use where it could use none', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    const type = (value: string) => { fireEvent.change(box, { target: { value } }); act(() => { vi.advanceTimersByTime(SETTLE_MS) }) }
    type('heart attack')
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByRole('status').textContent).toBe('Not used: heart, attack. Try a specialty, a town, county, state or ZIP code, a plan, or an office’s name.')
  })

  it('leaves an office\'s whole name to the office, though an everyday word in it means a specialty', async () => {
    vi.useFakeTimers()
    const office = { id: 9, name: 'Heart Clinic', detail: 'Cardiology', location: 'town:1' }
    let answer: (hits: typeof office[]) => void = () => {}
    const onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} findOffices={() => new Promise(resolve => { answer = resolve })} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    const type = async (value: string, hits: typeof office[]) => {
      fireEvent.change(box, { target: { value } })
      act(() => { vi.advanceTimersByTime(SETTLE_MS) })
      expect(onApply).not.toHaveBeenCalled()
      await act(async () => answer(hits))
    }
    await type('heart clinic', [office])
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByRole('option')).toHaveTextContent('Heart Clinic')
    await type('heart', [office])
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Cardiology' })
  })

  it('keeps the list open on Enter for a word that fits several specialties, to choose from', () => {
    const onApply = vi.fn()
    const two = { ...lists, specialties: ['Orthopedics', 'Physical Therapy', 'Pediatrics'] }
    render(<PhraseBox vocabulary={two} current={none} onApply={onApply} />)
    const box = screen.getByRole<HTMLInputElement>('combobox')
    fireEvent.focus(box)
    fireEvent.change(box, { target: { value: 'back pain in Milwaukee' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, location: 'town:5507953000' })
    expect(screen.getByRole('status').textContent).toBe('Choose the specialty for “back pain”: Orthopedics or Physical Therapy.')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['OrthopedicsTreats back pain', 'Physical TherapyTreats back pain'])
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Orthopedics', location: 'town:5507953000' })
    expect(box.value).toBe('orthopedics in Milwaukee')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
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

  it('opens the one office whose whole name is typed, though the name holds a specialty, and waits for the names', async () => {
    const office = (id: number, name: string) => ({ id, name, detail: '', location: 'town:1' })
    const known = [office(1, 'Everholt Cardiology'), office(2, 'Everholt Cardiology North'), office(3, 'Hallow Cardiology'), office(4, 'Hallow Cardiology')]
    const findOffices = async (text: string) => known.filter(o => o.name.toLowerCase().includes(text.toLowerCase()))
    const onOffice = vi.fn(), onApply = vi.fn()
    render(<PhraseBox vocabulary={lists} current={none} onApply={onApply} findOffices={findOffices} onOffice={onOffice} />)
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    // Enter before the names have come.
    await act(async () => { fireEvent.change(box, { target: { value: 'everholt cardiology' } }); fireEvent.keyDown(box, { key: 'Enter' }) })
    expect(onOffice.mock.calls).toEqual([[known[0]]])
    // A specialty stays a specialty, and two offices of one name are not one office.
    for (const words of ['cardiology', 'hallow cardiology']) {
      await act(async () => { fireEvent.change(box, { target: { value: words } }) })
      fireEvent.keyDown(box, { key: 'Enter' })
    }
    expect(onOffice).toHaveBeenCalledTimes(1)
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, specialty: 'Cardiology' })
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
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, location: 'zip:02903', within: 10 })
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('waits before moving to a place from the national list, which may be the start of a longer word', () => {
    vi.useFakeTimers()
    const onApply = vi.fn()
    const national: PhraseVocabulary = { ...lists, findPlace: words => (words.join(' ') === 'de' ? { id: 'state:10', from: 0, to: 1 } : null) }
    render(<PhraseBox vocabulary={national} current={none} onApply={onApply} />)
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'de' } })
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'dermatology' } })
    act(() => { vi.advanceTimersByTime(SETTLE_MS) })
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'de' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onApply.mock.lastCall?.[0]).toEqual({ ...none, location: 'state:10' })
  })

  it('keeps the words being typed while the page reaches the search in steps', () => {
    const was = { ...none, specialty: 'Cardiology', location: 'town:5507953000', taking: true }
    const { rerender } = render(<PhraseBox vocabulary={lists} current={was} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.change(box, { target: { value: 'pediatrics' } })
    rerender(<PhraseBox vocabulary={lists} current={{ ...was, taking: false }} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Pediatrics', location: 'town:5507953000' }} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
    // Once there, the box follows the page again.
    rerender(<PhraseBox vocabulary={lists} current={was} onApply={() => {}} />)
    expect(box.value).toContain('Milwaukee')
  })

  it('follows the page again once the search it sent has had time to arrive', () => {
    vi.useFakeTimers()
    const { rerender } = render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.change(box, { target: { value: 'pediatrics' } })
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, location: 'town:5507953000' }} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
    act(() => { vi.advanceTimersByTime(ARRIVE_MS) })
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Cardiology' }} onApply={() => {}} />)
    expect(box.value).toContain('cardiolog')
  })

  it('follows the page again as soon as the search it sent arrives', () => {
    vi.useFakeTimers()
    const { rerender } = render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.change(box, { target: { value: 'pediatrics' } })
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Pediatrics' }} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
    rerender(<PhraseBox vocabulary={lists} current={{ ...none, specialty: 'Cardiology' }} onApply={() => {}} />)
    expect(box.value).toContain('cardiolog')
    act(() => { vi.advanceTimersByTime(ARRIVE_MS) })
    expect(box.value).toContain('cardiolog')
  })

  it('keeps the words being typed when the lists arrive late', () => {
    const was = { ...none, location: 'town:5507953000' }
    const { rerender } = render(<PhraseBox vocabulary={lists} current={was} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    expect(box.value).toBe('in Milwaukee')
    fireEvent.change(box, { target: { value: 'sou' } })
    rerender(<PhraseBox vocabulary={{ ...lists }} current={was} onApply={() => {}} />)
    expect(box.value).toBe('sou')
  })

  it('follows the page forward again to the last search it sent, after Back', () => {
    const before = { ...none, location: 'town:5507953000' }
    const sent = { ...before, specialty: 'Pediatrics' }
    const { rerender } = render(<PhraseBox vocabulary={lists} current={before} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.change(box, { target: { value: 'pediatrics' } })
    rerender(<PhraseBox vocabulary={lists} current={sent} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
    // Back.
    rerender(<PhraseBox vocabulary={lists} current={before} onApply={() => {}} />)
    expect(box.value).toBe('in Milwaukee')
    // Forward.
    rerender(<PhraseBox vocabulary={lists} current={sent} onApply={() => {}} />)
    expect(box.value).toBe('pediatrician in Milwaukee')
    // Words typed after that still stay when the lists arrive late.
    fireEvent.change(box, { target: { value: 'pedi' } })
    rerender(<PhraseBox vocabulary={{ ...lists }} current={sent} onApply={() => {}} />)
    expect(box.value).toBe('pedi')
  })

  it('keeps the words of the search it sent when the lists arrive after it', () => {
    const { rerender } = render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
    const box = screen.getByRole('combobox') as HTMLInputElement
    const sent = { ...none, specialty: 'Pediatrics' }
    fireEvent.change(box, { target: { value: 'pediatrics' } })
    rerender(<PhraseBox vocabulary={lists} current={sent} onApply={() => {}} />)
    rerender(<PhraseBox vocabulary={{ ...lists, specialties: ['Cardiology'] }} current={sent} onApply={() => {}} />)
    expect(box.value).toBe('pediatrics')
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

  describe('on a touch screen', () => {
    const coarse = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q === '(pointer: coarse)', media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as MediaQueryList)
    afterEach(() => { vi.unstubAllGlobals() })
    const touch = (target: Element) => {
      const e = new Event('pointerdown', { bubbles: true }) as Event & { pointerType: string }
      Object.defineProperty(e, 'pointerType', { value: 'touch' })
      fireEvent(target, e)
    }

    it('puts the keyboard away after the Search key, and keeps it on words it could not read', () => {
      coarse(true)
      render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
      const box = screen.getByRole('combobox')
      act(() => { box.focus() })
      fireEvent.change(box, { target: { value: 'zzzz' } })
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(document.activeElement).toBe(box)
      fireEvent.change(box, { target: { value: 'cardiologist in Milwaukee' } })
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(document.activeElement).not.toBe(box)
    })

    it('puts the keyboard away when the map is touched, not when the box itself is', () => {
      coarse(true)
      render(<><PhraseBox vocabulary={lists} current={none} onApply={() => {}} /><div data-testid="map" /></>)
      const box = screen.getByRole('combobox')
      act(() => { box.focus() })
      touch(box)
      expect(document.activeElement).toBe(box)
      touch(screen.getByTestId('map'))
      expect(document.activeElement).not.toBe(box)
    })

    it('keeps the focus after Enter with a mouse and keyboard', () => {
      coarse(false)
      render(<PhraseBox vocabulary={lists} current={none} onApply={() => {}} />)
      const box = screen.getByRole('combobox')
      act(() => { box.focus() })
      fireEvent.change(box, { target: { value: 'cardiologist' } })
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(document.activeElement).toBe(box)
    })
  })
})
