import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import OfficeDetail from './OfficeDetail'

// The record itself is never reached for a link that isn't an office id, so
// the panel is stubbed; this is about the page around it.
vi.mock('./OfficeDetailPanel', () => ({
  default: ({ officeId, fullPage, editOnLoad, onEditingChange }: {
    officeId: number; fullPage?: boolean; editOnLoad?: number; onEditingChange?: (editing: boolean) => void
  }) => <>
    <p>record {officeId}{fullPage ? ' (full page)' : ''}</p>
    {editOnLoad === officeId && <p>form asked for</p>}
    <button onClick={() => onEditingChange?.(false)}>closed</button>
    <button onClick={() => onEditingChange?.(true)}>opened</button>
  </>,
}))
const role = vi.hoisted(() => ({ current: 'staff' }))
vi.mock('../auth/AuthProvider', async () => ({
  hasRole: (await vi.importActual<typeof import('../auth/authAccess')>('../auth/authAccess')).hasRole,
  useAuth: () => ({ profile: { role: role.current } }),
}))

afterEach(() => { cleanup(); role.current = 'staff' })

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

  it('opens Suggest a change when the address asks for it, once', () => {
    at('/offices/12#change')
    // The record closes its form as it loads; that is not the person closing it.
    fireEvent.click(screen.getByText('closed'))
    expect(screen.getByText('form asked for')).toBeInTheDocument()
    fireEvent.click(screen.getByText('opened'))
    fireEvent.click(screen.getByText('closed'))
    expect(screen.queryByText('form asked for')).toBeNull()
  })

  it('asks for no form for a person who only reads the directory', () => {
    role.current = 'lite'
    at('/offices/12#change')
    expect(screen.queryByText('form asked for')).toBeNull()
  })

  it('tells the record it is the full page (so More actions has no "Open full page")', () => {
    at('/offices/7')
    expect(screen.getByText('record 7 (full page)')).toBeInTheDocument()
  })
})
