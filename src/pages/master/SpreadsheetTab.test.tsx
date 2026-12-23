import { MemoryRouter } from 'react-router-dom'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DecompressionStream, ReadableStream } from 'node:stream/web'
import type { ListLoadBody, ListLoadResult } from '../../lib/types'

/**
 * Loading a clinic's own spreadsheet, as a Master sees it: choose the file, see each column beside the field it
 * fills, review the counts and the rows that need a look (by their row in the file), load with one button, then
 * where to see the offices and how to undo. The file itself is never sent: only the chosen columns.
 */

// The browser has both; the test page does not, so Node's own stand in.
Object.assign(globalThis, { DecompressionStream, ReadableStream })

const h = vi.hoisted(() => ({
  listImportState: vi.fn(), previewList: vi.fn(), applyList: vi.fn(), listInsurancePlans: vi.fn(), listInsurers: vi.fn(),
  mapPlaces: vi.fn(), mapSwitch: vi.fn(), exportList: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, api: { ...h } }
})

import SpreadsheetTab from './SpreadsheetTab'

const result = (over: Partial<ListLoadResult> = {}): ListLoadResult => ({
  rows: 3, to_add: 2, already_there: 1, needs_look: 1, towns_added: 1, plans_added: 0, insurance_answers: 0,
  added: 0, applied: false, snapshot_id: null,
  adding: [{ row: 1, name: 'Harbor Example Cardiology', town: 'Providence', state: 'RI' },
    { row: 3, name: 'Bay Example Eye', town: 'Warwick', state: 'RI' }],
  already: [{ row: 3, name: 'Bay Example Eye', reason: 'Same office as row 1 of this spreadsheet.' }],
  look: [{ row: 2, reason: 'No office name.' }],
  blanked: [], unknown_specialties: [], towns_loaded: true, fingerprint: 'x', names: [], new_plans: [], no_town: [], ...over,
})

beforeEach(() => {
  h.listImportState.mockResolvedValue({ offices: 0, can_load: true, towns_loaded: true, states: ['RI'], tags: ['Sleep Study', 'Mohs Surgery'] })
  h.listInsurancePlans.mockResolvedValue([{ id: 7, name: 'Example Health Plan', sort_order: 0, insurer: 'Example Health', line: 'commercial', ref_id: null, hidden: false, from_list: false }])
  h.listInsurers.mockResolvedValue([])
  h.previewList.mockResolvedValue(result())
  h.applyList.mockResolvedValue(result({ added: 2, applied: true, snapshot_id: 's1' }))
  h.mapPlaces.mockResolvedValue({ map_on: false, lookups_on: false, lookups_allowed: true, offices: 2, placed: 0,
    sources: { census: 0, directory: 0, person: 0 }, waiting: 0, cannot_place: 0, reasons: [], problem: null })
})
afterEach(() => {
  cleanup()
  Object.values(h).forEach((fn) => fn.mockReset())
})

const CSV = [
  'Our referral offices,,,,',
  ',,,,',
  'Practice Name,Specialty,"City, State",Phone,Notes',
  'Harbor Example Cardiology,Cardiology,"Providence, RI",(401) 555-0100,call first',
  'Atlantis Example Clinic,Urology,"Atlantis, RI",401-555-0101,',
  'Bay Example Eye,Ophthalmology,"Warwick, RI",401-555-0102,',
].join('\r\n')

/** The shared Select is a button that opens a list: its value reads as the chosen option's words. */
const shown = (el: HTMLElement) => el.textContent?.trim()
function pick(el: HTMLElement, option: string) {
  fireEvent.click(el)
  fireEvent.click(screen.getByRole('option', { name: option }))
}

async function chooseFile(content: BlobPart, name: string) {
  render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
  const button = await screen.findByRole('button', { name: 'Choose a spreadsheet' })
  // The standard tags arrive with the screen, before a person picks a file.
  await act(async () => { await Promise.resolve() })
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  expect(button).toBeInTheDocument()
  fireEvent.change(input, { target: { files: [new File([content], name)] } })
}

/** Review: a file with no specialty column says so first (the screen asks before the review). */
async function review() {
  const button = await screen.findByRole('button', { name: 'Review' })
  const ask = screen.queryByRole('combobox', { name: /Which column holds the specialty/ })
  if (ask) pick(ask, 'This file has no specialty column')
  fireEvent.click(button)
}

