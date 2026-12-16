import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DirectoryRecordPanel from './DirectoryRecordPanel'
import type { DirectoryLoaders, GroupRecordData, PlaceRecordData } from '../../lib/directory'

afterEach(cleanup)

const group: GroupRecordData = {
  id: 10,
  name: 'Bellmarsh University Health',
  kind: 'health_system',
  website: '',
  verified_at: null,
  aliases: [],
  practices: [],
  places: [
    { id: 30, name: 'Brightmoor Building', kind: 'building', address_line: '20 Pemberlow Ave', town: 'Sheboygan', state: 'WI', postal_code: '53081', office_count: 1 },
  ],
  places_total: 1,
  tags: [],
}

const place: PlaceRecordData = {
  id: 30,
  name: 'Brightmoor Building',
  kind: 'building',
  address_line: '20 Pemberlow Avenue',
  town: 'Sheboygan',
  state: 'WI',
  postal_code: '53081',
  website: '',
  verified_at: null,
  group: { id: 10, name: 'Bellmarsh University Health' },
  offices: [],
  tags: [],
}

function makeLoaders(): DirectoryLoaders {
  return {
    loadGroup: vi.fn().mockResolvedValue(group),
    loadPlace: vi.fn().mockResolvedValue(place),
    loadPerson: vi.fn().mockRejectedValue(new Error('not used')),
  }
}

describe('DirectoryRecordPanel', () => {
  it('loads and shows the initial record', async () => {
    const loaders = makeLoaders()
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Bellmarsh University Health' })).toBeInTheDocument()
    expect(loaders.loadGroup).toHaveBeenCalledWith(10)
  })

  it('opens a place in the same panel on a plain click, without navigating the page', async () => {
    const loaders = makeLoaders()
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Bellmarsh University Health' })
    // The body renders a frame after the head (shell first).
    fireEvent.click(await screen.findByRole('link', { name: 'Brightmoor Building' }))
    expect(await screen.findByRole('heading', { name: 'Brightmoor Building' })).toBeInTheDocument()
    expect(loaders.loadPlace).toHaveBeenCalledWith(30)
  })

  it('builds a breadcrumb, and a click on an earlier stop returns to it', async () => {
    const loaders = makeLoaders()
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Bellmarsh University Health' })
    // The body renders a frame after the head (shell first).
    fireEvent.click(await screen.findByRole('link', { name: 'Brightmoor Building' }))
    await screen.findByRole('heading', { name: 'Brightmoor Building' })

    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Bellmarsh University Health' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Bellmarsh University Health' })).toBeInTheDocument())
  })

  it('shows a Back button once the trail has grown, and it steps back one stop', async () => {
    const loaders = makeLoaders()
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Bellmarsh University Health' })
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()

    // The body renders a frame after the head (shell first).
    fireEvent.click(await screen.findByRole('link', { name: 'Brightmoor Building' }))
    await screen.findByRole('heading', { name: 'Brightmoor Building' })

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Bellmarsh University Health' })).toBeInTheDocument())
  })

  it('calls onClose', async () => {
    const loaders = makeLoaders()
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} onClose={onClose} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Bellmarsh University Health' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows the refused/error state when the loader rejects', async () => {
    const loaders = makeLoaders()
    loaders.loadGroup = vi.fn().mockRejectedValue(new Error('refused'))
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    expect(await screen.findByText("That record couldn't be opened")).toBeInTheDocument()
  })

  it('shows no breadcrumb for the first record alone', async () => {
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={makeLoaders()} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Bellmarsh University Health' })
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
  })

  it('reads the same record again on "Try again"', async () => {
    const loaders = makeLoaders()
    loaders.loadGroup = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(group)
    render(
      <MemoryRouter>
        <DirectoryRecordPanel kind="group" id={10} loaders={loaders} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Bellmarsh University Health' })).toBeInTheDocument()
    expect(loaders.loadGroup).toHaveBeenCalledTimes(2)
  })
})
