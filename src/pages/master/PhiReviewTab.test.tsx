import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import PhiReviewTab from './PhiReviewTab'
import type { PhiReviewPage } from '../../lib/types'

afterEach(cleanup)

const page: PhiReviewPage = {
  total: 1,
  items: [
    {
      kind: 'note',
      id: 1,
      author: 'Jordan',
      reference: 'Rivenmoor Cardiology',
      reference_id: '1',
      created_at: '2026-09-20T00:00:00Z',
      rules: ['ssn'],
      labels: ['Looks like a Social Security number'],
    },
  ],
  scanned: { note: 12, ticket_subject: 3, ticket_message: 3 },
  complete: true,
  rules: ['ssn', 'dob', 'mrn', 'member-id', 'patient-name'],
  removals: [
    {
      when: '2026-09-22T03:30:00Z',
      source: 'office_notes',
      field_label: 'Office notes',
      office: { id: 5, name: 'Downtown Pediatrics' },
      rules: ['mrn'],
      labels: ['Looks like a medical record number'],
    },
  ],
  removals_total: 1,
}

const { phiReview } = vi.hoisted(() => ({ phiReview: vi.fn() }))
vi.mock('../../lib/api', () => ({ api: { phiReview } }))

describe('PhiReviewTab: never shows the matched text', () => {
  it('renders the kind of match but not a sample or the note text', async () => {
    phiReview.mockResolvedValueOnce(page)
    render(<PhiReviewTab />)

    expect(await screen.findByText('Looks like a Social Security number')).toBeInTheDocument()
    // No synthetic text from a sample or a note body appears anywhere, and
    // there is no Text column header.
    expect(screen.queryByText(/000-00-0000/)).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Text' })).not.toBeInTheDocument()
  })

  it('states the screen never shows the text, replacing the old procedural copy', async () => {
    phiReview.mockResolvedValueOnce(page)
    render(<PhiReviewTab />)
    await screen.findByText('Looks like a Social Security number')
    expect(screen.getByText(/This screen never shows the text\./)).toBeInTheDocument()
  })
})

describe('PhiReviewTab: removed by the daily check', () => {
  it('shows what the sweep cleared, with a label but never the text', async () => {
    phiReview.mockResolvedValueOnce(page)
    render(<PhiReviewTab />)

    expect(await screen.findByText('Removed by the daily check')).toBeInTheDocument()
    expect(screen.getByText('Office notes')).toBeInTheDocument()
    expect(screen.getByText('Downtown Pediatrics')).toBeInTheDocument()
    expect(screen.getByText('Looks like a medical record number')).toBeInTheDocument()
  })

  it('renders nothing extra when there are no removals', async () => {
    phiReview.mockResolvedValueOnce({ ...page, removals: [], removals_total: 0 })
    render(<PhiReviewTab />)
    await screen.findByText('Looks like a Social Security number')
    expect(screen.queryByText('Removed by the daily check')).not.toBeInTheDocument()
  })
})

describe('PhiReviewTab: plain words', () => {
  it('says so in plain words when the check stopped short', async () => {
    phiReview.mockResolvedValueOnce({ ...page, complete: false })
    render(<PhiReviewTab />)
    expect(await screen.findByText('Too much to check in one go. Some text was skipped.')).toBeInTheDocument()
    expect(screen.queryByText(/row limit/)).not.toBeInTheDocument()
  })

  it('never prints "PHI" on screen', async () => {
    phiReview.mockResolvedValueOnce(page)
    render(<PhiReviewTab />)
    await screen.findByText('Looks like a Social Security number')
    expect(document.body.textContent).not.toMatch(/PHI/)
  })
})
