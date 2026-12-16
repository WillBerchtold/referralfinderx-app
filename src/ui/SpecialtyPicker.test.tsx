import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import SpecialtyPicker from './SpecialtyPicker'

afterEach(cleanup)

// jsdom has no scrollIntoView (SearchSelect's test stubs the same hole;
// the product is untouched): moving the highlight calls it.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

/* The `GET /vocabulary/suggest` shapes the API returns: the typed text naming an entry — a known spelling like OBGYN included —
 * answers `exact: true`. `note` is a string, `""` when the entry has none. */

const OBGYN = {
  key: 'specialty:obstetrics-and-gynecology',
  canonical: 'Obstetrics and Gynecology',
  kind: 'specialty',
  rule: 'canonical',
  matched: 'OBGYN',
  stands_for: [],
  note: '',
  look_alikes: [],
  exact: true,
}

const PT_OT = {
  key: 'joint:pt-ot',
  canonical: 'PT/OT',
  kind: 'specialty',
  rule: 'joint',
  matched: 'PT/OT',
  stands_for: [
    { key: 'specialty:physical-therapy', canonical: 'Physical Therapy' },
    { key: 'specialty:occupational-therapy', canonical: 'Occupational Therapy' },
  ],
  note: '',
  look_alikes: [],
  exact: true,
}

const ALLERGY = {
  key: 'specialty:allergy',
  canonical: 'Allergy',
  kind: 'specialty',
  rule: 'canonical',
  matched: 'Allergy',
  stands_for: [],
  note: 'Allergy is the specialty. Allergy shots are the procedure Allergy Immunotherapy. '
    + 'Hay fever is the condition Seasonal Allergies; ENT offices treat it too.',
  look_alikes: [
    { key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure' },
    { key: 'condition:seasonal-allergies', canonical: 'Seasonal Allergies', kind: 'condition' },
    { key: 'specialty:ent', canonical: 'ENT', kind: 'specialty' },
  ],
  exact: true,
}

const HEME = {
  key: 'specialty:hematology',
  canonical: 'Hematology',
  kind: 'specialty',
  rule: 'canonical',
  matched: 'Hematology',
  stands_for: [],
  note: '',
  look_alikes: [],
  exact: true,
}

const HEME_ONC = {
  key: 'joint:hematology-and-oncology',
  canonical: 'Hematology and Oncology',
  kind: 'specialty',
  rule: 'joint',
  matched: 'Hematology and Oncology',
  stands_for: [
    { key: 'specialty:hematology', canonical: 'Hematology' },
    { key: 'specialty:oncology', canonical: 'Oncology' },
  ],
  note: '',
  look_alikes: [],
  exact: true,
}

const GI = {
  key: 'specialty:gastroenterology',
  canonical: 'Gastroenterology',
  kind: 'specialty',
  rule: 'canonical',
  matched: 'GI',
  stands_for: [],
  note: '',
  look_alikes: [],
  exact: true,
}

const EATING = {
  key: 'condition:eating-disorders',
  canonical: 'Eating Disorders',
  kind: 'condition',
  rule: 'canonical',
  matched: 'Eating Disorders',
  stands_for: [],
  note: 'Name the specific eating disorder in the office’s notes, not as another condition.',
  look_alikes: [],
  exact: true,
}

const { suggest, requestAddition } = vi.hoisted(() => ({ suggest: vi.fn(), requestAddition: vi.fn() }))

vi.mock('../lib/api', () => ({ api: { suggestVocabulary: suggest, requestAddition } }))
// The request route is Advanced and up; the per-level cases are in SpecialtyPicker.roles.test.tsx.
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'steward' } }) }))

