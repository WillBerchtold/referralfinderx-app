import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Table, TBody, TD, TH, THead, TR } from './Table'

afterEach(() => cleanup())

interface Row {
  id: number
  name: string
  selectable: boolean
}

const ROWS: Row[] = [
  { id: 1, name: 'Row One', selectable: true },
  { id: 2, name: 'Row Two', selectable: false },
  { id: 3, name: 'Row Three', selectable: true },
]

function renderTable(onSelect: (id: number) => void) {
  return render(
    <Table caption="Test rows">
      <TBody>
        {ROWS.map((r) => (
          <TR key={r.id} onSelect={r.selectable ? () => onSelect(r.id) : undefined}>
            <TD>{r.name}</TD>
          </TR>
        ))}
      </TBody>
    </Table>,
  )
}

describe('TR arrow key navigation', () => {
  it('moves focus to the next selectable row on ArrowDown', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowOne = screen.getByText('Row One').closest('tr')!
    rowOne.focus()
    fireEvent.keyDown(rowOne, { key: 'ArrowDown' })
    expect(screen.getByText('Row Three').closest('tr')).toHaveFocus()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('moves focus to the previous selectable row on ArrowUp', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowThree = screen.getByText('Row Three').closest('tr')!
    rowThree.focus()
    fireEvent.keyDown(rowThree, { key: 'ArrowUp' })
    expect(screen.getByText('Row One').closest('tr')).toHaveFocus()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('leaves focus on the last row when ArrowDown is pressed there', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowThree = screen.getByText('Row Three').closest('tr')!
    rowThree.focus()
    fireEvent.keyDown(rowThree, { key: 'ArrowDown' })
    expect(rowThree).toHaveFocus()
  })

  it('leaves focus on the first row when ArrowUp is pressed there', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowOne = screen.getByText('Row One').closest('tr')!
    rowOne.focus()
    fireEvent.keyDown(rowOne, { key: 'ArrowUp' })
    expect(rowOne).toHaveFocus()
  })

  it('skips the non-selectable row entirely', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowTwo = screen.getByText('Row Two').closest('tr')!
    expect(rowTwo).not.toHaveAttribute('tabindex')
  })

  it('still calls onSelect on Enter, while arrowing does not select', () => {
    const onSelect = vi.fn()
    renderTable(onSelect)
    const rowOne = screen.getByText('Row One').closest('tr')!
    rowOne.focus()
    fireEvent.keyDown(rowOne, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith(1)
    onSelect.mockClear()
    fireEvent.keyDown(rowOne, { key: 'ArrowDown' })
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('Table at every width', () => {
  it('sets no width floor, so it never pushes the page sideways', () => {
    const { container } = renderTable(vi.fn())
    const table = container.querySelector('table')!
    expect(table.style.minWidth).toBe('')
    // No box of its own that scrolls: the frame and its query container only.
    for (const el of container.querySelectorAll('div')) {
      expect(el.className).not.toMatch(/overflow-(x-)?(auto|scroll)/)
    }
  })

  it('names every body cell after its column, for the card layout under 760 wide', () => {
    render(
      <Table caption="Offices">
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Town</TH>
            <TH>Phone</TH>
          </TR>
        </THead>
        <TBody>
          <TR>
            <TD>Kestrow Regional Hospital</TD>
            <TD>Caledonia</TD>
            <TD>262-555-0142</TD>
          </TR>
          <TR>
            <TD colSpan={3}>Ages 18 and over</TD>
          </TR>
        </TBody>
      </Table>,
    )
    expect(screen.getByText('Caledonia')).toHaveAttribute('data-label', 'Town')
    expect(screen.getByText('262-555-0142')).toHaveAttribute('data-label', 'Phone')
    // A cell spanning the row is a line of its own, with no column name.
    expect(screen.getByText('Ages 18 and over')).not.toHaveAttribute('data-label')
  })
})

