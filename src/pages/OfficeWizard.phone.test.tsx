import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'

// On a phone the Street and Website boxes carry the
// short example, so it is not cut at 390 or 360; a desk keeps the whole line.

afterEach(cleanup)

const { phone } = vi.hoisted(() => ({ phone: { on: true } }))
vi.mock('../lib/useMediaQuery', () => ({ useMediaQuery: (q: string) => (q.includes('max-width') ? phone.on : false) }))
vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Pediatrics', count: 3 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

async function toLocations() {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Plumbrook Street Pediatrics' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  fireEvent.change(specialty, { target: { value: 'Pediatrics' } })
  fireEvent.keyDown(specialty, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByLabelText('Street')
}

describe('Locations step examples by width', () => {
  it('a phone shows the short examples', async () => {
    phone.on = true
    await toLocations()
    expect(screen.getByLabelText('Street')).toHaveAttribute('placeholder', '100 Example Street, Suite 240')
    expect(screen.getByLabelText('Website')).toHaveAttribute('placeholder', 'harborlanecardiology.example')
  })

  it('a desk keeps the whole line', async () => {
    phone.on = false
    await toLocations()
    expect(screen.getByLabelText('Street')).toHaveAttribute('placeholder', 'For example, 100 Example Street, Suite 240')
    expect(screen.getByLabelText('Website')).toHaveAttribute('placeholder', 'For example, harborlanecardiology.example')
  })
})