suggest.mockImplementation(async (_kind: string, q: string) => {
  const probe = q.trim().toLowerCase()
  if (probe === 'pt/ot') return [PT_OT]
  if (probe === 'obgyn') return [OBGYN]
  if (probe === 'allerg' || probe === 'allergy') {
    return [
      ALLERGY,
      { ...ALLERGY, key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure', matched: 'Allergy Immunotherapy', note: '', look_alikes: [], exact: false },
      { ...ALLERGY, key: 'test:allergy-skin-testing', canonical: 'Allergy Skin Testing', kind: 'test', matched: 'Allergy Skin Testing', note: '', look_alikes: [], exact: false },
      { ...ALLERGY, key: 'condition:seasonal-allergies', canonical: 'Seasonal Allergies', kind: 'condition', matched: 'Seasonal Allergies', note: '', look_alikes: [], exact: false },
    ]
  }
  if (probe === 'hematology and oncology') return [HEME_ONC]
  if (probe === 'eating disorders') return [EATING]
  if (probe === 'hematology') return [HEME]
  if (probe === 'gastroenterology') return [GI]
  return []
})

const defaultSuggestImpl = suggest.getMockImplementation()!
afterEach(() => { suggest.mockImplementation(defaultSuggestImpl) })

const OPTIONS = [
  'Physical Therapy',
  'Occupational Therapy',
  'Hematology',
  'Oncology',
  'Obstetrics and Gynecology',
  'Allergy Skin Testing',
  'Allergy Immunotherapy',
  'Seasonal Allergies',
  'Eating Disorders',
  'Neurology',
].map((value) => ({ value }))

function Harness({
  mode = 'specialties' as 'specialties' | 'tags',
  initial = [] as string[],
  startNotes = '',
  onGoToNotes = () => {},
  onNotesAdded,
}: {
  mode?: 'specialties' | 'tags'
  initial?: string[]
  startNotes?: string
  onGoToNotes?: () => void
  onNotesAdded?: (words: string) => void
}) {
  const [value, setValue] = useState(initial)
  const [notes, setNotes] = useState(startNotes)
  return (
    <div>
      <SpecialtyPicker
        mode={mode}
        value={value}
        onChange={setValue}
        options={OPTIONS}
        notes={notes}
        onNotesChange={setNotes}
        onGoToNotes={onGoToNotes}
        onNotesAdded={onNotesAdded}
        ariaLabel="Specialties"
        placeholder="Search the list…"
      />
      <p data-testid="notes-value">{notes}</p>
    </div>
  )
}

function typeInto(input: HTMLElement, text: string) {
  fireEvent.change(input, { target: { value: text } })
}

describe('SpecialtyPicker main', () => {
  it('marks Main only with two, Make main reorders, × removes', () => {
    render(<Harness initial={['Hematology', 'Oncology']} />)
    expect(screen.getByText('Main')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make Oncology the main specialty' }))
    const chips = screen.getAllByText(/Hematology|Oncology/).filter((el) => el.tagName === 'SPAN')
    expect(chips[0].textContent).toContain('Oncology')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Hematology' }))
    expect(screen.queryByText('Hematology')).not.toBeInTheDocument()
    expect(screen.queryByText('Main')).not.toBeInTheDocument()
  })

  it('shows no Main and no Make main with one', () => {
    render(<Harness initial={['Hematology']} />)
    expect(screen.queryByText('Main')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Make .* the main specialty/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Hematology' })).toBeInTheDocument()
  })

  it('tags mode never marks a main, even with two', () => {
    render(<Harness mode="tags" initial={['Lymphedema', 'Wound Care']} />)
    expect(screen.queryByText('Main')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Make .* the main specialty/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Lymphedema' })).toBeInTheDocument()
  })
})

describe('SpecialtyPicker joints', () => {
  it('PT/OT Enter adds two chips with the line', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'PT/OT')
    expect(await screen.findByText('Adds two: Physical Therapy and Occupational Therapy')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Physical Therapy' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Remove Occupational Therapy' })).toBeInTheDocument()
    expect(screen.getByText(/“PT\/OT” is two specialties, so it was added as two/)).toBeInTheDocument()
    expect(screen.getByText(/The first one named is the main one/)).toBeInTheDocument()
  })

  it('a joint name lists the joint row and its component rows with their counts', async () => {
    render(
      <SpecialtyPicker
        mode="specialties"
        value={[]}
        onChange={() => {}}
        options={[
          { value: 'Hematology', count: 14 },
          { value: 'Oncology', count: 22 },
          { value: 'Cardiology', count: 9 },
        ]}
        ariaLabel="Specialties"
      />,
    )
    typeInto(screen.getByRole('combobox'), 'Hematology and Oncology')
    expect(await screen.findByText('Adds two: Hematology and Oncology')).toBeInTheDocument()
    const rows = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(rows).toHaveLength(3)
    // The joint row first, with no office count; then the two it stands
    // for, each with its count; the query names neither component, so without
    // pinning they would be filtered out.
    expect(rows[0]).toHaveTextContent('Hematology and Oncology')
    expect(rows[0].querySelector('.num')).toBeNull()
    expect(rows[1]).toHaveTextContent('Hematology')
    expect(rows[1].querySelector('.num')).toHaveTextContent('14')
    expect(rows[2]).toHaveTextContent('Oncology')
    expect(rows[2].querySelector('.num')).toHaveTextContent('22')
  })
})

