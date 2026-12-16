import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import SpecialtyPicker from './SpecialtyPicker'

/**
 * The office tag cell (`mode="tags"`) offers the standard list's names the
 * clinic has not used yet, under one heading after the clinic's own matches.
 * Fictional data only.
 */

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const HEADING = 'More from the ReferralFinderX list'

const { suggest, requestAddition } = vi.hoisted(() => ({ suggest: vi.fn(), requestAddition: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { suggestVocabulary: suggest, requestAddition } }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'steward' } }) }))

const entry = (canonical: string, extra: Record<string, unknown> = {}) => ({
  key: `service:${canonical.toLowerCase().replace(/\W+/g, '-')}`,
  canonical,
  kind: 'service',
  rule: 'canonical',
  matched: canonical,
  stands_for: [],
  note: '',
  look_alikes: [],
  exact: false,
  ...extra,
})

const CARD_ROWS = [
  entry('Cardiac Rehab'),
  entry('Cardiology', { kind: 'specialty' }),
  entry('Cardiac Surgery'),
  entry('Cardio/Pulm', {
    rule: 'joint',
    stands_for: [{ key: 'a', canonical: 'Cardiology' }, { key: 'b', canonical: 'Pulmonology' }],
  }),
]

type Row = ReturnType<typeof entry>

function answer(q: string): Row[] {
  const probe = q.trim().toLowerCase()
  if (probe === 'card') return CARD_ROWS
  if (probe === 'pt') return [entry('Physical Therapy', { matched: 'PT', exact: true })]
  if (probe === 'tmj') return [entry('Temporomandibular Joint Disorder', { kind: 'condition', matched: 'TMJ', exact: true })]
  if (probe === 'many') return Array.from({ length: 12 }, (_, i) => entry(`Many Service ${i + 1}`, { matched: 'many' }))
  // A full standard name answers itself exactly (the pick path re-checks it).
  for (const r of [...CARD_ROWS, ...answer('pt'), ...answer('tmj')]) {
    if (r.canonical.toLowerCase() === probe) return [{ ...r, matched: r.canonical, exact: true }]
  }
  return []
}

beforeEach(() => {
  suggest.mockReset()
  suggest.mockImplementation(async (_kind: string, q: string) => answer(q))
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
})

const CLINIC = [{ value: 'Cardiac Rehab', count: 4 }, { value: 'Neurology', count: 2 }]

function Harness({
  mode = 'tags' as 'tags' | 'specialties',
  initial = [] as string[],
  options = CLINIC as { value: string; count?: number }[],
  standardList = true,
}) {
  const [value, setValue] = useState(initial)
  return (
    <SpecialtyPicker mode={mode} value={value} onChange={setValue} options={options} ariaLabel="Tags" standardList={standardList} />
  )
}

const typeInto = (input: HTMLElement, text: string) => {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
}

const optionNames = () => screen.getAllByRole('option').map((o) => o.getAttribute('title') ?? o.textContent)

