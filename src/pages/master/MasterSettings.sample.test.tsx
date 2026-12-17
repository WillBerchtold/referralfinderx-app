import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The hosted sample's offices are invented: it never offers loading a spreadsheet, or the map's switch (no
 *  invented address is ever sent to the address service), not even from a link. */

vi.mock('../../lib/site', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../lib/site')>()), DEMO: true }))
vi.mock('./UsersTab', () => ({ default: () => <p>Users panel</p> }))
vi.mock('./LogsTab', () => ({ default: () => <p>Logs panel</p> }))
vi.mock('./PhiReviewTab', () => ({ default: () => <p>PHI panel</p> }))
vi.mock('./TeamsTab', () => ({ default: () => <p>Teams panel</p> }))
vi.mock('./SpreadsheetTab', () => ({ default: () => <p>Spreadsheet panel</p> }))
vi.mock('./MapTab', () => ({ default: () => <p>Map panel</p> }))
vi.mock('../../components/HowDoI', () => ({ default: () => null }))

import MasterSettings from './MasterSettings'

afterEach(() => cleanup())

describe('Master settings on the hosted sample', () => {
  it('has no Load a spreadsheet tab, and its link lands on Users', () => {
    render(<MemoryRouter initialEntries={['/master?tab=spreadsheet']}><MasterSettings /></MemoryRouter>)
    expect(screen.queryByRole('tab', { name: 'Load a spreadsheet' })).not.toBeInTheDocument()
    expect(screen.queryByText('Spreadsheet panel')).not.toBeInTheDocument()
    expect(screen.getByText('Users panel')).toBeInTheDocument()
  })

  it('has no Map tab, and its link lands on Users', () => {
    render(<MemoryRouter initialEntries={['/master?tab=map']}><MasterSettings /></MemoryRouter>)
    expect(screen.queryByRole('tab', { name: 'Map' })).not.toBeInTheDocument()
    expect(screen.queryByText('Map panel')).not.toBeInTheDocument()
    expect(screen.getByText('Users panel')).toBeInTheDocument()
  })
})
