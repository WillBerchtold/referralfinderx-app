import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { AskOrReportSeed } from '../../lib/tickets'
import { STANDING_LINE } from '../../lib/phiGuard'

/**
 * "Ask or report": plain labels, the routed team shown, no "Send somewhere
 * else" for locked categories, patient-info blocking, the structured subject,
 * the linked item from an office or card, and `context_route` sent as a
 * pattern (the pattern itself is proved against
 * `ticket_context_routes.json` in `lib/ticketContextRoutes.test.ts` and
 * `lib/ticketsApi.test.ts`; here, the drawer hands over the page it was
 * opened on and nothing typed).
 */

const h = vi.hoisted(() => ({
  file: vi.fn(),
  listRoutes: vi.fn(),
  listTeams: vi.fn(),
}))
vi.mock('../../lib/ticketsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/ticketsApi')>()),
  ticketsApi: { file: h.file },
}))
vi.mock('../../lib/teamsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/teamsApi')>()),
  teamsApi: { listRoutes: h.listRoutes, listTeams: h.listTeams },
}))

import AskOrReport from './AskOrReport'

afterEach(() => cleanup())

const T = '3f9c2a10-0000-4000-8000-000000000001'
const ROUTES = [
  { category: 'data_problem', team_id: 'ref', team_name: 'Referrals', locked: false, to_masters: false },
  { category: 'question', team_id: 'all', team_name: 'All staff', locked: false, to_masters: false },
  { category: 'access', team_id: 'tri', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'bug', team_id: 'tri', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'feature_request', team_id: 'tri', team_name: 'Master triage', locked: true, to_masters: true },
]
const TEAMS = [
  { id: 'tri', name: 'Master triage', kind: 'master_triage', takes_tickets: true },
  { id: 'all', name: 'All staff', kind: 'all_staff', takes_tickets: true },
  { id: 'ref', name: 'Referrals', kind: 'team', takes_tickets: true },
  { id: 'sch', name: 'Scheduling', kind: 'team', takes_tickets: true },
  { id: 'sa', name: 'Site A front desk', kind: 'team', takes_tickets: false },
]

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderDrawer(seed?: AskOrReportSeed, at = '/offices/12') {
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={[at]}>
      <AskOrReport seed={seed} onClose={onClose} />
      <Routes><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>,
  )
  return { onClose }
}

const OFFICE: AskOrReportSeed = {
  category: 'data_problem', about: { kind: 'office', id: '12', label: 'Sample Cardiology (Main St)' },
}

beforeEach(() => {
  h.file.mockReset()
  h.listRoutes.mockResolvedValue(ROUTES)
  h.listTeams.mockResolvedValue(TEAMS)
  h.file.mockResolvedValue({ id: T, number: 42, team_id: 'ref', team_name: 'Referrals' })
})

describe('Ask or report', () => {
  it('asks what it is about in plain words, one choice per kind', async () => {
    renderDrawer()
    const group = screen.getByRole('radiogroup', { name: "What's this about?" })
    const labels = within(group).getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? (r as HTMLInputElement).labels?.[0]?.textContent)
    expect(labels.join('|')).toContain('Wrong or missing directory info')
    expect(labels.join('|')).toContain('Something in the app is broken')
    expect(labels.join('|')).not.toMatch(/data_problem|feature_request/)
  })

  it('shows the routed team before sending, and lets a routed category go somewhere else', async () => {
    renderDrawer()
    fireEvent.click(screen.getByRole('radio', { name: /Wrong or missing directory info/ }))
    expect(await screen.findByText('Goes to: Referrals team')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send somewhere else' }))
    // Only queues that can take tickets are offered.
    const picker = screen.getByRole('radiogroup', { name: 'Send it to' })
    expect(within(picker).queryByRole('radio', { name: /Site A front desk/ })).toBeNull()
    fireEvent.click(within(picker).getByRole('radio', { name: 'Scheduling' }))
    expect(screen.getByText('Goes to: Scheduling team')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'The fax number bounces.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(h.file).toHaveBeenCalledTimes(1))
    expect(h.file.mock.calls[0][0]).toMatchObject({ category: 'data_problem', teamId: 'sch' })
  })

  it('offers no "Send somewhere else" for a locked category, which reads as the Masters', async () => {
    renderDrawer()
    fireEvent.click(screen.getByRole('radio', { name: /Something in the app is broken/ }))
    expect(await screen.findByText("Goes to: your clinic's Masters")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send somewhere else' })).toBeNull()
  })

  it('from an office, links it and builds the subject from "What\'s wrong?"; sends the page pattern', async () => {
    renderDrawer(OFFICE)
    expect(screen.getByText('About: Sample Cardiology (Main St)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Wrong phone or fax' }))
    // No typed subject for a structured one.
    expect(screen.queryByLabelText(/^Subject/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'It rings as a fax line.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(h.file).toHaveBeenCalledTimes(1))
    expect(h.file.mock.calls[0][0]).toEqual({
      category: 'data_problem',
      subject: 'Wrong phone or fax: Sample Cardiology (Main St)',
      body: 'It rings as a fax line.',
      about: { kind: 'office', id: '12' },
      contextPath: '/offices/12',
      // And the technical details note the drawer showed.
      techDetails: expect.objectContaining({ page: '/offices/12' }),
    })
  })

  it('refuses patient details before anything is sent, naming the kind', async () => {
    renderDrawer()
    // The question kind reads "Question".
    fireEvent.click(screen.getByRole('radio', { name: /^Question/ }))
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Patient SSN 123-45-6789 cannot be found' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText(/Not sent|Not saved/)).toBeInTheDocument()
    expect(h.file).not.toHaveBeenCalled()
    // The patient-info line stays on screen, once, beside the refusal's box
    // (never repeated under each box).
    expect(screen.getAllByText(STANDING_LINE)).toHaveLength(1)
  })

  it('opens with the one-line intro and the optional subject line', () => {
    renderDrawer()
    expect(screen.getByText('Ask a question or report a problem. Say which page; we link it for you.')).toBeInTheDocument()
    expect(screen.getByText("Optional. One line, so it's easy to find.")).toBeInTheDocument()
    // Before anything is typed, the patient-info line already shows, once,
    // under Details. The length limit follows the Details hint in the same
    // line (one text run, so one baseline), and the box announces it.
    const lines = screen.getAllByText(STANDING_LINE)
    expect(lines).toHaveLength(1)
    const hint = screen.getByText('What you did, what you expected, what happened instead. Up to 4,000 characters.')
    expect(hint).toHaveClass('hint')
    // No-break spaces keep the limit whole on one line.
    expect(screen.getByLabelText('Details')).toHaveAccessibleDescription(
      /^What you did, what you expected, what happened instead\. Up\u00a0to\u00a04,000\u00a0characters\.$/,
    )
    expect(lines[0].closest('p')).not.toHaveTextContent('Up to 4,000 characters.')
    expect(screen.getByLabelText('Details').compareDocumentPosition(lines[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Send' }).closest('div')).not.toHaveTextContent('Up to 4,000 characters.')
  })

  it('after Send reads "Sent to Referrals as #42" and Open #42 goes to the ticket', async () => {
    const { onClose } = renderDrawer()
    fireEvent.click(screen.getByRole('radio', { name: /Wrong or missing directory info/ }))
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'A phone number is out of date.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Sent to Referrals as #42')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open #42' }))
    expect(screen.getByTestId('where')).toHaveTextContent(`/tickets/${T}`)
    expect(onClose).toHaveBeenCalled()
  })
})
