import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

// Every site's website goes the way the
// server takes it (https:// added when no scheme was typed), a website the
// server would refuse stops Next with the form's line under the box, and a
// 422 naming a site's website returns to that box with the same line, never
// the server's sentence. Every name here is fictional.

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

describe('the wizard sends every site\'s website with a scheme', () => {
  it('one site typed bare gets https:// added on add_office', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.change(websites()[0], { target: { value: ' harborlanecardiology.example ' } })
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_office')
    expect(sent.payload.website).toBe('https://harborlanecardiology.example')
  })

  it('several sites each go with a scheme; one that carried its own keeps it', async () => {
    await reset()
    await toLocations()
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    setTown(0, 'Trevor')
    setTown(1, 'Fort Atkinson')
    fireEvent.change(websites()[0], { target: { value: 'harborlanecardiology.example/trevor' } })
    fireEvent.change(websites()[1], { target: { value: 'http://wardlowheart.example' } })
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_offices')
    const locations = sent.payload.locations as Array<Record<string, unknown>>
    expect(locations.map((l) => l.website)).toEqual(['https://harborlanecardiology.example/trevor', 'http://wardlowheart.example'])
  })
})

describe('a website the server would refuse', () => {
  it('shows the app\'s own line once the box is left, and Next does not move on until it is fixed or blank', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    const box = websites()[0]
    fireEvent.change(box, { target: { value: "harborlane.example/it's" } })
    expect(screen.queryByText(BAD_URL)).toBeNull()      // not while it is being typed
    fireEvent.blur(box)
    expect(screen.getByText(BAD_URL)).toBeInTheDocument()
    expect(box.getAttribute('aria-invalid')).toBe('true')
    // Next stays pressable when a website is all that holds the step, and pressing it stays put.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getAllByRole('combobox', { name: 'Town' }).length).toBeGreaterThan(0)
    fireEvent.change(box, { target: { value: 'harborlane.example' } })
    expect(screen.queryByText(BAD_URL)).toBeNull()
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(box, { target: { value: '' } })
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('a 422 naming a site\'s website', () => {
  it('locations.1.website goes back to the Locations step with the line under that site only', async () => {
    await reset()
    const submit = await sentOf()
    submit.mockRejectedValue(Object.assign(new Error('locations.1.website must be a web address starting with http:// or https://'), { status: 422 }))
    await toLocations()
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    setTown(0, 'Trevor')
    setTown(1, 'Fort Atkinson')
    fireEvent.change(websites()[0], { target: { value: 'harborlanecardiology.example' } })
    fireEvent.change(websites()[1], { target: { value: 'wardlowheart.example' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getAllByText(BAD_URL)).toHaveLength(1))
    expect(document.body.textContent).not.toMatch(/locations\.1\.website|http:\/\/ or https:\/\//)
    const second = document.querySelector('[data-wizard-site="1"]') as HTMLElement
    expect(second.textContent).toContain(BAD_URL)
    expect((document.querySelector('[data-wizard-site="0"]') as HTMLElement).textContent).not.toContain(BAD_URL)
    // Editing the box clears the line.
    fireEvent.change(websites()[1], { target: { value: 'wardlowheart.example/office' } })
    expect(screen.queryByText(BAD_URL)).toBeNull()
  })

  it('a 422 naming the single website goes back to that box', async () => {
    await reset()
    const submit = await sentOf()
    submit.mockRejectedValue(Object.assign(new Error('website must be a web address starting with http:// or https://'), { status: 422 }))
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.change(websites()[0], { target: { value: 'harborlanecardiology.example' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getByText(BAD_URL)).toBeInTheDocument())
    expect(document.body.textContent).not.toContain('http:// or https://')
  })
})