describe('Load a spreadsheet', () => {
  it('starts with the file choice, a sample to download, and says the file is read on this computer', async () => {
    render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Choose a spreadsheet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download a sample' })).toBeInTheDocument()
    expect(screen.getByText(/The file is read on this computer/)).toBeInTheDocument()
  })

  it('shows each column beside its field with samples, never takes the notes column, then reviews and loads', async () => {
    await chooseFile(CSV, 'offices.csv')
    // Every column matched: one closed line, opened to see each column beside what it fills; nothing is asked.
    const list = await screen.findByRole('list', { name: 'Your columns' })
    expect(screen.getByText(/Every column was matched/)).toBeInTheDocument()
    expect(screen.getByText('5 columns matched')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Columns to check' })).not.toBeInTheDocument()
    const cards = within(list).getAllByRole('listitem')
    expect(cards.map((c) => shown(within(c).getByRole('combobox', { name: /fills$/ }))))
      .toEqual(['Office name', 'Specialty', 'Town and state ("Providence, RI")', 'Phone', 'Do not load'])
    expect(within(cards[0]).getByText(/Harbor Example Cardiology · Atlantis Example Clinic/)).toBeInTheDocument()
    expect(within(cards[4]).getByRole('combobox')).toBeDisabled()
    expect(within(cards[4]).getByText(/Notes are never loaded/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    await screen.findByText('Review, then load')
    const sent: ListLoadBody = h.previewList.mock.calls[0][0]
    expect(sent.columns).toEqual(['name', 'specialty', 'town', 'state', 'phone'])
    // The Load button comes before the values and the rows that need a look.
    const load = screen.getByRole('button', { name: 'Load 2 offices' })
    expect(load.compareDocumentPosition(screen.getByRole('list', { name: 'Rows that need a look' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(sent.rows[0]).toEqual(['Harbor Example Cardiology', 'Cardiology', 'Providence', 'RI', '401-555-0100'])
    expect(JSON.stringify(sent)).not.toContain('call first')

    // Counts in words, and the row that needs a look by its row in the file (5), not in what was sent (2).
    expect(screen.getByText(/will be added to your directory/).textContent).toBe('2 offices will be added to your directory.')
    expect(screen.getByText(/a look and will be left out/).textContent).toBe('1 row needs a look and will be left out.')
    expect(screen.getByText('Need a look (1)')).toBeInTheDocument()
    const look = screen.getByRole('list', { name: 'Rows that need a look' })
    expect(within(look).getByText('Row 5')).toBeInTheDocument()
    expect(within(look).getByText('No office name.')).toBeInTheDocument()

    // A repeat within the spreadsheet is said as one, not as an office already here.
    expect(screen.getByText(/an office above it/).textContent).toBe('1 row repeats an office above it in the spreadsheet; each office is added once.')
    // A first load into an empty directory says nothing about offices already there.
    expect(screen.queryByText(/already in your directory/)).not.toBeInTheDocument()
    // A row named inside a reason is its row in the file too.
    expect(screen.getByText('Row 6. Same office as row 4 of this spreadsheet.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Load 2 offices' }))
    await screen.findByText('2 offices added to your directory')
    expect(h.applyList).toHaveBeenCalledWith(sent)
    expect(screen.getByRole('link', { name: 'Undo history' })).toHaveAttribute('href', '/catalog?tab=history')
    expect(screen.getByRole('link', { name: 'Find an office' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('button', { name: 'Download the 1 row left out' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Added with a note' })).toBeNull() // every cell was read
    // The done page offers the map's switch, with what is sent and to whom; nothing is switched by the load.
    expect(await screen.findByRole('switch', { name: 'Show your offices on a map' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText(/street addresses of your offices are sent to the U\.S\. Census Bureau/)).toBeInTheDocument()
    expect(h.mapSwitch).not.toHaveBeenCalled()
  })

  it('moves keyboard focus to each new step’s heading, never on opening the tab', async () => {
    render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Choose a spreadsheet' })
    expect(document.activeElement).toBe(document.body)
    cleanup()
    await chooseFile(CSV, 'offices.csv')
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Match the columns'))
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Review, then load'))
  })

  it('a row that looks like patient information stops the load before anything is sent, naming the row only', async () => {
    await chooseFile(`Name,Town,State\nExample Clinic,Providence,RI\nMRN 12345678,Warwick,RI\n`, 'offices.csv')
    const alert = await screen.findByText(/Row 3 of your spreadsheet look/)
    expect(alert.textContent).not.toContain('12345678')
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
    expect(h.previewList).not.toHaveBeenCalled()
  })

  it('asks for the state once, at the top of the review, with the likely state already chosen', async () => {
    await chooseFile(`Name,Town\nExample Clinic,Providence\nBay Example Eye,Warwick\n`, 'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    // The clinic's only state is the likely one, sent without a question first.
    expect(h.previewList.mock.calls[0][0].state).toBe('RI')
    const state = await screen.findByRole('combobox', { name: '2 rows have no state' })
    expect(shown(state)).toBe('Use Rhode Island for 2 rows with no state')
    pick(state, 'Use Massachusetts for 2 rows with no state')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].state).toBe('MA')
  })

  it('the likely state is the one most rows give', async () => {
    await chooseFile(`Name,Location\nA Example,"Tampa, FL"\nB Example,"Miami, FL"\nC Example,"Valdosta, GA"\nD Example,Ocala\n`, 'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    expect(h.previewList.mock.calls[0][0].state).toBe('FL')
    expect(shown(await screen.findByRole('combobox', { name: '1 row has no state' }))).toBe('Use Florida for 1 row with no state')
  })

  it('a file whose every row gives its state sends no state and asks nothing', async () => {
    await chooseFile(`Name,Town,State\nExample Clinic,Providence,RI\n`, 'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    expect(h.previewList.mock.calls[0][0].state).toBeUndefined()
    await screen.findByText('Review, then load')
    expect(screen.queryByText(/no state/)).not.toBeInTheDocument()
  })

  it('matches an insurance column to the clinic plan of that name, and a column can be left out', async () => {
    await chooseFile(`Name,Town,State,Example Health Plan\nExample Clinic,Providence,RI,Y\n`, 'offices.csv')
    const plan = await screen.findByRole('combobox', { name: 'The plan Example Health Plan answers' })
    expect(shown(plan)).toBe('Example Health Plan')
    // Matched to a plan of the clinic's: no question about its lines.
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    expect(h.previewList.mock.calls[0][0].plans).toEqual([{ column: 'Example Health Plan', plan_id: 7 }])
    expect(h.previewList.mock.calls[0][0].columns).toContain('insurer:Example Health Plan')
    expect(screen.queryByRole('list', { name: 'Insurance lines' })).not.toBeInTheDocument()
  })

  it('an insurance column is the clinic’s own plan by its heading, with no list to pick from', async () => {
    await chooseFile(`Name,Town,State,Tarn Mutual,Glimmer Medicare\nExample Clinic,Providence,RI,Y,N\n`, 'offices.csv')
    // Headings the standard list does not know: asked, nothing chosen, until the person says what a Y means.
    await screen.findByRole('list', { name: 'Columns to check' })
    pick(screen.getByRole('combobox', { name: 'What Tarn Mutual fills' }), 'Y is loaded as: “Tarn Mutual” taken')
    pick(screen.getByRole('combobox', { name: 'What Glimmer Medicare fills' }), 'Y is loaded as: “Glimmer Medicare” taken')
    const plan = await screen.findByRole('combobox', { name: 'The plan Tarn Mutual answers' })
    expect(shown(plan)).toBe('Your plan “Tarn Mutual”')
    fireEvent.click(plan)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      ['Your plan “Tarn Mutual”', 'Example Health Plan', 'Do not load this column'])
    fireEvent.click(screen.getByRole('option', { name: 'Your plan “Tarn Mutual”' }))
    await review()
    await screen.findByText('Review, then load')
    expect(h.previewList.mock.calls[0][0].plans).toEqual([
      { column: 'Tarn Mutual', lines: [] }, { column: 'Glimmer Medicare', lines: [] }])
    // An insurer alone does not say its line: one row of ticks, Not sure by default. A heading naming a line is not asked.
    expect(screen.getByRole('group', { name: 'Lines Tarn Mutual covers' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Lines Glimmer Medicare covers' })).not.toBeInTheDocument()
    expect(screen.getByText('Your choice (1)')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Not sure' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Medicaid' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Commercial' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(3))
    expect(h.previewList.mock.calls[2][0].plans[0]).toEqual({ column: 'Tarn Mutual', lines: ['medicaid', 'commercial'] })
    expect(screen.getByText('Each becomes a plan of its own: Tarn Mutual Medicaid, Tarn Mutual Commercial.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load 2 offices' }))
    await waitFor(() => expect(h.applyList).toHaveBeenCalled())
    expect(h.applyList.mock.calls[0][0].plans[0].lines).toEqual(['medicaid', 'commercial'])
  })

  it('one Insurance column listing plans by name becomes a yes for each plan it names', async () => {
    await chooseFile(
      `Name,Town,State,Insurance\nHarbor Example,Providence,RI,"Glimmer Health; Medicaid"\nBay Example,Warwick,RI,Tarn Mutual\n`,
      'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    const sent: ListLoadBody = h.previewList.mock.calls[0][0]
    expect(sent.columns).toEqual(['name', 'town', 'state', 'insurer:Glimmer Health', 'insurer:Medicaid', 'insurer:Tarn Mutual'])
    expect(sent.rows).toEqual([['Harbor Example', 'Providence', 'RI', 'Y', 'Y', ''], ['Bay Example', 'Warwick', 'RI', '', '', 'Y']])
    expect(sent.plans?.map((p) => p.column)).toEqual(['Glimmer Health', 'Medicaid', 'Tarn Mutual'])
  })

  it('sends a Tags column and a Y/N column headed by a standard tag as one tags cell, and a tag answer', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [
        { kind: 'tag', typed: 'Acupunture', state: '', offices: 1, outcome: 'suggest', standard: null, chosen: null,
          ref: '["tag", "", "acupunture"]', suggestions: [{ value: 'Acupuncture', label: 'Acupuncture' }] },
      ],
    }))
    await chooseFile(
      `Name,Town,County,State,Tags,Sleep Study,Example Health Plan\nHarbor Example,Hamilton,Mercer,NJ,Acupunture,Y,Y\nBay Example,Warwick,,RI,,N,N\n`,
      'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    const sent: ListLoadBody = h.previewList.mock.calls[0][0]
    expect(sent.columns).toEqual(['name', 'tags', 'county', 'town', 'state', 'insurer:Example Health Plan'])
    expect(sent.rows).toEqual([['Harbor Example', 'Acupunture; Sleep Study', 'Mercer', 'Hamilton', 'NJ', 'Y'],
      ['Bay Example', '', '', 'Warwick', 'RI', 'N']])
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    expect(within(choice).getByText(/^Acupunture\s*$/).textContent).toBe('TagAcupunture')
    pick(within(choice).getByRole('combobox', { name: 'Acupunture: use' }), 'Use Acupuncture')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].answers).toEqual([{ kind: 'tag', typed: 'Acupunture', ref: '["tag", "", "acupunture"]', choice: 'Acupuncture' }])
  })

  it('shows what was read another way, one answer per value, and sends the answer', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [
        { kind: 'town', typed: 'St Louis', state: 'MO', offices: 3, outcome: 'standard', standard: 'St. Louis', suggestions: [], chosen: null, ref: 't1' },
        { kind: 'specialty', typed: 'PT', state: '', offices: 2, outcome: 'standard', standard: 'Physical Therapy', suggestions: [], chosen: null, ref: 's1' },
        { kind: 'town', typed: 'Hamilton', state: 'NJ', offices: 1, outcome: 'suggest', standard: null, chosen: null, ref: 't2',
          suggestions: [{ value: '3400129100', label: 'Hamilton (Mercer County)' }, { value: '3400129130', label: 'Hamilton (Atlantic County)' }] },
        { kind: 'town', typed: 'Brindle Hollow', state: 'MO', offices: 1, outcome: 'own', standard: null, suggestions: [], chosen: null, ref: 't3' },
      ],
    }))
    await chooseFile(`Name,Town,State,Phone\nHarbor Example,St Louis,Mo.,(314) 555-0100\n`, 'offices.csv')
    await review()
    // Tidied values are one closed line, by kind; the value with a real choice is above it.
    expect((await screen.findByText('Tidied (5)')).closest('summary')?.textContent).toBe('Tidied (5) 1 town, 1 specialty, 2 formats, 1 value kept as your own')
    const tidied = screen.getByRole('region', { name: 'How your values were read' })
    const choice = screen.getByRole('region', { name: 'Your choice' })
    expect(screen.getByText('Your choice (1)')).toBeInTheDocument()
    expect(within(tidied).getByText(/St Louis, MO/).textContent).toBe('TownSt Louis, MO →becomes St. Louis')
    expect(within(tidied).getByText('3 offices')).toBeInTheDocument()
    expect(within(tidied).getByText(/Physical Therapy/)).toBeInTheDocument()
    // Formats read on this computer: state and phone, each with an example.
    expect(within(tidied).getByText(/^Mo\.\s*$/).textContent).toBe('StateMo. →becomes MO')
    expect(within(tidied).getByText(/^\(314\) 555-0100\s*$/).textContent).toBe('Phone(314) 555-0100 →becomes 314-555-0100')
    expect(within(tidied).getByText(/Kept as written, as your own: Brindle Hollow, MO/)).toBeInTheDocument()
    // A double meaning is offered, never applied: kept as typed until accepted.
    const hamilton = within(choice).getByRole('combobox', { name: 'Hamilton, NJ: use' })
    expect(shown(hamilton)).toBe('Keep “Hamilton” as written')
    pick(hamilton, 'Use Hamilton (Mercer County)')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].answers).toEqual([{ kind: 'town', typed: 'Hamilton', ref: 't2', choice: '3400129100' }])
    // A standard name can be declined for the person's own spelling.
    pick(within(tidied).getByRole('combobox', { name: 'St Louis, MO: use' }), 'Keep “St Louis”')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(3))
    expect(h.previewList.mock.calls[2][0].answers).toContainEqual({ kind: 'town', typed: 'St Louis', ref: 't1', choice: 'keep' })
  })

  it('a value or heading named __proto__ or constructor is only a value: answered and sent like any other', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [
        { kind: 'specialty', typed: '__proto__', state: '', offices: 1, outcome: 'suggest', standard: null, chosen: null,
          ref: '__proto__', suggestions: [{ value: 'Cardiology', label: 'Cardiology' }] },
        { kind: 'insurance', typed: 'constructor', state: 'RI', offices: 1, outcome: 'own', standard: null, chosen: null,
          ref: 'constructor', suggestions: [] },
      ],
    }))
    await chooseFile(`Name,Town,State,Specialty,Tarn Mutual,constructor,__proto__,Medicaid\nHarbor Example,Warwick,RI,__proto__,Y,Y,N,Y\n`, 'offices.csv')
    await screen.findByRole('list', { name: 'Columns to check' })
    for (const name of ['Tarn Mutual', 'constructor', '__proto__']) {
      pick(screen.getByRole('combobox', { name: `What ${name} fills` }), `Y is loaded as: “${name}” taken`)
    }
    await review()
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    // Answered as a plan; asked its lines like any plan heading, with nothing chosen: never a function's "length".
    expect(within(choice).getByRole('group', { name: 'Lines constructor covers' })).toBeInTheDocument()
    expect(within(choice).getByText('Kept as one plan, “constructor”.')).toBeInTheDocument()
    pick(within(choice).getByRole('combobox', { name: '__proto__: use' }), 'Use Cardiology')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].answers).toEqual([{ kind: 'specialty', typed: '__proto__', ref: '__proto__', choice: 'Cardiology' }])
    expect(h.previewList.mock.calls[1][0].plans).toEqual([{ column: 'Tarn Mutual', lines: [] }, { column: 'constructor', lines: [] },
      { column: '__proto__', lines: [] }, { column: 'Medicaid', lines: [] }])
  })

  it('an answer shows at once, every control stays usable, and only the newest count is shown', async () => {
    const names = [
      { kind: 'town' as const, typed: 'Hamilton', state: 'NJ', offices: 1, outcome: 'suggest' as const, standard: null, chosen: null, ref: 't2',
        suggestions: [{ value: '3400129100', label: 'Hamilton (Mercer County)' }, { value: '3400129130', label: 'Hamilton (Atlantic County)' }] },
      { kind: 'specialty' as const, typed: 'Cardio', state: '', offices: 1, outcome: 'suggest' as const, standard: null, chosen: null, ref: 's1',
        suggestions: [{ value: 'Cardiology', label: 'Cardiology' }] },
    ]
    h.previewList.mockResolvedValueOnce(result({ look: [], already: [], names, to_add: 1 }))
    await chooseFile(`Name,Town,State,Specialty\nHarbor Example,Hamilton,NJ,Cardio\n`, 'offices.csv')
    await review()
    const tidied = await screen.findByRole('region', { name: 'Your choice' })
    // The first answer's count is slow; the second answer is made before it arrives.
    let slow: (r: ListLoadResult) => void = () => undefined
    h.previewList.mockImplementationOnce(() => new Promise<ListLoadResult>((done) => { slow = done }))
    h.previewList.mockResolvedValueOnce(result({ look: [], already: [], names, to_add: 7 }))
    const town = within(tidied).getByRole('combobox', { name: 'Hamilton, NJ: use' })
    pick(town, 'Use Hamilton (Mercer County)')
    expect(shown(town)).toBe('Use Hamilton (Mercer County)')
    const specialty = within(tidied).getByRole('combobox', { name: 'Cardio: use' })
    expect(specialty).not.toBeDisabled()
    pick(specialty, 'Use Cardiology')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(3))
    expect(h.previewList.mock.calls[2][0].answers).toHaveLength(2)
    await screen.findByText('7 offices')
    // The older count arrives late and is dropped.
    await act(async () => { slow(result({ look: [], already: [], names, to_add: 3 })) })
    expect(screen.getByText('7 offices')).toBeInTheDocument()
    expect(screen.queryByText('3 offices')).not.toBeInTheDocument()
  })

  it('says which columns with data are not loaded, and which columns answer one plan', async () => {
    h.previewList.mockResolvedValue(result({ look: [], already: [],
      combined: [{ plan: 'Medicaid', columns: ['Takes Medicaid?', 'Ins. Accepted'] }], disagree: [{ row: 2, plan: 'Medicaid' }] }))
    await chooseFile(
      `Name,Town,State,Takes Medicaid?,Ins. Accepted,Wait time,Comments\nA Example,Tampa,FL,Y,Medicaid,2 weeks,call first\nB Example,Miami,FL,N,Medicaid,,\n`,
      'offices.csv')
    const note = await screen.findByText(/both answer Medicaid/)
    expect(note.textContent).toContain('Takes Medicaid? and Ins. Accepted both answer Medicaid.')
    // Not a reason to stop: once the file says it has no specialty column, Review is open.
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
    pick(screen.getByRole('combobox', { name: /Which column holds the specialty/ }), 'This file has no specialty column')
    const button = screen.getByRole('button', { name: 'Review' })
    expect(button).not.toBeDisabled()
    fireEvent.click(button)
    // This server names no columns (one older than wait times and ages), so the wait time is not offered or sent.
    expect(await screen.findByText('Not loaded (2)')).toBeInTheDocument()
    expect(screen.getByText(/^Wait time, Comments\. These columns are not loaded/)).toBeInTheDocument()
    expect(screen.getByText(/Takes Medicaid\? and Ins\. Accepted are loaded as one plan, Medicaid; they differ on row 3, left unknown there\./)).toBeInTheDocument()
  })

  it('loads wait times and ages where the server takes them, and says which ages it could not read', async () => {
    h.listImportState.mockResolvedValue({ offices: 0, can_load: true, towns_loaded: true, states: ['RI'], columns: ['wait time', 'ages seen'] })
    h.previewList.mockResolvedValue(result({ look: [], already: [], blanked: [
      { row: 2, name: 'B Example', field: 'ages seen', typed: 'ask', reason: 'These ages could not be read, so they are not loaded.' },
      { row: 2, name: 'B Example', field: 'wait time', typed: '9 months', reason: 'Row 1 says “<2 weeks” for the same office, and that wait is kept.' }] }))
    await chooseFile(`Name,Specialty,Town,State,Wait time,Ages\nA Example,Cardiology,Warwick,RI,<2 weeks,18+\nB Example,Cardiology,Warwick,RI,,ask\n`, 'offices.csv')
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    const sent = h.previewList.mock.calls[0][0] as ListLoadBody
    expect(sent.columns).toEqual(expect.arrayContaining(['wait time', 'ages seen']))
    expect(sent.rows[0]).toEqual(expect.arrayContaining(['<2 weeks', '18+']))
    // Each note has the office, what was typed and why; a row it names is the row of the file.
    const noted = within(await screen.findByRole('list', { name: 'Added with a note' })).getAllByRole('listitem').map((li) => [...li.children].map((p) => p.textContent))
    expect(noted).toEqual([
      ['Row 3 · B Example', 'Ages seen: “ask”. These ages could not be read, so they are not loaded.'],
      ['Row 3 · B Example', 'Wait time: “9 months”. Row 2 says “<2 weeks” for the same office, and that wait is kept.']])
    expect(screen.queryByText(/^Not loaded/)).toBeNull()
    // A server that sends no readings has no list of them.
    expect(screen.queryByRole('region', { name: 'Ages seen' })).toBeNull()
  })

  it('names the same cells again on the page after the load', async () => {
    const loaded = result({ look: [], already: [], blanked: [
      { row: 1, name: 'Harbor Example Cardiology', field: 'wait time', typed: '4', reason: 'This is only a number, with no unit. It is kept as typed.' },
      { row: 2, name: 'Bay Example', field: 'website', typed: 'none yet' }] })
    h.previewList.mockResolvedValue(loaded)
    h.applyList.mockResolvedValue({ ...loaded, added: 2, applied: true, snapshot_id: 's1' })
    const listed = () => within(screen.getByRole('list', { name: 'Added with a note' })).getAllByRole('listitem').map((li) => [...li.children].map((p) => p.textContent))
    await chooseFile(CSV, 'offices.csv')
    await review()
    await screen.findByRole('list', { name: 'Added with a note' })
    const inReview = listed()
    fireEvent.click(screen.getByRole('button', { name: 'Load 2 offices' }))
    await screen.findByText('2 offices added to your directory')
    expect(listed()).toEqual(inReview)
    expect(listed()).toEqual([
      ['Row 4 · Harbor Example Cardiology', 'Wait time: “4”. This is only a number, with no unit. It is kept as typed.'],
      ['Row 5 · Bay Example', 'Website: “none yet”. The website could not be read, so the office is added without it.']])
    expect(screen.getByRole('heading', { name: 'Added, with a note' })).toBeInTheDocument()
  })

  it('shows how each different ages cell was read, the first ones and then the rest', async () => {
    const ages_read = [{ typed: '0 to 3', read_as: 'Children under 3', offices: 4 }, { typed: 'all ages', read_as: 'All ages', offices: 2 },
      ...Array.from({ length: 9 }, (_, i) => ({ typed: `${i + 20}+`, read_as: `Adults ${i + 20} and over`, offices: 1 }))]
    h.previewList.mockResolvedValue(result({ look: [], already: [], ages_read }))
    await chooseFile(CSV, 'offices.csv')
    await review()
    const list = within(await screen.findByRole('region', { name: 'Ages seen' }))
    const lines = () => list.getAllByRole('listitem').map((li) => li.textContent)
    // "all ages" is already in the words an office page uses.
    expect(list.getByRole('heading')).toHaveTextContent('Ages seen (10)')
    expect(lines()).toHaveLength(8)
    expect(lines().slice(0, 2)).toEqual(['“0 to 3” is read as Children under 3 (4 offices)', '“20+” is read as Adults 20 and over (1 office)'])
    fireEvent.click(list.getByRole('button', { name: 'Show the rest (2)' }))
    expect(lines()).toHaveLength(10)
    expect(list.getByRole('button', { name: 'Show fewer' })).toBeInTheDocument()
  })

  it('names a cell an older server could not read, with its row alone', async () => {
    h.previewList.mockResolvedValue(result({ look: [], already: [], blanked: [{ row: 1, field: 'website' }] }))
    await chooseFile(CSV, 'offices.csv')
    await review()
    const noted = await screen.findByRole('list', { name: 'Added with a note' })
    expect(noted).toHaveTextContent('Row 4The website could not be read, so the office is added without it.')
  })

  it('three or more values with one suggestion each get one control that accepts them all', async () => {
    const one = (kind: 'tag' | 'specialty' | 'town', typed: string, value: string, ref: string) => ({
      kind, typed, state: kind === 'town' ? 'RI' : '', offices: 1, outcome: 'suggest' as const, standard: null, chosen: null, ref,
      suggestions: [{ value, label: value }] })
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [one('specialty', 'Cardiolgy', 'Cardiology', 'a'), one('tag', 'Acupunture', 'Acupuncture', 'b'),
        one('town', 'Provdence', '4459000', 'c')],
    }))
    await chooseFile(CSV, 'offices.csv')
    await review()
    const tidied = await screen.findByRole('region', { name: 'Your choice' })
    // Each starts on keeping the value as written.
    expect(shown(within(tidied).getByRole('combobox', { name: 'Cardiolgy: use' }))).toBe('Keep “Cardiolgy” as written')
    fireEvent.click(within(tidied).getByRole('button', { name: 'Use all 3 suggestions' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].answers.map((a: { ref: string; choice: string }) => [a.ref, a.choice]))
      .toEqual([['a', 'Cardiology'], ['b', 'Acupuncture'], ['c', '4459000']])
  })

  it('a heading the insurance list reads as one of its lines is not asked its lines', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [{ kind: 'insurance', typed: 'TennCare', state: '', offices: 1, outcome: 'standard',
        standard: 'TennCare', chosen: null, ref: 'i2', suggestions: [] }, { kind: 'insurance', typed: 'Glimmer Example Health', state: '',
        offices: 1, outcome: 'own', standard: null, chosen: null, ref: 'i3', suggestions: [] }],
    }))
    await chooseFile(`Name,Town,State,TennCare,Glimmer Example Health\nHarbor Example,Nashville,TN,Y,N\n`, 'offices.csv')
    // Neither heading says insurance by itself: each is asked, a plan first among the choices.
    const asked = await screen.findByRole('list', { name: 'Columns to check' })
    const cards = within(asked).getAllByRole('listitem')
    expect(cards.map((c) => c.querySelector('p')?.textContent)).toEqual(['What does “TennCare” hold?', 'What does “Glimmer Example Health” hold?'])
    pick(within(cards[0]).getByRole('combobox', { name: /fills$/ }), 'Y is loaded as: “TennCare” taken')
    pick(within(cards[1]).getByRole('combobox', { name: /fills$/ }), 'Y is loaded as: “Glimmer Example Health” taken')
    await review()
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    expect(within(choice).queryByRole('group', { name: 'Lines TennCare covers' })).toBeNull()
    expect(screen.queryByText(/^TennCare/)).toBeNull()
    // An insurer the list does not know is asked with the plain line words.
    expect(within(choice).getByRole('group', { name: 'Lines Glimmer Example Health covers' })).toBeInTheDocument()
  })

  it('an insurer heading asks its lines, the state\'s first, and sends the lines chosen', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [{ kind: 'insurance', typed: 'Aetna', state: '', offices: 2, outcome: 'suggest', standard: null,
        chosen: null, ref: 'i1', ask_lines: true, suggestions: [
          { value: 'aetna.commercial', label: 'Aetna — Commercial', in_state: true },
          { value: 'aetna.medicare', label: 'Aetna — Medicare', in_state: true },
          { value: 'aetna.medicaid', label: 'Aetna — Medicaid', in_state: false }] }],
    }))
    await chooseFile(`Name,Town,State,Aetna\nHarbor Example,Nashville,TN,Y\nBay Example,Franklin,TN,N\n`, 'offices.csv')
    await review()
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    // One row, by the list's lines (not again with the plain line words); a line outside the state says so.
    expect(within(choice).getAllByRole('group', { name: 'Lines Aetna covers' })).toHaveLength(1)
    const local = within(choice).getByRole('group', { name: 'Lines Aetna covers' })
    expect(within(local).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent))
      .toEqual(['Commercial', 'Medicare', 'Medicaid (not in your state)', 'Not sure'])
    fireEvent.click(within(local).getByRole('checkbox', { name: 'Medicare' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].plans).toEqual([{ column: 'Aetna', ref_ids: ['aetna.medicare'] }])
  })

  it('a name whose plan depends on the state, used in several states, is asked once and kept as written by default', async () => {
    h.previewList.mockResolvedValue(result({
      look: [], already: [], names: [{ kind: 'insurance', typed: 'Medicaid', state: '', offices: 3, outcome: 'own', standard: null,
        chosen: null, ref: 'm1', states: ['FL', 'GA'], ask_state: 2, suggestions: [
          { value: 'state:FL', label: 'Florida Medicaid for all' }, { value: 'each', label: "Each office's own state" }] }],
    }))
    await chooseFile(`Name,Town,State,Medicaid\nHarbor Example,Tampa,FL,Y\nBay Example,Miami,FL,N\nGate Example,Valdosta,GA,Y\n`, 'offices.csv')
    await review()
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    expect(within(choice).getByText('Your offices are in 2 states. Which Medicaid is this?')).toBeInTheDocument()
    const which = within(choice).getByRole('combobox', { name: 'Which Medicaid is this?' })
    expect(shown(which)).toBe('Keep “Medicaid” as written')
    fireEvent.click(which)
    expect(screen.getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Keep “Medicaid” as written', 'Florida Medicaid for all', "Each office's own state"])
    fireEvent.click(screen.getByRole('option', { name: "Each office's own state" }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(h.previewList.mock.calls[1][0].answers).toEqual([{ kind: 'insurance', typed: 'Medicaid', ref: 'm1', choice: 'each' }])
    // Not asked again as an insurer of the clinic's own, and not among the values kept as written.
    expect(within(choice).queryByRole('group', { name: 'Lines Medicaid covers' })).not.toBeInTheDocument()
  })

  it('a heading that says NOT is asked with nothing chosen, and read the way the person says; never among the matched columns', async () => {
    await chooseFile(`Name,Specialty,Town,State,Ins NOT accepted\nHarbor Example,Cardiology,Warwick,RI,"Medicaid, Tarn Mutual"\n`, 'offices.csv')
    const asked = await screen.findByRole('list', { name: 'Columns to check' })
    const card = within(asked).getByRole('listitem')
    expect(card.querySelector('p')?.textContent).toBe('“Ins NOT accepted”: what does a plan named here mean?')
    const fills = within(card).getByRole('combobox', { name: /fills$/ })
    expect(shown(fills)).toBe('Do not load')
    expect(within(screen.getByRole('list', { name: 'Your columns' })).queryByText('Ins NOT accepted')).toBeNull()
    pick(fills, 'Each plan named is loaded as: not taken')
    expect(within(card).getByText('Each plan named is loaded as: not taken', { selector: 'p' })).toBeInTheDocument()
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    const sent: ListLoadBody = h.previewList.mock.calls[0][0]
    expect(sent.columns.slice(-2)).toEqual(['insurer:Medicaid', 'insurer:Tarn Mutual'])
    expect(sent.rows[0].slice(-2)).toEqual(['N', 'N'])
  })

  it('a yes or no heading that is not plain asks what a Y is loaded as; cells that are not plain are counted in the review', async () => {
    await chooseFile(`Name,Specialty,Town,State,Closed to new patients,Spanish\n`
      + `Harbor Example,Cardiology,Warwick,RI,Y,N/A\nBay Example,Cardiology,Cranston,RI,N,Not sure\nCove Example,Cardiology,Cranston,RI,,N/A\n`, 'offices.csv')
    const asked = await screen.findByRole('list', { name: 'Columns to check' })
    const card = within(asked).getByRole('listitem')
    expect(card.querySelector('p')?.textContent).toBe('“Closed to new patients”: what is a Y?')
    const fills = within(card).getByRole('combobox', { name: /fills$/ })
    expect(shown(fills)).toBe('Do not load')
    fireEvent.click(fills)
    expect(screen.getAllByRole('option').slice(0, 2).map((o) => o.textContent))
      .toEqual(['Y is loaded as: taking new patients', 'Y is loaded as: not taking new patients'])
    fireEvent.click(screen.getByRole('option', { name: 'Y is loaded as: not taking new patients' }))
    await review()
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    const sent: ListLoadBody = h.previewList.mock.calls[0][0]
    const at = sent.columns.indexOf('new patients')
    expect(sent.rows.map((r) => r[at])).toEqual(['No', 'Yes', ''])
    // No Spanish cell is a plain answer: none is sent until the person answers them in the review.
    expect(sent.columns).not.toContain('Spanish')
    const choice = await screen.findByRole('region', { name: 'Your choice' })
    const toCheck = within(choice).getByRole('list', { name: 'Answers to check' })
    expect(within(toCheck).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent))
      .toEqual(['Spanish: ‘N/A’, 2 offices'])
    const na = within(toCheck).getByRole('combobox', { name: 'Spanish: N/A' })
    expect(shown(na)).toBe('Leave unknown')
    pick(na, 'Yes')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    const again: ListLoadBody = h.previewList.mock.calls[1][0]
    expect(again.rows.map((r) => r[again.columns.indexOf('Spanish')])).toEqual(['Yes', '', 'Yes'])
  })

  it('says which ZIP codes got their first zero back, and asks about one the state does not have', async () => {
    await chooseFile(`Name,Specialty,Town,State,ZIP\nHarbor Example,Cardiology,Warwick,RI,2886\nBay Example,Cardiology,Cranston,RI,2910\n`
      + `Cove Example,Cardiology,Columbus,OH,4321\n`, 'offices.csv')
    await review()
    expect(await screen.findByText('2 ZIP codes were missing zeros at the front, now put back: 2886 is 02886.')).toBeInTheDocument()
    const zips = (n: number) => {
      const sent: ListLoadBody = h.previewList.mock.calls[n][0]
      return sent.rows.map((r) => r[sent.columns.indexOf('postal code')])
    }
    expect(zips(0)).toEqual(['02886', '02910', ''])
    const asked = screen.getByRole('list', { name: 'ZIP codes to check' })
    expect(within(asked).getByRole('listitem')).toHaveTextContent('ZIP: ‘4321’, OH, 1 office04321 is not a ZIP code in Ohio')
    const choice = within(asked).getByRole('combobox', { name: 'ZIP: 4321, OH' })
    expect(shown(choice)).toBe('Leave it blank')
    pick(choice, 'Use 04321')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    expect(zips(1)).toEqual(['02886', '02910', '04321'])
  })

  it('reads a short ZIP code again when the state of the rows without one is chosen', async () => {
    h.listImportState.mockResolvedValue({ offices: 0, can_load: true, towns_loaded: true, states: ['RI', 'CT'], tags: [] })
    await chooseFile(`Name,Specialty,Town,ZIP\nHarbor Example,Cardiology,Warwick,2886\n`, 'offices.csv')
    await review()
    expect(await screen.findByText('These offices give no state to check it by')).toBeInTheDocument()
    pick(screen.getByRole('combobox', { name: /no state/ }), 'Use Rhode Island for 1 row with no state')
    await waitFor(() => expect(h.previewList).toHaveBeenCalledTimes(2))
    const sent: ListLoadBody = h.previewList.mock.calls[1][0]
    expect(sent.rows[0][sent.columns.indexOf('postal code')]).toBe('02886')
    expect(screen.queryByText('These offices give no state to check it by')).toBeNull()
  })

  it('shows the first 8 values to check, most offices first, and the rest on request', async () => {
    const lines = Array.from({ length: 10 }, (_, i) => `Office ${i} Example,Cardiology,Warwick,RI,Y - note ${i % 10}`)
    await chooseFile(`Name,Specialty,Town,State,New patients\n${lines.join('\n')}\nOffice X Example,Cardiology,Warwick,RI,Y - note 3\n`, 'offices.csv')
    await review()
    const asked = await screen.findByRole('list', { name: 'Answers to check' })
    const items = within(asked).getAllByRole('listitem')
    expect(items).toHaveLength(8)
    expect(items[0].querySelector('p')?.textContent).toBe('New patients: ‘Y - note 3’, 2 offices')
    fireEvent.click(screen.getByRole('button', { name: 'Show the rest (2)' }))
    expect(within(asked).getAllByRole('listitem')).toHaveLength(10)
  })

  it('a row that added a doctor to an office above is said as joined, not as a repeat', async () => {
    h.previewList.mockResolvedValue(result({ joined: 1, look: [], already: [
      { row: 2, name: 'Bay Example Eye', reason: 'Same office as row 1, with another doctor: Sam Bowen is added to it.' }] }))
    await chooseFile(CSV, 'offices.csv')
    await review()
    expect((await screen.findByText(/joined an office above/)).textContent).toBe('1 row joined an office above it and added its doctor.')
    expect(screen.queryByText(/repeats an office above/)).toBeNull()
  })

  it('on a later load, offices already in the directory are one small line', async () => {
    h.listImportState.mockResolvedValue({ offices: 40, can_load: true, towns_loaded: true, states: ['RI'] })
    h.previewList.mockResolvedValue(result({ already_there: 4, already: [
      { row: 1, name: 'A', reason: 'Already in your directory.' }, { row: 2, name: 'B', reason: 'Already in your directory.' },
      { row: 3, name: 'C', reason: 'Already in your directory.' }, { row: 4, name: 'D', reason: 'Already in your directory.' }] }))
    await chooseFile(CSV, 'offices.csv')
    await review()
    expect((await screen.findByText(/already in your directory and will be skipped/)).textContent)
      .toBe('4 rows are already in your directory and will be skipped.')
  })

  it('an old .xls gets one plain sentence saying what to do', async () => {
    await chooseFile(readFileSync(resolve(__dirname, '../../test/sheets/old-format.xls')), 'list.xls')
    expect(await screen.findByText(/save it as an Excel Workbook/)).toBeInTheDocument()
  })

  it('reads the messy workbook a clinic really keeps: the fullest sheet, the header under its title', async () => {
    await chooseFile(readFileSync(resolve(__dirname, '../../test/sheets/messy-referral-list.xlsx')), 'list.xlsx')
    const sheet = await screen.findByRole('combobox', { name: 'Sheet' })
    expect(shown(sheet)).toBe('Referral Offices')
    expect(shown(screen.getByRole('combobox', { name: /Column names are in/ }))).toMatch(/^Row 4: Practice Name, Specialty/)
  })

  it('a server refusal names the row in the file', async () => {
    const { ApiError } = await import('../../lib/api')
    h.previewList.mockRejectedValue(new ApiError(422, 'Row 2 looks like it holds patient information.'))
    await chooseFile(CSV, 'offices.csv')
    await review()
    expect(await screen.findByText('Row 5 looks like it holds patient information.')).toBeInTheDocument()
  })

  it('says plainly when this is not a clinic directory', async () => {
    h.listImportState.mockResolvedValue({ offices: 0, can_load: false, towns_loaded: true, states: [] })
    render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
    expect(await screen.findByText(/Only a clinic’s own directory/)).toBeInTheDocument()
  })
})

