import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

// The wizard's copy and answer labels. Every name here is synthetic.

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Sample Specialty', count: 3 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ name: 'Sample Plan' }])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(() => Promise.resolve({})),
  },
  ApiError: class ApiError extends Error {},
}))
// Held clinic: no `release1` on the profile, so every screen renders the
// default markup.
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

function pick(name: string, value: string) {
  const box = screen.getByRole('combobox', { name })
  fireEvent.change(box, { target: { value } })
  fireEvent.keyDown(box, { key: 'Enter' })
}

async function toLocations(specialty: string) {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Sample Hartlemere Clinic' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByRole('combobox', { name: 'Specialty' })
  // The lists land before a value is picked, so "known" is judged against them.
  await screen.findByText('Choose from the list.')
  pick('Specialty', specialty)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
}

describe('OfficeWizard: field wording', () => {
  // No Region box and no line about it; the county comes with the town.
  it('asks no Region on the Locations step: the county comes with the town', async () => {
    await toLocations('Sample Specialty')
    expect(screen.queryByText('Region is your clinic’s own grouping.')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Region' })).toBeNull()
    pickTown(0, 'Sample Town')
    expect(screen.getByText('Kenosha County')).toBeInTheDocument()
  })

  it('offers the answers in words, with "Spanish spoken"', async () => {
    await toLocations('Sample Specialty')
    pickTown(0, 'Sample Town')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByLabelText('Notes')
    expect(screen.getByText('Spanish spoken')).toBeInTheDocument()
    expect(screen.queryByText('Spanish-speaking')).toBeNull()
    // The select's showing value is the word, never the stored code.
    const newPatients = screen.getByLabelText('New patients')
    expect(newPatients).toHaveTextContent('Not sure')
    expect(newPatients).not.toHaveTextContent('unknown')
  })

  // A town is picked from the list, never typed new, so the review names no new town.
  it('names each new value by its kind on the review step', async () => {
    // The specialty picker offers the standard list only, so none is ever new;
    // the town is picked from the list. With both picked, the review names no new value.
    await toLocations('Sample Specialty')
    pickTown(0, 'Sample Town')
    fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Contact
    fireEvent.click(await screen.findByRole('button', { name: 'Next' })) // Insurance
    fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Review
    await screen.findByText('Office name')
    expect(screen.queryByText('This adds a new name to the lists')).toBeNull()
    expect(screen.queryByText(/New specialty/)).toBeNull()
    expect(screen.queryByText(/New town/)).toBeNull()
    expect(screen.queryByText(/Advanced user/)).toBeNull()
    // The review names the field "Office name", and the answers in words.
    expect(screen.getByText('Office name')).toBeInTheDocument()
    expect(screen.getByText('Spanish spoken: Not sure')).toBeInTheDocument()
    expect(screen.getByText('New patients: Not sure')).toBeInTheDocument()
  })
})