describe('SpecialtyPicker counts', () => {
  const COUNTED = [
    { value: 'Hematology', count: 14 },
    { value: 'Oncology', count: 22 },
  ]

  it('shows the office count beside each name by default', () => {
    render(<SpecialtyPicker mode="specialties" value={[]} onChange={() => {}} options={COUNTED} ariaLabel="Specialties" />)
    fireEvent.focus(screen.getByRole('combobox'))
    const rows = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(rows[0].querySelector('.num')).toHaveTextContent('14')
    expect(rows[1].querySelector('.num')).toHaveTextContent('22')
  })

  it('hides every count with showCounts false (Search passes it while a criterion is on)', () => {
    render(
      <SpecialtyPicker mode="specialties" value={[]} onChange={() => {}} options={COUNTED} ariaLabel="Specialties" showCounts={false} />,
    )
    fireEvent.focus(screen.getByRole('combobox'))
    const rows = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Hematology')
    for (const row of rows) expect(row.querySelector('.num')).toBeNull()
    expect(screen.getByRole('listbox')).not.toHaveTextContent('14')
  })
})

describe('SpecialtyPicker names we use', () => {
  it('OBGYN becomes the name we use, with the notes action appending once', async () => {
    const onNotesAdded = vi.fn()
    render(<Harness startNotes="Fax referrals to the main desk." onNotesAdded={onNotesAdded} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'OBGYN')
    await screen.findByRole('option', { name: /OBGYN/ }) // the known spelling is offered once suggest has answered
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Obstetrics and Gynecology' })).toBeInTheDocument())
    expect(screen.queryByText('OBGYN')).toBeNull()
    expect(screen.getByText(/We use the name/)).toBeInTheDocument()
    const add = screen.getByRole('button', { name: 'Add “OBGYN” to the notes' })
    fireEvent.click(add)
    await waitFor(() => expect(screen.getByTestId('notes-value')).toHaveTextContent('Fax referrals to the main desk. OBGYN'))
    expect(screen.getByText(/“OBGYN” added to the notes/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add “OBGYN” to the notes' })).toBeNull()
    // The confirmation reads inline in the same line, and the caller
    // is told the added words for the Notes-box highlight.
    const line = screen.getByText(/“OBGYN” added to the notes/).closest('p')!
    expect(line.className).toContain('kn')
    expect(line.textContent).toContain('We use the name')
    expect(onNotesAdded).toHaveBeenCalledWith('OBGYN')
  })

  it('flashNotesWords marks the appended words for about 3 s without focus or selection', async () => {
    vi.useFakeTimers()
    try {
      const { flashNotesWords } = await import('../lib/notesFlash')
      render(<div><textarea id="notes-box" defaultValue="Fax referrals to the main desk. OBGYN" /></div>)
      const box = screen.getByRole('textbox') as HTMLTextAreaElement
      const sel = [box.selectionStart, box.selectionEnd]
      flashNotesWords('notes-box', 'OBGYN')
      // A layer over the box, not the box's own selection: focus and selection stay as they were.
      expect(document.activeElement).not.toBe(box)
      expect([box.selectionStart, box.selectionEnd]).toEqual(sel)
      const layer = document.querySelector('[data-notes-mark]')
      expect(layer?.getAttribute('aria-hidden')).toBe('true')
      expect(layer?.textContent).toBe('Fax referrals to the main desk. OBGYN')
      expect(layer?.querySelector('mark')?.textContent).toBe('OBGYN')
      // After 3 s the mark is gone; the words stay.
      vi.advanceTimersByTime(3000)
      expect(document.querySelector('[data-notes-mark]')).toBeNull()
      expect(box.value).toBe('Fax referrals to the main desk. OBGYN')
    } finally {
      vi.useRealTimers()
    }
  })

  it('an unknown term is offered no "Use" row and is never saved as typed: the list says no matches and offers one button', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask us to add it' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Lymphedema clinic/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
    expect(screen.queryByText(/a reviewer will look at it/)).toBeNull()
  })

  it('a fast Enter, before suggest has answered, never picks the typed row and saves nothing', async () => {
    requestAddition.mockReset()
    suggest.mockClear()
    let answer!: (rows: unknown[]) => void
    suggest.mockImplementation(() => new Promise((r) => { answer = r }))
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Lymphedema clinic')
    // the typed words are not offered as a row while suggest is out
    expect(screen.queryByRole('option', { name: /Lymphedema clinic/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
    expect(requestAddition).not.toHaveBeenCalled()
    await waitFor(() => expect(suggest).toHaveBeenCalled())
    answer([])
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ask us to add it' })).toBeInTheDocument()
    suggest.mockImplementation(defaultSuggestImpl)
  })

  it('a fast Enter on a listed name still picks that standard suggestion', async () => {
    suggest.mockImplementation(() => new Promise((r) => { setTimeout(() => r([]), 400) }))
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Neurolo')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Neurology' })).toBeInTheDocument())
    suggest.mockImplementation(defaultSuggestImpl)
  })

  it('Ask us to add it sends kind specialty with the typed words and shows a plain sent line', async () => {
    requestAddition.mockReset()
    requestAddition.mockResolvedValue({ ticket_id: 1, ref: 'T-1', kind: 'specialty' })
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The request also carries the technical details note.
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Lymphedema clinic', tech_details: expect.any(Object) }))
    expect(await screen.findByText('Sent to ReferralFinderX.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask us to add it' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
  })

  it('a refused request says so plainly and offers Try again', async () => {
    requestAddition.mockReset()
    requestAddition.mockRejectedValue(new Error('down'))
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    expect(await screen.findByText(/Could not send that\./)).toBeInTheDocument()
    requestAddition.mockResolvedValue({})
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Sent to ReferralFinderX.')).toBeInTheDocument()
    expect(requestAddition).toHaveBeenCalledTimes(2)
  })

  it('a known spelling and a listed name still add; only standard names are offered', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Neurology')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Neurology' })).toBeInTheDocument())
    typeInto(input, 'OBGYN')
    expect(await screen.findByRole('option', { name: /OBGYN/ })).toBeInTheDocument()
  })

  it('the subspecialty cell never saves a typed name off the list: no typed row, one Ask us to add it button', async () => {
    requestAddition.mockReset()
    requestAddition.mockResolvedValue({})
    render(<Harness mode="tags" />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Lymphedema clinic/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    await waitFor(() =>
      // The request also carries the technical details note.
      expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Tag: Lymphedema clinic', tech_details: expect.any(Object) }))
  })
})

