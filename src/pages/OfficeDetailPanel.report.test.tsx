import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { AskOrReportContext } from '../lib/tickets'

/**
 * The Report button: "Report a problem with this office" on the office panel
 * beside the contact block opens Ask or report linked to the office, for
 * every level.
 */

const office = {
  id: 7,
  provider_name: 'Sample Cardiology',
  location: 'Main St',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
}

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
// Lite: the button is for every level, the lowest included.
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'lite', acting_role: 'lite' } }),
  hasRole: () => false,
}))

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
})

function renderPanel(open = vi.fn()) {
  render(
    <AskOrReportContext.Provider value={{ open }}>
      <OfficeDetailPanel officeId={7} />
    </AskOrReportContext.Provider>,
  )
  return open
}

describe('OfficeDetailPanel: Report a problem with this office', () => {
  it('opens Ask or report linked to the office, as a directory problem', async () => {
    const open = renderPanel()
    const button = await screen.findByRole('button', { name: 'Report a problem with this office' })
    // The words on the button are the one name for it;
    // its accessible name keeps the office it is about.
    expect(button).toHaveTextContent(/^Report a problem$/)
    fireEvent.click(button)
    expect(open).toHaveBeenCalledWith({
      category: 'data_problem',
      about: { kind: 'office', id: '7', label: 'Sample Cardiology (Main St)' },
    })
  })

  it('is not offered outside the shell, where there is no drawer to open', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await screen.findByText('Sample Cardiology')
    expect(screen.queryByRole('button', { name: 'Report a problem with this office' })).toBeNull()
  })
})