describe('clinic matches first, then the standard list under its heading', () => {
  it('"card" lists the clinic row, then the heading and the library rows not already there', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(screen.getByText(HEADING)).toBeInTheDocument()
    expect(optionNames()[0]).toBe('Cardiac Rehab')
    // Cardiac Rehab is the clinic's own; the joint Cardio/Pulm is left out.
    expect(within(group).getAllByRole('option').map((o) => o.getAttribute('title'))).toEqual(['Cardiology', 'Cardiac Surgery'])
    expect(suggest).toHaveBeenCalledWith('tag', 'card')
  })

  it('a picked name is not offered again (case-insensitive)', async () => {
    render(<Harness initial={['cardiology']} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getAllByRole('option').map((o) => o.getAttribute('title'))).toEqual(['Cardiac Surgery'])
  })

  it('abbreviations find their standard name ("PT", "TMJ")', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'PT')
    let group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getByRole('option', { name: 'Physical Therapy' })).toBeInTheDocument()
    typeInto(input, 'TMJ')
    await waitFor(() => {
      group = screen.getByRole('group', { name: HEADING })
      expect(within(group).getByRole('option', { name: 'Temporomandibular Joint Disorder' })).toBeInTheDocument()
    })
  })

  it('a short form whose standard name has a library row is not offered twice', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'PT')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getByRole('option', { name: 'Physical Therapy' })).toBeInTheDocument()
    const all = screen.getAllByRole('option').map((o) => o.textContent ?? '')
    expect(all.filter((t) => /PT/.test(t) && !/Physical Therapy/.test(t))).toEqual([])
  })

  it('a standard name typed in full keeps its library row and gets no "New" row', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'physical therapy')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getByRole('option', { name: 'Physical Therapy' })).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByText(/New/)).toBeNull()
  })

  it('a clinic name a short form finds stays in view ("PT" → the clinic\'s Physical Therapy)', async () => {
    render(<Harness options={[...CLINIC, { value: 'Physical Therapy', count: 3 }]} />)
    typeInto(screen.getByRole('combobox'), 'PT')
    await waitFor(() => expect(screen.getByRole('option', { name: /Physical Therapy/ })).toBeInTheDocument())
    expect(screen.queryByRole('group', { name: HEADING })).toBeNull()
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('without the opt-in, no library group', async () => {
    render(<Harness standardList={false} />)
    typeInto(screen.getByRole('combobox'), 'card')
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('tag', 'card'))
    await screen.findByRole('option', { name: /Cardiac Rehab/ })
    expect(screen.queryByText(HEADING)).toBeNull()
  })

  it('at most 8 library rows', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'many')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getAllByRole('option')).toHaveLength(8)
  })

  it('with no library rows, no heading', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'neuro')
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('tag', 'neuro'))
    await screen.findByRole('option', { name: /Neurology/ })
    expect(screen.queryByText(HEADING)).toBeNull()
  })
})

describe('library rows show no count', () => {
  it('the clinic row keeps its count, the library rows have none', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(screen.getByRole('option', { name: /Cardiac Rehab/ }).querySelector('.num')?.textContent).toBe('4')
    for (const row of within(group).getAllByRole('option')) expect(row.querySelector('.num')).toBeNull()
  })
})

describe('picking a library row adds its standard name', () => {
  it('a click adds the standard name and clears the typed text', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'PT')
    const group = await screen.findByRole('group', { name: HEADING })
    fireEvent.click(within(group).getByRole('option', { name: 'Physical Therapy' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Physical Therapy' })).toBeInTheDocument())
    expect(input).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Remove PT' })).toBeNull()
    expect(requestAddition).not.toHaveBeenCalled()
  })

  it('arrowing to a library row and pressing Enter adds it', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    await screen.findByRole('group', { name: HEADING })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Cardiac Surgery' })).toBeInTheDocument())
    expect(input).toHaveValue('')
  })

  it('the pick lands even if the re-check of the name fails', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    suggest.mockImplementation(async () => { throw new Error('down') })
    fireEvent.click(within(group).getByRole('option', { name: 'Cardiology' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Cardiology' })).toBeInTheDocument())
    expect(screen.queryByText(/isn’t on our list/)).toBeNull()
  })
})

describe('the group is announced inside the listbox', () => {
  it('role="group" labelled by a role="presentation" heading inside the listbox', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(screen.getByRole('listbox').contains(group)).toBe(true)
    const head = document.getElementById(group.getAttribute('aria-labelledby')!)!
    expect(head).toHaveAttribute('role', 'presentation')
    expect(head).toHaveTextContent(HEADING)
  })

  // On a standard-list picker the "No matches" action is "Add to the request"
  // (the several-names request); the plain path keeps "Ask us to add it".
  it('a name on neither list still says "No matches" and offers "Add to the request"', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to the request' })).toBeInTheDocument()
    expect(screen.queryByText(HEADING)).toBeNull()
  })
})

describe('specialties get the library group too', () => {
  it('mode="specialties" shows the library group too', async () => {
    render(<Harness mode="specialties" />)
    typeInto(screen.getByRole('combobox'), 'card')
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('specialty', 'card'))
    await screen.findByRole('option', { name: /Cardiac Rehab/ })
    expect(await screen.findByRole('group', { name: HEADING })).toBeInTheDocument()
  })
})

describe('a failed look-up shows the clinic matches only', () => {
  it('no heading and no error', async () => {
    suggest.mockImplementation(async () => { throw new Error('down') })
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    await waitFor(() => expect(suggest).toHaveBeenCalled())
    expect(await screen.findByRole('option', { name: /Cardiac Rehab/ })).toBeInTheDocument()
    expect(screen.queryByText(HEADING)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/error|could not/i)).toBeNull()
  })
})