describe('SpecialtyPicker look-alike hints', () => {
  it('reads the note under the active option through the input, never the option', async () => {
    render(<Harness mode="tags" />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'allerg')
    // Row 0 is the "Use allerg" create row, then Skin Testing (no note):
    // move down to Allergy Immunotherapy, which the look-alike note names.
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    await waitFor(() => expect(input.getAttribute('aria-describedby')).toBeTruthy())
    const describedBy = input.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    const note = document.getElementById(describedBy!)
    expect(note?.textContent).toContain('Allergy is the specialty')
    for (const option of screen.getAllByRole('option')) {
      expect(option).not.toHaveAttribute('aria-describedby')
    }
  })

  it('Eating Disorders shows the prompt with Go to notes', async () => {
    const goToNotes = vi.fn()
    render(<Harness mode="tags" onGoToNotes={goToNotes} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Eating Disorders')
    fireEvent.keyDown(input, { key: 'Enter' })
    const prompt = await screen.findByRole('note')
    expect(prompt).toHaveTextContent('Name the specific eating disorder in the office’s notes')
    const go = screen.getByRole('button', { name: 'Go to notes' })
    // Green and bold, as drawn — never the plain underlined link.
    expect(go).toHaveClass('go-notes')
    fireEvent.click(go)
    expect(goToNotes).toHaveBeenCalledTimes(1)
  })
})

describe('SpecialtyPicker unknown line', () => {
  it('a listed option outside the shared vocabulary shows no reviewer line', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Neurology')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Neurology' })).toBeInTheDocument())
    expect(screen.queryByText(/isn’t a name we use yet/)).toBeNull()
  })

  it('while suggest fails, a name not on the list is not saved as typed (specialties or subspecialties)', async () => {
    suggest.mockImplementation(async () => { throw new Error('suggest down') })
    try {
      render(<Harness mode="tags" />)
      const input = screen.getByRole('combobox')
      typeInto(input, 'CardiologyPlus')
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(screen.queryByRole('button', { name: 'Remove CardiologyPlus' })).toBeNull()
      cleanup()
      render(<Harness />)
      typeInto(screen.getByRole('combobox'), 'CardiologyPlus')
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      expect(screen.queryByRole('button', { name: 'Remove CardiologyPlus' })).toBeNull()
    } finally {
      suggest.mockImplementation(defaultSuggestImpl!)
    }
  })
})

