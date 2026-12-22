import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import { pickTown } from '../test/townPicks'
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// A new town in a waiting request is corrected by
// picking the town from the list. The correction carries the town's ids
// under the request's town keys (`town`/`place`, or `locations.<i>.town`/
// `.place` for one site), beside the text the reviewer reads; ids are never
// drawn. A town the API refuses is said as written at the picker.

afterEach(cleanup)

const base = {
  affected: [], offices: [], status: 'Pending', submitted_by: 'Jordan', processed_by: null, processed_at: null,
  rejection_reason: '', created_at: '2026-10-27T12:00:00Z',
} as const

const ONE: ChangeRequest = {
  ...base,
  id: 'cr-geo-1', change_type: 'add_office', office_id: null, office_ids: [],
  payload: { provider_name: 'Plumbrook Street Pediatrics', specialty: 'Pediatrics', location: 'Jamaca Plain' },
  changes_summary: 'New office: Plumbrook Street Pediatrics',
  new_values: [{ field: 'location', value: 'Jamaca Plain', kind: 'location', suggestions: [], also_pending: 0 }],
} as unknown as ChangeRequest

const SITES: ChangeRequest = {
  ...base,
  id: 'cr-geo-2', change_type: 'add_offices', office_id: null, office_ids: [],
  payload: {
    provider_name: 'Hartlemere Lane Cardiology', specialty: 'Cardiology',
    locations: [{ location: 'Fort Atkinson', region: '', town: 'town:5505573760' }, { location: 'Bostn', region: '' }],
  },
  changes_summary: 'New practice: Hartlemere Lane Cardiology — 2 locations',
  new_values: [{ field: 'locations.1.location', value: 'Bostn', kind: 'location', suggestions: [], also_pending: 0 }],
} as unknown as ChangeRequest

const TEXT_UPDATE: ChangeRequest = {
  ...base,
  id: 'cr-geo-3', change_type: 'update', office_id: 7, office_ids: [7],
  offices: [{ id: 7, provider_name: 'Mossmere Pond Dermatology', location: 'Waukesha' }],
  payload: { location: 'Waukesha' },
  changes_summary: 'Town',
  new_values: [],
} as unknown as ChangeRequest

const TEXT_SITES: ChangeRequest = {
  ...base,
  id: 'cr-geo-4', change_type: 'add_offices', office_id: null, office_ids: [],
  payload: {
    provider_name: 'Elm Row Podiatry', specialty: 'Podiatry',
    locations: [{ location: 'New Berlin', region: '' }, { location: 'Caledonia', region: '' }, { location: 'Fort Atkinson', region: '', town: 'town:5505573760' }],
  },
  changes_summary: 'New practice: Elm Row Podiatry — 3 locations',
  new_values: [],
} as unknown as ChangeRequest

const { approve, rows } = vi.hoisted(() => ({ approve: vi.fn(), rows: { list: [] as unknown[] } }))

