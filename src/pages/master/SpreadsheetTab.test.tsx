import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  look: [{ row: 2, reason: 'The town was not found in Rhode Island. Check its spelling.' }],
  blanked: [], unknown_specialties: [], towns_loaded: true, fingerprint: 'x', ...over,
})

beforeEach(() => {
  h.listImportState.mockResolvedValue({ offices: 0, can_load: true, towns_loaded: true, states: ['RI'] })
  h.listInsurancePlans.mockResolvedValue([{ id: 7, name: 'Example Health Plan', sort_order: 0, insurer: 'Example Health', line: 'commercial', ref_id: null, hidden: false, from_list: false }])
  h.listInsurers.mockResolvedValue([])
  h.previewList.mockResolvedValue(result())
  h.applyList.mockResolvedValue(result({ added: 2, applied: true, snapshot_id: 's1' }))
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
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  expect(button).toBeInTheDocument()
  fireEvent.change(input, { target: { files: [new File([content], name)] } })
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
    const list = await screen.findByRole('list', { name: 'Your columns' })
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
    expect(sent.rows[0]).toEqual(['Harbor Example Cardiology', 'Cardiology', 'Providence', 'RI', '401-555-0100'])
    expect(JSON.stringify(sent)).not.toContain('call first')

    // Counts in words, and the row that needs a look by its row in the file (5), not in what was sent (2).
    expect(screen.getByText(/will be added to your directory/).textContent).toBe('2 offices will be added to your directory.')
    expect(screen.getByText(/a look and will be left out/).textContent).toBe('1 row needs a look and will be left out.')
    const look = screen.getByRole('list', { name: 'Rows that need a look' })
    expect(within(look).getByText('Row 5')).toBeInTheDocument()
    expect(within(look).getByText(/not found in Rhode Island/)).toBeInTheDocument()

    // A repeat within the spreadsheet is said as one, not as an office already here.
    expect(screen.getByText(/an office above it/).textContent).toBe('1 row repeats an office above it in the spreadsheet; each office is added once.')
    expect(screen.queryByText(/already in your directory and will not be changed/)).not.toBeInTheDocument()
    // A row named inside a reason is its row in the file too.
    expect(screen.getByText('Row 6. Same office as row 4 of this spreadsheet.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Load 2 offices' }))
    await screen.findByText('2 offices added to your directory')
    expect(h.applyList).toHaveBeenCalledWith(sent)
    expect(screen.getByRole('link', { name: 'Undo history' })).toHaveAttribute('href', '/catalog?tab=history')
    expect(screen.getByRole('link', { name: 'Find an office' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('button', { name: 'Download the 1 row left out' })).toBeInTheDocument()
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

  it('asks for the state once when the spreadsheet has none, picking the clinic’s only state', async () => {
    await chooseFile(`Name,Town\nExample Clinic,Providence\n`, 'offices.csv')
    const state = await screen.findByRole('combobox', { name: 'State for these offices' })
    await waitFor(() => expect(shown(state)).toBe('Rhode Island'))
    pick(state, 'Massachusetts')
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    expect(h.previewList.mock.calls[0][0].state).toBe('MA')
  })

  it('matches an insurance column to the clinic plan of that name, and a column can be left out', async () => {
    await chooseFile(`Name,Town,State,Example Health Plan\nExample Clinic,Providence,RI,Y\n`, 'offices.csv')
    const plan = await screen.findByRole('combobox', { name: 'The plan Example Health Plan answers' })
    expect(shown(plan)).toBe('Example Health Plan')
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    await waitFor(() => expect(h.previewList).toHaveBeenCalled())
    expect(h.previewList.mock.calls[0][0].plans).toEqual([{ column: 'Example Health Plan', plan_id: 7 }])
    expect(h.previewList.mock.calls[0][0].columns).toContain('insurer:Example Health Plan')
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
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    expect(await screen.findByText('Row 5 looks like it holds patient information.')).toBeInTheDocument()
  })

  it('says plainly when this is not a clinic directory', async () => {
    h.listImportState.mockResolvedValue({ offices: 0, can_load: false, towns_loaded: true, states: [] })
    render(<MemoryRouter><SpreadsheetTab /></MemoryRouter>)
    expect(await screen.findByText(/Only a clinic’s own directory/)).toBeInTheDocument()
  })
})
