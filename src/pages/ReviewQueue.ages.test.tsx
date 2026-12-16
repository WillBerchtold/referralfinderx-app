import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// Old and new: the review queue
// labels the ages row "Ages seen" (`lib/history.ts` FIELD_LABELS), and an
// add-office request shows the proposed text. The API computes the
// before/after row (`affected`) for an update or a bulk update only, so an
// add-office request's text is built here from its own payload. A request
// carrying the "Clear all ages" flag reads "Clears all ages". Every name
// here is synthetic.

afterEach(cleanup)

const { requests } = vi.hoisted(() => ({ requests: { current: [] as unknown[] } }))

vi.mock('../lib/api', () => ({
  api: {
    listChangeRequests: vi.fn(() => Promise.resolve(requests.current)),
    myChangeRequests: vi.fn(() => Promise.resolve(requests.current)),
    getOffice: vi.fn(() => Promise.resolve({ provider_name: 'Sample Hartlemere Clinic' })),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Reviewer', role: 'owner' } }),
  hasRole: () => true,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const request = (over: Partial<ChangeRequest>): ChangeRequest => ({
  id: 'cr-9', office_ids: [], affected: [], offices: [], new_values: [],
  change_type: 'add_office', office_id: null, payload: {}, changes_summary: '',
  status: 'Pending', submitted_by: 'Sample Submitter', processed_by: null, processed_at: null,
  rejection_reason: '', created_at: '2026-09-01T00:00:00Z', ...over,
})

async function open(r: ChangeRequest, title: string) {
  requests.current = [r]
  render(<ReviewQueue />)
  fireEvent.click(await screen.findByText(title))
  await screen.findByRole('button', { name: 'Approve' })
}

const agesRow = () => {
  const label = screen.getByText('Ages seen', { selector: 'dt' })
  return label.nextElementSibling as HTMLElement
}

describe('ReviewQueue: Ages seen', () => {
  it('an add-office request shows its proposed ages from the payload', async () => {
    await open(request({
      payload: {
        provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town',
        age_ranges: [
          { min_age_months: 216, under_age_months: null, tag_id: null },
          { min_age_months: 0, under_age_months: 36, tag_id: null },
        ],
      },
    }), 'Sample Hartlemere Clinic')
    expect(agesRow()).toHaveTextContent('Children under 3 · Adults 18 and over')
    expect(screen.queryByText('Pediatric')).toBeNull()
  })

  it('names a program row as a program, since the payload carries only its id', async () => {
    await open(request({
      payload: {
        provider_name: 'Sample Hartlemere Clinic',
        age_ranges: [{ min_age_months: 36, under_age_months: 216, tag_id: 12 }],
      },
    }), 'Sample Hartlemere Clinic')
    expect(agesRow()).toHaveTextContent('Ages 3 through 17 (one program)')
  })

  it("an update shows the server's before and after, with its change note", async () => {
    await open(request({
      change_type: 'update', office_id: 4, office_ids: [4],
      offices: [{ id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
      payload: { age_ranges: [{ min_age_months: 0, under_age_months: 216, tag_id: null }] },
      affected: [{
        id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town',
        changes: [{ field: 'age_ranges', before: 'Not recorded', after: 'Children under 18 · Adds: Children under 18' }],
      }],
    }), 'Sample Hartlemere Clinic')
    expect(agesRow()).toHaveTextContent('Not recorded')
    expect(agesRow()).toHaveTextContent('Children under 18 · Adds: Children under 18')
  })

  it('a "Clear all ages" request reads as that, and the flag is not printed as a field', async () => {
    await open(request({
      change_type: 'update', office_id: 4, office_ids: [4],
      offices: [{ id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
      payload: { age_ranges: [], age_ranges_cleared: true },
    }), 'Sample Hartlemere Clinic')
    expect(agesRow()).toHaveTextContent('Clears all ages')
    expect(screen.queryByText('Clear all ages', { selector: 'dt' })).toBeNull()
  })

  it('counts the ages as one detail, not two', async () => {
    await open(request({
      change_type: 'update', office_id: 4, office_ids: [4],
      offices: [{ id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
      payload: { age_ranges: [], age_ranges_cleared: true },
    }), 'Sample Hartlemere Clinic')
    expect(screen.getAllByText(/one detail/).length).toBeGreaterThan(0)
  })

  it("a single-office update prefers the server's proposed_ages over the affected fallback", async () => {
    await open(request({
      change_type: 'update', office_id: 4, office_ids: [4],
      offices: [{ id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
      payload: { age_ranges: [{ min_age_months: 0, under_age_months: 216, tag_id: null }] },
      // A stale `affected` row (never read once proposed_ages is present).
      affected: [{
        id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town',
        changes: [{ field: 'age_ranges', before: 'STALE', after: 'STALE' }],
      }],
      proposed_ages: [{
        office_id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town',
        before: 'Not recorded', after: 'Children under 18',
      }],
    }), 'Sample Hartlemere Clinic')
    expect(agesRow()).toHaveTextContent('Not recorded')
    expect(agesRow()).toHaveTextContent('Children under 18')
    expect(agesRow()).not.toHaveTextContent('STALE')
  })

  it("a bulk request across several offices lists every target office's own before and after", async () => {
    await open(request({
      change_type: 'bulk_update', office_ids: [4, 5, 6],
      offices: [
        { id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town North' },
        { id: 5, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town South' },
        { id: 6, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town East' },
      ],
      payload: { age_ranges: [{ min_age_months: 216, under_age_months: null, tag_id: null }] },
      // The old bug: only the first office's `after` survived, and no
      // `before` at all, once more than one row existed.
      affected: [{
        id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town North',
        changes: [{ field: 'age_ranges', before: 'STALE', after: 'STALE' }],
      }],
      proposed_ages: [
        { office_id: 4, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town North', before: 'Not recorded', after: 'Adults 18 and over' },
        { office_id: 5, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town South', before: 'Children under 18', after: 'Adults 18 and over' },
        { office_id: 6, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town East', before: '', after: 'Adults 18 and over' },
      ],
    }), 'Sample Hartlemere Clinic')
    const label = screen.getByText('Ages seen', { selector: 'dt' })
    const list = label.nextElementSibling as HTMLElement
    expect(list).not.toBeNull()
    expect(list).toHaveTextContent('Sample Town North')
    expect(list).toHaveTextContent('Not recorded')
    expect(list).toHaveTextContent('Sample Town South')
    expect(list).toHaveTextContent('Children under 18')
    expect(list).toHaveTextContent('Sample Town East')
    // All three offices' "after", not only the first's.
    expect(list?.textContent?.match(/Adults 18 and over/g)?.length).toBe(3)
    expect(list).not.toHaveTextContent('STALE')
  })

  it("an add_offices request's new sites list from proposed_ages, with a blank before (no office exists yet)", async () => {
    await open(request({
      change_type: 'add_offices',
      payload: {
        provider_name: 'Sample Hartlemere Clinic',
        locations: [{ location: 'Sample Town North', region: 'Sample Region' }, { location: 'Sample Town South', region: 'Sample Region' }],
        age_ranges: [{ min_age_months: 216, under_age_months: null, tag_id: null }],
      },
      proposed_ages: [
        { office_id: null, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town North', before: '', after: 'Adults 18 and over' },
        { office_id: null, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town South', before: '', after: 'Adults 18 and over' },
      ],
    }), 'Sample Hartlemere Clinic')
    const label = screen.getByText('Ages seen', { selector: 'dt' })
    const list = label.nextElementSibling as HTMLElement
    expect(list).toHaveTextContent('Sample Town North')
    expect(list).toHaveTextContent('Sample Town South')
    expect(list.querySelector('.struck')).toBeNull()
  })
})