vi.mock('../lib/api', () => ({
  api: {
    listChangeRequests: vi.fn(() => Promise.resolve(rows.list)),
    myChangeRequests: vi.fn(() => Promise.resolve(rows.list)),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    approveChangeRequest: approve,
    rejectChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Riley', role: 'owner' } }),
  hasRole: () => true,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

beforeEach(() => {
  approve.mockReset()
  approve.mockResolvedValue({})
})

async function open(req: ChangeRequest, picker: string | RegExp = 'File it under') {
  rows.list = [req]
  render(<ReviewQueue />)
  const title = (req.payload.provider_name as string | undefined) ?? req.offices[0].provider_name
  fireEvent.click(await screen.findByText(title))
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findAllByRole('combobox', { name: picker })
  // The town list has landed.
  await waitFor(() => expect(within(dialog).getAllByRole('combobox', { name: picker }).length).toBeGreaterThan(0))
  await new Promise((r) => setTimeout(r, 0))
  return dialog
}

async function approveIt(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(approve).toHaveBeenCalled())
  return approve.mock.calls[0][1] as Record<string, string>
}

describe('the review queue files a new town from the list', () => {
  it('a new town reads with a Town picker, not the old “use instead” select', async () => {
    const dialog = await open(ONE)
    expect(within(dialog).getByRole('combobox', { name: 'File it under' })).toHaveTextContent('Add “Jamaca Plain” as it is')
    expect(within(dialog).queryByRole('combobox', { name: /Correct/ })).toBeNull()
  })

  it('picking Whiteaker sends the town keys beside the corrected text', async () => {
    const dialog = await open(ONE)
    pickTown(0, 'Whit', 'Whiteaker (Eugene)', 'File it under')
    // The row reads the correction in words.
    expect(within(dialog).getAllByText('Whiteaker (Eugene)').length).toBeGreaterThan(0)
    expect(dialog.textContent).not.toMatch(/town:|place:/)
    const remap = await approveIt(dialog)
    expect(remap).toEqual({
      location: 'Whiteaker (Eugene)',
      town: 'town:4103907000',
      place: 'place:4103907000:whiteaker',
    })
  })

  it('one site of several is filed by its own keys', async () => {
    const dialog = await open(SITES)
    pickTown(0, 'Eugene', 'Eugene', 'File it under')
    const remap = await approveIt(dialog)
    expect(remap).toEqual({ 'locations.1.location': 'Eugene', 'locations.1.town': 'town:4103907000' })
  })

  it('approving with no pick sends no town key (the text is approved as typed)', async () => {
    const dialog = await open(ONE)
    const remap = await approveIt(dialog)
    expect(remap).toEqual({})
  })

  it('a refused town is said as written at the picker, and the request stays', async () => {
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    approve.mockRejectedValue(new ApiError(400, 'That place is not part of the town chosen.'))
    const dialog = await open(ONE)
    pickTown(0, 'Whit', 'Whiteaker (Eugene)', 'File it under')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
    const alert = await within(dialog).findByText('That place is not part of the town chosen.')
    expect(alert.closest('[role=alert]')).not.toBeNull()
    expect(within(dialog).getByRole('combobox', { name: 'File it under' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('the typed town keys of a request are never listed as details', async () => {
    const dialog = await open(SITES)
    expect(dialog.textContent).not.toMatch(/town:5505573760/)
  })
})

describe('a town typed as text, with no town id, is filed from the list before approving', () => {
  it('reads the official town list', async () => {
    await open(TEXT_UPDATE, 'Town from the list')
    const { api } = await import('../lib/api') as unknown as { api: { listPlaces: ReturnType<typeof vi.fn> } }
    expect(api.listPlaces).toHaveBeenCalledWith({ scope: 'reference' })
  })

  it('an update: a Town picker under its Town line; picking the same town sends its id, the words unstruck', async () => {
    const dialog = await open(TEXT_UPDATE, 'Town from the list')
    const picker = within(dialog).getByRole('combobox', { name: 'Town from the list' })
    expect(picker).toHaveTextContent('Keep “Waukesha” as typed')
    expect(picker.closest('[data-file-town]')?.closest('dl')).not.toBeNull()
    pickTown(0, 'Waukesha', 'Waukesha', 'Town from the list')
    expect(dialog.querySelector('.struck')).toBeNull()
    const remap = await approveIt(dialog)
    expect(remap).toEqual({ location: 'Waukesha', town: 'town:5513359000' })
  })

  it('a request that already names its town by id gets no picker', async () => {
    rows.list = [{ ...TEXT_UPDATE, payload: { location: 'Waukesha', town: 'town:5513359000' } } as unknown as ChangeRequest]
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Mossmere Pond Dermatology'))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('button', { name: 'Approve' })
    expect(within(dialog).queryByRole('combobox', { name: 'Town from the list' })).toBeNull()
  })

  it('a decided request gets no picker', async () => {
    rows.list = [{ ...TEXT_UPDATE, status: 'Approved' } as unknown as ChangeRequest]
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Mossmere Pond Dermatology'))
    const dialog = await screen.findByRole('dialog')
    await new Promise((r) => setTimeout(r, 0))
    expect(within(dialog).queryByRole('combobox', { name: /Town from the list/ })).toBeNull()
  })

  it('several sites: one picker per text-only site, each filed by its own keys', async () => {
    const dialog = await open(TEXT_SITES, /^Town from the list for/)
    const pickers = within(dialog).getAllByRole('combobox', { name: /^Town from the list for/ })
    expect(pickers.map((p) => p.getAttribute('aria-labelledby') && document.getElementById(p.getAttribute('aria-labelledby')!)?.textContent))
      .toEqual(['Town from the list for New Berlin', 'Town from the list for Caledonia'])
    pickTown(0, 'Caledonia', 'Caledonia', 'Town from the list for Caledonia')
    const remap = await approveIt(dialog)
    expect(remap).toEqual({ 'locations.1.location': 'Caledonia', 'locations.1.town': 'town:5510174300' })
  })

  it('a refusal naming one location shows under that location only', async () => {
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    approve.mockRejectedValue(new ApiError(400, 'locations.1.town: That town is not on the list yet. Pick one from the list, or ask for it to be added.'))
    const dialog = await open(TEXT_SITES, /^Town from the list for/)
    pickTown(0, 'New Berlin', 'New Berlin', 'Town from the list for New Berlin')
    pickTown(0, 'Caledonia', 'Caledonia', 'Town from the list for Caledonia')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
    await within(dialog).findByText('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
    expect(within(dialog).getByRole('combobox', { name: 'Town from the list for New Berlin' })).not.toHaveAttribute('aria-invalid')
    expect(within(dialog).getByRole('combobox', { name: 'Town from the list for Caledonia' })).toHaveAttribute('aria-invalid', 'true')
    expect(dialog.textContent).not.toMatch(/locations\.1/)
  })
})