describe('SpecialtyPicker commit state', () => {
  it('reopening after PT/OT Enter shows no "Adds two" row', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'PT/OT')
    expect(await screen.findByText('Adds two: Physical Therapy and Occupational Therapy')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Physical Therapy' })).toBeInTheDocument())
    fireEvent.click(input)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Specialties' })).toBeInTheDocument())
    expect(screen.queryByText('Adds two: Physical Therapy and Occupational Therapy')).toBeNull()
  })

  it('two picks before suggest resolves keep both chips', async () => {
    let release!: (rows: unknown[]) => void
    const gate = new Promise<unknown[]>((resolve) => { release = resolve })
    suggest.mockImplementation(async () => gate)
    try {
      render(<Harness />)
      const input = screen.getByRole('combobox')
      typeInto(input, 'Hematology')
      fireEvent.keyDown(input, { key: 'Enter' })
      typeInto(input, 'Oncology')
      fireEvent.keyDown(input, { key: 'Enter' })
      release([])
      await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Hematology' })).toBeInTheDocument())
      expect(screen.getByRole('button', { name: 'Remove Oncology' })).toBeInTheDocument()
    } finally {
      suggest.mockImplementation(defaultSuggestImpl!)
    }
  })
})

describe('SpecialtyPicker tags cap', () => {
  it('tags mode adds a listed name past ten', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Tag ${i + 1}`)
    render(<Harness mode="tags" initial={ten} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'Oncology')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Oncology' })).toBeInTheDocument())
  })
})

describe('SpecialtyPicker known line look', () => {
  it('the known line wraps with the name in bold ink', async () => {
    const { container } = render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'OBGYN')
    await screen.findByRole('option', { name: /OBGYN/ })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByText(/We use the name/)).toBeInTheDocument())
    const line = screen.getByText(/We use the name/).closest('p')!
    expect(line).toHaveClass('quiet', 'kn')
    expect(container.querySelector('.kn b')?.textContent).toBe('Obstetrics and Gynecology')
  })
})

describe('SpecialtyPicker without notes', () => {
  it('the known line reads only "We use the name X.", with no button', async () => {
    const NoNotes = () => {
      const [value, setValue] = useState<string[]>([])
      return (
        <SpecialtyPicker
          mode="specialties"
          value={value}
          onChange={setValue}
          options={OPTIONS}
          ariaLabel="Specialties"
        />
      )
    }
    render(<NoNotes />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'OBGYN')
    await screen.findByRole('option', { name: /OBGYN/ })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Obstetrics and Gynecology' })).toBeInTheDocument())
    expect(screen.getByText(/We use the name/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add “OBGYN” to the notes' })).toBeNull()
  })
})

describe('SpecialtyPicker canonical case', () => {
  it('a known canonical typed in another case is added with its canonical case', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'gastroenterology')
    await screen.findByRole('option', { name: /gastroenterology/i })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Gastroenterology' })).toBeInTheDocument())
    expect(screen.queryByText(/isn’t a name we use yet/)).toBeNull()
  })
})
