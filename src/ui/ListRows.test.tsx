import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ListRows from './ListRows'

afterEach(() => cleanup())

interface Row {
  id: number
  name: string
  note: string
  code: string
}

const ROWS: Row[] = [
  { id: 1, name: 'Orrisvale Physical Therapy', note: 'Physical therapy · Waukesha', code: 'A-100' },
  { id: 2, name: 'Kestrow Regional Breast Health', note: 'Radiology · Caledonia', code: 'A-101' },
]

describe('ListRows', () => {
  it('renders the primary, secondary and meta text of every row', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        secondary={(r) => r.note}
        meta={(r) => r.code}
        ariaLabel="Providers"
      />,
    )
    expect(screen.getByText('Orrisvale Physical Therapy')).toBeInTheDocument()
    expect(screen.getByText('Physical therapy · Waukesha')).toBeInTheDocument()
    expect(screen.getByText('A-100')).toBeInTheDocument()
  })

  // No empty meta span on a row whose
  // meta says nothing (it still took the name line's gap).
  it('draws the meta span only for a row whose meta returns something', () => {
    const { container } = render(
      <ListRows
        rows={[...ROWS, { id: 3, name: 'No code', note: '', code: '' }, { id: 4, name: 'Null code', note: '', code: '' }]}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        meta={(r) => (r.id === 4 ? null : r.code)}
        ariaLabel="Providers"
      />,
    )
    const metas = [...container.querySelectorAll('.meta')]
    expect(metas.map((m) => m.textContent)).toEqual(['A-100', 'A-101'])
    const third = screen.getByText('No code').parentElement as HTMLElement
    expect(third.querySelector('.meta')).toBeNull()
    expect(third.children).toHaveLength(1)
  })

  it('draws no meta span at all without a meta function', () => {
    const { container } = render(<ListRows rows={ROWS} keyOf={(r) => r.id} primary={(r) => r.name} ariaLabel="Providers" />)
    expect(container.querySelector('.meta')).toBeNull()
  })

  it('makes a selectable row a button, marks the selected one current, and calls onSelect with the row', () => {
    const onSelect = vi.fn()
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        onSelect={onSelect}
        selectedKey={2}
        ariaLabel="Providers"
      />,
    )
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[1]).toHaveAttribute('aria-current', 'true')
    expect(buttons[0]).not.toHaveAttribute('aria-current')
    fireEvent.click(buttons[0])
    expect(onSelect).toHaveBeenCalledWith(ROWS[0])
  })

  it('with actions, renders no row buttons but does render the action buttons themselves', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        actions={(r) => <button type="button">{`Reopen ${r.name}`}</button>}
        ariaLabel="Providers"
      />,
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: ROWS[0].name })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Reopen ${ROWS[0].name}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Reopen ${ROWS[1].name}` })).toBeInTheDocument()
  })

  it('renders a status node on the status line', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        status={(r) => <span>{`Status for ${r.name}`}</span>}
        ariaLabel="Providers"
      />,
    )
    expect(screen.getByText(`Status for ${ROWS[0].name}`)).toBeInTheDocument()
    expect(screen.getByText(`Status for ${ROWS[1].name}`)).toBeInTheDocument()
  })

  it('marks an openable row with aria-expanded when isExpanded answers, and leaves the others unmarked', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        onSelect={() => {}}
        isExpanded={(r) => (r.id === 1 ? true : undefined)}
        ariaLabel="Rows"
      />,
    )
    const buttons = screen.getAllByRole('button')
    expect(buttons[0]).toHaveAttribute('aria-expanded', 'true')
    expect(buttons[1]).not.toHaveAttribute('aria-expanded')
  })

  it('renders expanded content under the row it is given, and no other', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        expanded={(r) => (r.id === 1 ? <div>{`Sites of ${r.name}`}</div> : null)}
        ariaLabel="Providers"
      />,
    )
    expect(screen.getByText('Sites of Orrisvale Physical Therapy')).toBeInTheDocument()
    expect(screen.queryByText(/Sites of Kestrow Regional Hospital/)).not.toBeInTheDocument()
  })

  // A line may stay one line with "..."
  // only when its whole text shows on hover.
  it('gives each cut line its whole text on hover: its own text when plain, or the title the caller passes for a node', () => {
    render(
      <ListRows
        rows={ROWS}
        keyOf={(r) => r.id}
        primary={(r) => <a href={`#${r.id}`}>{r.name}</a>}
        primaryTitle={(r) => r.name}
        secondary={(r) => r.note}
        tertiary={(r) => <em>{r.code}</em>}
        tertiaryTitle={(r) => `Code ${r.code}`}
        ariaLabel="Providers"
      />,
    )
    const name = screen.getByText('Orrisvale Physical Therapy').parentElement!
    expect(name).toHaveClass('truncate')
    expect(name).toHaveAttribute('title', 'Orrisvale Physical Therapy')
    expect(screen.getByText('Physical therapy · Waukesha')).toHaveAttribute('title', 'Physical therapy · Waukesha')
    expect(screen.getByText('A-100').parentElement).toHaveAttribute('title', 'Code A-100')
  })

  it('a node line with no title passed carries none (never a wrong one)', () => {
    render(<ListRows rows={ROWS} keyOf={(r) => r.id} primary={(r) => <b>{r.name}</b>} ariaLabel="Providers" />)
    expect(screen.getByText('Orrisvale Physical Therapy').parentElement).not.toHaveAttribute('title')
  })

  it('lets a row\'s actions wrap inside the row (containment)', () => {
    render(
      <ListRows
        rows={ROWS.slice(0, 1)}
        keyOf={(r) => r.id}
        primary={(r) => r.name}
        actions={() => <><button type="button">Reopen</button><button type="button">Edit</button></>}
        ariaLabel="Providers"
      />,
    )
    const box = screen.getByRole('button', { name: 'Reopen' }).parentElement!
    expect(box.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'max-w-full', 'min-w-0', 'ml-auto']))
  })
})
