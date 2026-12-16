import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import VerifiedPanel from './VerifiedPanel'
import type { ChangeRequestVerification } from '../lib/types'

// An add_offices request whose
// verification carries sites[] shows one Verification box per location, in
// site order, each headed by the town, in the same states. Fictional names.

afterEach(cleanup)

const site = (site_index: number, town: string, verification: Record<string, unknown>) => ({
  site_index, town, verification: { checked_at: null, credit_date: null, late: false, fields: [], ...verification },
})

const three = (): ChangeRequestVerification => ({
  state: 'returned', checked_at: '2026-10-16T18:05:00Z', credit_date: '2026-10-16', late: false,
  fields: [{ field: 'phone', status: 'verified', value: '262-555-0120', typed: '262-555-0120' }],
  // Out of order on purpose: the panel sorts by site_index.
  sites: [
    site(2, 'Twin Lakes', { state: 'needs_person', unchecked: true }),
    site(0, 'Trevor', {
      state: 'returned', checked_at: '2026-10-16T18:05:00Z', credit_date: '2026-10-16',
      fields: [{ field: 'phone', status: 'verified', value: '262-555-0120', typed: '262-555-0120' }],
    }),
    site(1, 'Paddock Lake', { state: 'checking', late: true }),
  ],
}) as unknown as ChangeRequestVerification

describe('one Verification box per location', () => {
  it('draws one box per site, in site order, each headed by its town, each in its own state', () => {
    render(<VerifiedPanel verification={three()} changeType="add_offices" typed={{}} />)
    const boxes = screen.getAllByRole('region', { hidden: false }).filter((el) => el.matches('[aria-label^="Verification"]'))
    expect(boxes).toHaveLength(3)
    // The tour's callout anchors once, on the first site's box.
    expect(boxes.map((b) => b.getAttribute('data-callout'))).toEqual(['verify-panel', null, null])
    expect(boxes.map((b) => b.querySelector('h3')?.textContent)).toEqual(['Trevor', 'Paddock Lake', 'Twin Lakes'])
    expect(within(boxes[0]).getByText('262-555-0120')).toBeInTheDocument()
    expect(within(boxes[1]).getByText('Not checked yet')).toBeInTheDocument()
    expect(boxes[1].querySelector('.av-wait.is-late')).not.toBeNull()
    expect(within(boxes[2]).getByText('Not checked')).toBeInTheDocument()
    expect(boxes[2].querySelector('.av-wait.cl-unchecked')).not.toBeNull()
    expect(screen.getByLabelText('Verification: Paddock Lake')).toBe(boxes[1])
  })

  it('offers no choice on a site, even when a reviewer can act', () => {
    const v = three()
    ;(v.sites![1].verification as { fields: unknown[] }).fields = [
      { field: 'phone', status: 'verified', value: '262-555-0199', typed: '262-555-0100' },
    ]
    render(<VerifiedPanel verification={v} changeType="add_offices" typed={{ phone: '262-555-0100' }} onTake={() => {}} />)
    expect(screen.queryByText('Use the checked value')).toBeNull()
    expect(screen.queryByText('Keep this change')).toBeNull()
  })

  it('a request without sites[] (or another change type) keeps the one box titled Verification', () => {
    const one = { ...three(), sites: undefined } as ChangeRequestVerification
    const { unmount } = render(<VerifiedPanel verification={one} changeType="add_offices" />)
    expect(screen.getByLabelText('Verification').querySelector('h3')?.textContent).toBe('Verification')
    unmount()
    render(<VerifiedPanel verification={three()} changeType="update" />)
    expect(screen.getAllByLabelText('Verification')).toHaveLength(1)
    expect(screen.queryByText('Twin Lakes')).toBeNull()
  })

  it('a site with no town is headed by its place in the list', () => {
    const v = { ...three(), sites: [site(0, '  ', { state: 'checking' })] } as unknown as ChangeRequestVerification
    render(<VerifiedPanel verification={v} changeType="add_offices" />)
    expect(screen.getByLabelText('Verification: Location 1')).toBeInTheDocument()
    expect(screen.getByText('Being checked')).toBeInTheDocument()
  })
})
