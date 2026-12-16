import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { EveryOfficeTools, type EveryOfficeToolsProps } from './EveryOfficeList'
import type { ColumnKey } from '../../lib/columns'

// Sort and Columns, the two tools in the result line. Tests for the result
// faces live with the faces in compact/.

vi.mock('../../lib/uiPrefs', () => ({ useUiPref: vi.fn() }))

afterEach(cleanup)

const DEFAULTS: ColumnKey[] = ['provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi']

function setupTools(props: Partial<EveryOfficeToolsProps> = {}) {
  const all: EveryOfficeToolsProps = {
    selectedColumns: DEFAULTS,
    onToggleColumn: vi.fn(),
    activeInsurances: [],
    sortKey: 'provider_name',
    sortDir: 'asc',
    onSort: vi.fn(),
    ...props,
  }
  const utils = render(<EveryOfficeTools {...all} />)
  return { ...utils, props: all }
}

let fetchSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => { fetchSpy = vi.spyOn(globalThis, 'fetch') })
afterEach(() => { fetchSpy.mockRestore() })

describe('Every office: sort and columns', () => {
  it('sorts by a field the faces show; the current one flips its direction', () => {
    const { props } = setupTools()
    fireEvent.click(screen.getByRole('button', { name: /Sorted by group, then office, ascending/ }))
    const menu = screen.getByRole('menu', { name: 'Sort offices' })
    // Phone and Ages seen have no server sort, so they are not offered.
    expect(within(menu).getAllByRole('menuitemradio').map((b) => b.textContent)).toEqual([
      expect.stringContaining('Group, then office'), 'Specialty', 'Town', 'New patients',
    ])
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Town' }))
    expect(props.onSort).toHaveBeenCalledWith('location')
  })

  it('names the name sort "Group, then office": it sorts by the full name, so rows cluster by group', () => {
    // The server sorts provider_name (group + office) while
    // the face shows the short label. Only the words change -- the key, the
    // API param and the column's own label ("Office") stay.
    const { props } = setupTools()
    const trigger = screen.getByRole('button', { name: 'Sorted by group, then office, ascending. Change sort' })
    expect(trigger).toHaveTextContent('Sort: Group, then office')
    fireEvent.click(trigger)
    const menu = screen.getByRole('menu', { name: 'Sort offices' })
    expect(within(menu).queryByRole('menuitemradio', { name: /^Office/ })).toBeNull()
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /^Group, then office/ }))
    expect(props.onSort).toHaveBeenCalledWith('provider_name')
  })

  it('carries the column picker beside Sort, for the result line', () => {
    setupTools()
    fireEvent.click(screen.getByRole('button', { name: 'Columns' }))
    expect(screen.getByRole('dialog', { name: 'Choose what each office shows' })).toBeInTheDocument()
  })

  it('draws Sort and Columns as the same outlined button, so the pair carries one weight', () => {
    setupTools()
    expect(screen.getByRole('button', { name: /Sorted by/ })).toHaveClass('btn-secondary')
    expect(screen.getByRole('button', { name: 'Columns' })).toHaveClass('btn-secondary')
  })

  it('makes no request of its own', () => {
    setupTools()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
