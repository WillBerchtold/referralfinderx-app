import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import OfficeDetail from './OfficeDetail'

// The record itself is never reached for a link that isn't an office id, so
// the panel is stubbed; this is about the page around it.
vi.mock('./OfficeDetailPanel', () => ({
  default: ({ officeId, fullPage }: { officeId: number; fullPage?: boolean }) => <p>record {officeId}{fullPage ? ' (full page)' : ''}</p>,
}))

afterEach(cleanup)

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/offices/:id" element={<OfficeDetail />} /></Routes>
  </MemoryRouter>,
)

describe('OfficeDetail (the full page)', () => {
  it('says plainly when a link is not an office', () => {
    at('/offices/not-a-number')
    expect(screen.getByText("We couldn't find that office.")).toBeInTheDocument()
    expect(screen.queryByText(/provider/i)).toBeNull()
  })

  it('sits in the shipped page column with a way back to Search', () => {
    const { container } = at('/offices/12')
    expect(container.firstElementChild).toHaveClass('page')
    expect(screen.getByRole('link', { name: 'Back to search' })).toHaveAttribute('href', '/')
    expect(screen.getByText('record 12 (full page)')).toBeInTheDocument()
  })

  it('tells the record it is the full page (so More actions has no "Open full page")', () => {
    at('/offices/7')
    expect(screen.getByText('record 7 (full page)')).toBeInTheDocument()
  })
})
