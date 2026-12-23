import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HistoryEventDetail from './HistoryEventDetail'
import type { HistoryEvent } from '../lib/types'

// The API sends `rejection_reason` on a history
// event -- possibly '' when a steward left it blank, since rejecting has
// never required a reason. This asserts the "Rejected because …" line
// appears only when there is one to show.

const baseEvent: HistoryEvent = {
  id: 'evt-1',
  change_type: 'update',
  outcome: 'rejected',
  submitted_at: '2026-08-01T00:00:00Z',
  decided_at: '2026-08-02T00:00:00Z',
  submitted_by: 'Dana Whitmore',
  decided_by: 'Sam Lee',
  summary: '',
  offices: [],
  office_count: 1,
  changes: [],
  sites: [],
  closure: null,
  rejection_reason: '',
}

function renderEvent(event: HistoryEvent) {
  return render(
    <MemoryRouter>
      <HistoryEventDetail event={event} />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('HistoryEventDetail rejection reason', () => {
  it('shows the reason a steward gave, in their own words', () => {
    renderEvent({ ...baseEvent, rejection_reason: 'Phone number could not be verified' })
    expect(screen.getByText(/Rejected because Phone number could not be verified/)).toBeTruthy()
  })

  it('prints nothing extra when the reason was left blank', () => {
    renderEvent({ ...baseEvent, rejection_reason: '' })
    expect(screen.queryByText(/Rejected because/)).toBeNull()
  })
})

describe('HistoryEventDetail on a change no person made', () => {
  const SENTENCE = 'Applied by ReferralFinderX (automatic). Not a user-submitted request.'
  // Rows an earlier version wrote, as its server still sends them.
  const automatic: HistoryEvent = {
    ...baseEvent,
    change_type: 'harvest_apply',
    outcome: 'applied',
    submitted_by: 'ReferralFinderX data hygiene engine',
    decided_by: 'ReferralFinderX data hygiene engine',
    summary: 'Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.',
  }

  it.each([
    ['its own sentence', automatic],
    ['no sentence', { ...automatic, summary: '' }],
    ['a longer note', { ...automatic, summary: 'Applied 16 Sep 2026 from the harvest pipeline (trial-100) at https://example.com/page.' }],
    ['where the value came from', { ...automatic, provenance: { method: 'Corvale', sources: [{ url: 'https://example.com/page' }] } }],
    ['another change type', { ...automatic, change_type: 'update', summary: 'Phone' }],
    ["today's name", { ...automatic, submitted_by: 'ReferralFinderX (automatic)', summary: SENTENCE }],
  ])('says the one sentence, once, when the API sends %s', (_what, event) => {
    const { container } = renderEvent(event as HistoryEvent)
    expect(screen.getByText(SENTENCE)).toBeInTheDocument()
    expect(container.textContent?.split('ReferralFinderX')).toHaveLength(2)
    expect(container.innerHTML).not.toMatch(/engine|hygiene|harvest|Corvale|trial-100|example\.com/i)
  })

  it('says only what is left when the line above already named it (Directory history)', () => {
    const { container } = render(
      <MemoryRouter><HistoryEventDetail event={automatic} systemNamedAbove /></MemoryRouter>,
    )
    expect(screen.getByText('Not a user-submitted request.')).toBeInTheDocument()
    expect(container.textContent).not.toContain('ReferralFinderX')
  })

  it("leaves a person's summary as sent", () => {
    renderEvent({ ...baseEvent, outcome: 'approved', submitted_by: 'Corvale', summary: 'Phone confirmed by Corvale on a call.' })
    expect(screen.getByText('Phone confirmed by Corvale on a call.')).toBeInTheDocument()
  })
})

describe('HistoryEventDetail long values at 375 wide', () => {
  it('lets a long unbroken URL wrap anywhere inside its box', () => {
    const url = 'https://figmooracupuncturewellnessandintegrativemedicineofcaledoniawisconsin.example/contact-us/office-hours'
    const { container } = renderEvent({
      ...baseEvent,
      outcome: 'approved',
      changes: [{ field: 'website', kind: 'field', after: url, current: url, still_applies: true }],
    })
    const value = container.querySelector('[data-change-value]')!
    expect(value.textContent).toBe(url)
    // jsdom draws nothing, so the wrap is asserted on the classes the
    // browser probe measured (0 px past the section at 360/375/390).
    expect(value.className).toContain('[overflow-wrap:anywhere]')
    expect(value.className).toContain('min-w-0')
    expect(value.parentElement!.className).toContain('min-w-0')
    expect(value.closest('li')!.className).toContain('min-w-0')
  })
})
