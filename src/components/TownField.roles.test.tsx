import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { TownAskLine } from './TownField'
import { AskOrReportContext } from '../lib/tickets'

// "Ask us to add it" files POST /requests/addition, which only Advanced and Master
// accounts may send. Below that level the town line offers Ask or report.

afterEach(cleanup)

const { role, requestAddition } = vi.hoisted(() => ({ role: { current: 'staff' as string | null }, requestAddition: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: { requestAddition },
  ApiError: class ApiError extends Error {},
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: role.current ? { role: role.current } : null }),
}))

beforeEach(() => {
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
})

function inShell(node: ReactNode, open = vi.fn()) {
  render(<AskOrReportContext.Provider value={{ open }}>{node}</AskOrReportContext.Provider>)
  return open
}

describe.each(['lite', 'staff'])('below Advanced (%s): the town line opens Ask or report', (r) => {
  it('offers Ask or report, never the request route', () => {
    role.current = r
    const open = inShell(<TownAskLine />)
    expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
    expect(screen.getByText(/Not on the list\?/)).toHaveTextContent('Not on the list? Tell us in Ask or report.')
    fireEvent.click(screen.getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'data_problem' })
    expect(requestAddition).not.toHaveBeenCalled()
  })

  it('outside the app shell (no Ask or report) shows no dead button', () => {
    role.current = r
    render(<TownAskLine />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe.each(['steward', 'owner'])('Advanced and Master (%s): Ask us to add it sends a town request', (r) => {
  it('sends the typed town and says it was sent', async () => {
    role.current = r
    const open = inShell(<TownAskLine />)
    fireEvent.click(screen.getByRole('button', { name: 'Ask us to add it.' }))
    fireEvent.change(screen.getByLabelText('Town name'), { target: { value: 'Made Up Town' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    // The request also carries the technical details note.
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({ kind: 'town', text: 'Made Up Town', tech_details: expect.any(Object) }))
    expect(await screen.findByText('Sent to ReferralFinderX.')).toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
  })
})

it('no profile at all reads as below Advanced', () => {
  role.current = null
  inShell(<TownAskLine />)
  expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Tell us in Ask or report' })).toBeInTheDocument()
})
