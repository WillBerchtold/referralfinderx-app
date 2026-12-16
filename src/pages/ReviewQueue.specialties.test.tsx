import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest, ChangeRequestPayload } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

afterEach(cleanup)

// A request carrying a `specialties` list reads as
// one "Specialties" row; the single `specialty` row is skipped then.

const { listRequests } = vi.hoisted(() => ({ listRequests: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: {
    listChangeRequests: listRequests,
    myChangeRequests: vi.fn(async () => []),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Reviewer', role: 'owner' } }),
  hasRole: () => true,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const request = (over: Partial<ChangeRequest> = {}): ChangeRequest => ({
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload: { notes: 'Open weekdays' },
  changes_summary: 'Notes',
  status: 'Pending',
  submitted_by: 'Sample Author',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
  ...over,
})

describe('ReviewQueue specialties', () => {
  it('reads a specialties list as one Specialties row, skipping specialty', async () => {
    listRequests.mockResolvedValue([request({
      payload: { specialties: ['Hematology', 'Oncology'], specialty: 'Hematology' } as unknown as ChangeRequestPayload,
      changes_summary: 'Specialties',
    })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const value = await screen.findByText('Hematology; Oncology')
    const scope = within(value.closest('[data-callout="request-fields"]') as HTMLElement)
    expect(scope.getByText('Specialties')).toBeInTheDocument()
    expect(scope.queryByText('Specialty')).toBeNull()
  })

  it('counts specialty beside specialties as one detail', async () => {
    listRequests.mockResolvedValue([request({
      payload: { specialties: ['Hematology', 'Oncology'], specialty: 'Hematology' } as unknown as ChangeRequestPayload,
      changes_summary: 'Specialties',
    })])
    render(<ReviewQueue />)
    expect(await screen.findByText('A field update, one detail')).toBeInTheDocument()
  })
})

describe('ReviewQueue site streets', () => {
  it('shows a new practice site’s street before its town', async () => {
    listRequests.mockResolvedValue([request({
      change_type: 'add_offices',
      office_ids: [],
      payload: {
        provider_name: 'Sample Practice',
        locations: [
          { location: 'Caledonia', region: 'Racine County', address_line: '84 Foxmarrow Lane, Suite 240' },
        ],
      } as unknown as ChangeRequestPayload,
      changes_summary: 'New practice',
    })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Practice'))
    expect(await screen.findByText('84 Foxmarrow Lane, Suite 240')).toBeInTheDocument()
  })
})
