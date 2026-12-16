import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import DirectoryRecordPage from './DirectoryRecordPage'
import type { DirectoryLoaders, PersonRecordData } from '../../lib/directory'

afterEach(cleanup)

const person: PersonRecordData = {
  id: 1,
  full_name: 'George T. Charnwell',
  first_name: 'George',
  last_name: 'Charnwell',
  credentials: 'MD',
  display: 'George T. Charnwell, MD',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [],
  tags: [],
}

function renderAt(path: string, loaders: DirectoryLoaders) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/directory/:kind/:id" element={<DirectoryRecordPage loaders={loaders} />} />
      </Routes>
    </MemoryRouter>,
  )
}

function makeLoaders(): DirectoryLoaders {
  return {
    loadGroup: vi.fn().mockRejectedValue(new Error('not used')),
    loadPlace: vi.fn().mockRejectedValue(new Error('not used')),
    loadPerson: vi.fn().mockResolvedValue(person),
  }
}

describe('DirectoryRecordPage', () => {
  it('loads and shows the record named by the route', async () => {
    const loaders = makeLoaders()
    renderAt('/directory/person/1', loaders)
    expect(await screen.findByRole('heading', { name: 'George T. Charnwell, MD' })).toBeInTheDocument()
    expect(loaders.loadPerson).toHaveBeenCalledWith(1)
  })

  it('rejects a kind this page does not know, pointing to search', () => {
    const loaders = makeLoaders()
    renderAt('/directory/practice/1', loaders)
    expect(screen.getByText("We couldn't find that record")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Search for it instead.' })).toHaveAttribute('href', '/')
    expect(loaders.loadPerson).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric id', () => {
    const loaders = makeLoaders()
    renderAt('/directory/person/abc', loaders)
    expect(screen.getByText("We couldn't find that record")).toBeInTheDocument()
  })

  it('reads the record again on "Try again", with no other call', async () => {
    const loaders = makeLoaders()
    loaders.loadPerson = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(person)
    renderAt('/directory/person/1', loaders)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'George T. Charnwell, MD' })).toBeInTheDocument()
    expect(loaders.loadPerson).toHaveBeenCalledTimes(2)
    expect(loaders.loadGroup).not.toHaveBeenCalled()
    expect(loaders.loadPlace).not.toHaveBeenCalled()
  })

  it('shows the refused/error state when the loader rejects', async () => {
    const loaders = makeLoaders()
    loaders.loadPerson = vi.fn().mockRejectedValue(new Error('refused'))
    renderAt('/directory/person/1', loaders)
    expect(await screen.findByText("That record couldn't be opened")).toBeInTheDocument()
  })

  it('carries a link back to search', async () => {
    const loaders = makeLoaders()
    renderAt('/directory/person/1', loaders)
    await screen.findByRole('heading', { name: 'George T. Charnwell, MD' })
    expect(screen.getByRole('link', { name: /Back to search/ })).toHaveAttribute('href', '/')
  })

  it('makes the back link a 44 px target on phones', async () => {
    renderAt('/directory/person/1', makeLoaders())
    await screen.findByRole('heading', { name: 'George T. Charnwell, MD' })
    expect(screen.getByRole('link', { name: /Back to search/ }).className.split(' ')).toEqual(
      expect.arrayContaining(['max-[30rem]:min-h-11', 'inline-flex', 'items-center']))
  })
})
