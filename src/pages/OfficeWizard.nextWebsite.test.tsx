import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

// A disabled Next takes no focus, so turning Next off at once for a bad site
// website (while its line draws only on blur) would leave a clinic still in
// the box looking at a grayed Next with no reason. So when a website is all that holds step 2,
// Next stays pressable: pressing it draws every such box's line, lands on the
// first, and does not move on. Every name here is fictional.

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 1 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    suggestVocabulary: vi.fn(() => Promise.resolve([])),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner' } }),
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

async function toLocations() {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Hartlemere Lane Cardiology' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  fireEvent.change(specialty, { target: { value: 'Cardiology' } })
  fireEvent.keyDown(specialty, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findAllByRole('combobox', { name: 'Town' })
}

function setTown(index: number, town: string) {
  pickTown(index, town)
}
const websites = () => screen.getAllByLabelText('Website') as HTMLInputElement[]

async function submitFromLocations() {
  const { api } = await import('../lib/api') as unknown as { api: { submitChangeRequest: ReturnType<typeof vi.fn> } }
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Locations -> Contact
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Contact -> Insurance
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Insurance -> Review
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { change_type: string; payload: Record<string, unknown> }
}

async function reset() {
  const { api } = await import('../lib/api') as unknown as { api: { submitChangeRequest: ReturnType<typeof vi.fn> } }
  api.submitChangeRequest.mockReset()
  api.submitChangeRequest.mockResolvedValue({})
}


const BAD_URL = 'This is not a web address. Type it like bracklewoodvalleytherapy.example, or leave it blank.'
const sentOf = async () => {
  const { api } = await import('../lib/api') as unknown as { api: { submitChangeRequest: ReturnType<typeof vi.fn> } }
  return api.submitChangeRequest
}


describe('Next says why a website holds the Locations step', () => {
  it('still in the box, pressing Next draws the line, focuses the box and stays on Locations', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    const box = websites()[0]
    box.focus()
    fireEvent.change(box, { target: { value: 'harbor lane' } })
    expect(screen.queryByText(BAD_URL)).toBeNull()
    const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement
    expect(next.disabled).toBe(false)
    fireEvent.click(next)
    expect(screen.getByText(BAD_URL)).toBeInTheDocument()
    expect(box.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(box)
    expect(screen.getAllByRole('combobox', { name: 'Town' }).length).toBe(1)
    expect((await sentOf())).not.toHaveBeenCalled()
  })

  it('with two bad sites, Next draws both lines and lands on the first', async () => {
    await reset()
    await toLocations()
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    setTown(0, 'Trevor')
    setTown(1, 'Fort Atkinson')
    fireEvent.change(websites()[0], { target: { value: 'none' } })
    fireEvent.change(websites()[1], { target: { value: 'N/A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getAllByText(BAD_URL)).toHaveLength(2)
    expect(document.activeElement).toBe(websites()[0])
  })

  it('a step held by something else (no town) keeps Next off', async () => {
    await reset()
    await toLocations()
    fireEvent.change(websites()[0], { target: { value: 'harbor lane' } })
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('once fixed, Next moves on as before', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.change(websites()[0], { target: { value: 'harbor lane' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(websites()[0], { target: { value: 'harborlane.example' } })
    const sent = await submitFromLocations()
    expect(sent.payload.website).toBe('https://harborlane.example')
  })
})