describe('downloading the clinic’s whole list', () => {
  const open = async (offices: number, columns?: string[]) => {
    h.listImportState.mockResolvedValue({ offices, can_load: true, towns_loaded: true, states: ['RI'], columns })
    render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Choose a spreadsheet' })
  }

  it.each([
    [['wait time', 'ages seen'], 'notes, ages for one program or one doctor'],
    [undefined, 'notes, wait times, ages seen'],
  ])('says what the file holds and leaves out (server columns: %j)', async (columns, first) => {
    await open(3, columns)
    expect(screen.getByText(/^Every open office with its /)).toHaveTextContent(
      `with its street, phone, fax, doctors${columns ? ', wait time, ages seen' : ''} and insurance, as a CSV file.`)
    const text = screen.getByText(/^Not in the file: /).textContent
    expect(text).toContain(`Not in the file: ${first}, an office’s second and later specialties, `)
    expect(screen.getByText(/^Not in the file: .*closed offices, hidden plans, your own columns and check dates\. This is not a backup\.$/)).toBeInTheDocument()
  })

  it('one button saves the file the server sends, keeps its width meanwhile, and says the file was saved', async () => {
    const file = new Blob(['name\r\n'], { type: 'text/csv' })
    let send: (b: Blob) => void = () => {}
    h.exportList.mockReturnValue(new Promise<Blob>((resolve) => { send = resolve }))
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(212)
    const names: string[] = []
    const made = vi.fn(() => 'blob:list')
    const freed = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download) })
    const { createObjectURL, revokeObjectURL } = URL
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: freed })
    try {
      await open(1204)
      const button = screen.getByRole('button', { name: 'Download your list' })
      fireEvent.click(button)
      expect(button).toHaveTextContent('Downloading')
      expect(button).toBeDisabled()
      expect(button).toHaveStyle({ minWidth: '212px' })
      expect(screen.queryByText(/^Saved as/)).toBeNull()
      send(file)
      expect(await screen.findByRole('status')).toHaveTextContent('Saved as referralfinderx-offices.csv.')
      expect(names).toEqual(['referralfinderx-offices.csv'])
      expect(button).toHaveTextContent('Download your list')
      expect(h.exportList).toHaveBeenCalledTimes(1)
      expect(made).toHaveBeenCalledWith(file)
      expect(screen.queryByText('The list was not downloaded')).toBeNull()
    } finally {
      Object.assign(URL, { createObjectURL, revokeObjectURL })
      click.mockRestore()
      width.mockRestore()
    }
  })

  it('loaded again, the file is sent as the clinic’s own, each plan by its whole name and no line asked', async () => {
    h.listInsurancePlans.mockResolvedValue([{ id: 7, name: 'Harbor A' }, { id: 8, name: 'Harbor A+' }])
    await open(3)
    const own = readFileSync(resolve(__dirname, '../../test/sheets/own-list.csv'), 'utf8')
      .replace('insurer:Harbor Example Plan', 'insurer:Harbor A+').replace('insurer:Non-Medicaid', 'insurer:Harbor A')
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File([own], 'own.csv')] } })
    await review()
    const body = h.previewList.mock.calls[0][0] as ListLoadBody
    expect(body.own_list).toBe(true)
    expect(body.plans?.filter((p) => p.plan_id)).toEqual([{ column: 'Harbor A+', plan_id: 8 }, { column: 'Harbor A', plan_id: 7 }])
    expect(body.columns).toContain('insurer:Takes Medicaid?')
  })

  it('says so when it fails, and the button works again', async () => {
    const { ApiError } = await import('../../lib/api')
    h.exportList.mockRejectedValueOnce(new ApiError(429, 'Could not download the list. Try again in a minute.'))
      .mockRejectedValueOnce(new TypeError('network error'))
    await open(3)
    fireEvent.click(screen.getByRole('button', { name: 'Download your list' }))
    expect(await screen.findByText('Could not download the list. Try again in a minute.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download your list' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Download your list' }))
    expect(await screen.findByText('The download stopped before it finished. Try again.')).toBeInTheDocument()
  })

  it('is not offered while the directory has no offices', async () => {
    await open(0)
    expect(screen.queryByRole('button', { name: 'Download your list' })).toBeNull()
  })
})
