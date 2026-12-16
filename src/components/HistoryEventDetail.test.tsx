import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HistoryEventDetail from './HistoryEventDetail'
import { historyDate } from '../lib/history'
import type { HistoryEngineProvenance, HistoryEvent, HistoryProvenance } from '../lib/types'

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

describe('HistoryEventDetail on an engine fill', () => {
  // What an older API sent every reader: names, trial and pages (invented tool names).
  const legacy: HistoryProvenance = {
    collector: ['Corvale'],
    checker: ['Ostwick page-check'],
    applied_by: 'Pemberline',
    applied_on: '16 Sep 2026',
    trial: 'trial-100',
    sources: [
      { field: 'phone', url: 'https://example.com/official-page', title: 'Official practice page', method: 'read' },
    ],
  }
  // What the API sends a clinic reader: the engine and the day.
  const engine: HistoryEngineProvenance = { method: 'ReferralFinderX data hygiene engine', verified_at: '2026-09-16T13:07:53Z' }
  const fill: HistoryEvent = {
    ...baseEvent,
    change_type: 'harvest_apply',
    outcome: 'applied',
    submitted_by: 'ReferralFinderX data hygiene engine',
    decided_by: 'ReferralFinderX data hygiene engine',
    summary: 'Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.',
  }
  const SEALED = ['Corvale', 'Ostwick', 'Pemberline', 'page-check', 'trial-100', 'Collected by', 'https://example.com/official-page', 'Official practice page', 'example.com']
  const engineCount = (el: Element) => (el.textContent ?? '').split('ReferralFinderX data hygiene engine').length - 1

  it.each([
    ['the engine and the day', engine],
    ['an older API\'s partners, trial and pages', legacy],
    ['nothing', null],
  ])('names the engine once, in the summary, and prints no "Where this came from" when the API sends %s', (_label, provenance) => {
    // One day form everywhere (day first): no dayFirst prop.
    const { container } = render(
      <MemoryRouter><HistoryEventDetail event={{ ...fill, provenance }} /></MemoryRouter>,
    )
    expect(screen.getByText('Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.')).toBeInTheDocument()
    expect(engineCount(container)).toBe(1)
    expect(screen.queryByText('Where this came from')).toBeNull()
    expect(container.querySelector('[data-provenance-line]')).toBeNull()
    // No day under it either: the record's foot says when the engine verified it.
    expect(container.textContent).not.toContain('16 Sep 2026')
    expect(container.textContent).not.toContain(historyDate(engine.verified_at))
    for (const sealed of SEALED) {
      expect(container.textContent).not.toContain(sealed)
      expect(container.innerHTML).not.toContain(sealed)
    }
  })

  it('drops the partners from an older fill summary too', () => {
    const { container } = renderEvent({
      ...fill,
      provenance: legacy,
      summary: 'Applied 16 Sep 2026 by the ReferralFinderX data hygiene engine (collected by Corvale, page-checked by Ostwick; applied by Pemberline). Not a user-submitted request.',
    })
    expect(screen.getByText('Applied 16 Sep 2026 by the ReferralFinderX data hygiene engine. Not a user-submitted request.')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/Corvale|Ostwick|Pemberline/)
  })

  it('still names the engine once when the server sent no summary', () => {
    const { container } = renderEvent({ ...fill, summary: '', provenance: engine })
    expect(screen.getByText('Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.')).toBeInTheDocument()
    expect(engineCount(container)).toBe(1)
  })

  it('says only what is left when the host line already named the engine (Directory history)', () => {
    const { container } = render(
      <MemoryRouter><HistoryEventDetail event={{ ...fill, provenance: legacy }} engineNamedAbove /></MemoryRouter>,
    )
    expect(screen.getByText('Not a user-submitted request.')).toBeInTheDocument()
    expect(engineCount(container)).toBe(0)
    for (const sealed of SEALED) expect(container.innerHTML).not.toContain(sealed)
  })

  it('reads an engine-submitted row of another type as the engine\'s too', () => {
    const { container } = renderEvent({ ...fill, change_type: 'update', summary: '' })
    expect(engineCount(container)).toBe(1)
  })

  it('leaves a person\'s event\'s summary as sent, a credit "by Corvale" included', () => {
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
