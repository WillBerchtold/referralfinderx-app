import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Master settings has a Teams tab and no Tickets tab: the tabs are Users,
 * Teams, Logs, Patient info check and Load a spreadsheet, and the page carries
 * no eyebrow of its own.
 */

vi.mock('./UsersTab', () => ({ default: () => <p>Users panel</p> }))
vi.mock('./LogsTab', () => ({ default: () => <p>Logs panel</p> }))
vi.mock('./PhiReviewTab', () => ({ default: () => <p>PHI panel</p> }))
vi.mock('./TeamsTab', () => ({ default: () => <p>Teams panel</p> }))
vi.mock('./SpreadsheetTab', () => ({ default: () => <p>Spreadsheet panel</p> }))
vi.mock('./MapTab', () => ({ default: () => <p>Map panel</p> }))
vi.mock('./TicketsTab', () => ({ default: () => <p>Old tickets panel</p> }))

// The link itself is HowDoI's own tests'; here only which aids this screen asks for.
vi.mock('../../components/HowDoI', () => ({
  default: ({ ids, className }: { ids: string[]; className?: string }) => (
    <span data-testid="how-do-i" data-class={className ?? ''}>{ids.join(',')}</span>
  ),
}))

import MasterSettings from './MasterSettings'

afterEach(() => cleanup())

function renderAt(url: string) {
  render(<MemoryRouter initialEntries={[url]}><MasterSettings /></MemoryRouter>)
}

describe('Master Settings', () => {
  it('opens Load a spreadsheet from its link', () => {
    renderAt('/master?tab=spreadsheet')
    expect(screen.getByRole('tab', { name: 'Load a spreadsheet' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Spreadsheet panel')).toBeInTheDocument()
  })

  it('has a Teams tab that opens the Teams page', () => {
    renderAt('/master?tab=teams')
    expect(screen.getByRole('tab', { name: 'Teams' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Teams panel')).toBeInTheDocument()
  })

  it('has exactly the six tabs, in order', () => {
    renderAt('/master')
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(
      ['Users', 'Teams', 'Logs', 'Patient info check', 'Load a spreadsheet', 'Map'],
    )
    expect(screen.getByText('Users panel')).toBeInTheDocument()
  })

  it('drops the Tickets pointer tab: an old ?tab=tickets link lands on Users', () => {
    renderAt('/master?tab=tickets')
    expect(screen.queryByRole('tab', { name: 'Tickets' })).not.toBeInTheDocument()
    expect(screen.queryByText('Old tickets panel')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open Master triage' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Users panel')).toBeInTheDocument()
  })

  it('has no eyebrow and no "PHI" in its own copy', () => {
    renderAt('/master')
    expect(screen.queryByText(/Organization admin/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\bPHI\b/)
  })

  it('gives the tab panel\'s grid one shrinkable column, so wide content stays inside it', () => {
    renderAt('/master')
    expect(screen.getByRole('tabpanel').className).toMatch(/grid-cols-\[minmax\(0,1fr\)\]/)
  })

  it('draws the shared Tabs as the filed tabs, never glass pills', () => {
    renderAt('/master')
    const list = screen.getByRole('tablist', { name: 'Master settings sections' })
    expect(list).toHaveClass('tabs')
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab).toHaveClass('tab')
      expect(tab.className).not.toMatch(/glass|pill|rounded-full/)
    }
    expect(list.className).not.toMatch(/glass|pill/)
  })

  it('opens with one intro sentence', () => {
    renderAt('/master')
    const intro = document.querySelector('.page p')!
    const text = intro.textContent!.trim()
    expect(text.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length).toBe(1)
  })

  // One "How do I…?" on each tab, with that tab's Master aid.
  it('places one "How do I…?" per tab with its Master aid', () => {
    const expected: Record<string, string> = {
      users: 'master-people',
      teams: 'master-teams',
      logs: 'master-records-and-checks',
      phi: 'master-records-and-checks',
    }
    for (const [tab, id] of Object.entries(expected)) {
      renderAt(`/master?tab=${tab}`)
      expect(screen.getAllByTestId('how-do-i'), tab).toHaveLength(1)
      expect(screen.getByTestId('how-do-i'), tab).toHaveTextContent(id)
      cleanup()
    }
  })

  // The same placement as the dashboard.
  it('puts it on its own line under the intro, 44 tall on a phone', () => {
    renderAt('/master?tab=users')
    const link = screen.getByTestId('how-do-i')
    expect(link.getAttribute('data-class')).toContain('max-[30rem]:min-h-11')
    expect(link.parentElement).toHaveClass('mt-1.5')
    expect(link.parentElement!.previousElementSibling!.tagName).toBe('P')
  })
})
