import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SearchSelect from './SearchSelect'

beforeEach(() => {
  // jsdom has no Element.scrollIntoView: the list's keep-the-cursor-visible
  // effect calls it on every highlight move.
  window.HTMLElement.prototype.scrollIntoView ??= vi.fn()
})

/**
 * `SearchSelect` takes an option `note` (look-alike hint, active option
 * only, read through the search box's `aria-describedby`) and an
 * always-visible `hint`, plus a `renderChip` override. Without them the
 * option row reads as a plain option.
 *
 * The pick list is the shared overlay part. The closed field is a combobox button that says the chosen value in bold; the
 * list it opens carries the search box (`.pop-search`, a searchbox) and, for
 * several picks, the foot with the count and Done (`.pop-foot`).
 */
afterEach(() => cleanup())

const OPTIONS = [{ value: 'Allergy' }, { value: 'Cardiology' }]

/** Opens the pick list by pressing its field; returns the search box inside the list. */
function open(props?: Partial<React.ComponentProps<typeof SearchSelect>>) {
  render(
    <SearchSelect placeholder="Pick" options={OPTIONS} value={[]} onChange={() => {}} {...props} />,
  )
  fireEvent.click(screen.getByRole('combobox'))
  return screen.getByRole('searchbox')
}

describe('SearchSelect without note or hint', () => {
  it('renders the option row exactly as today', () => {
    open()
    const rows = screen.getAllByRole('option')
    expect(rows).toHaveLength(2)
    expect(rows[0].outerHTML).toMatchSnapshot()
    expect(screen.getByRole('searchbox')).not.toHaveAttribute('aria-describedby')
  })
})

describe('SearchSelect option note', () => {
  const NOTED = [
    { value: 'Allergy', note: 'Allergy is the specialty for allergies.' },
    { value: 'Cardiology', note: 'Cardiology is the specialty for the heart.' },
  ]

  it('shows the note only on the active option, described from the input', () => {
    const input = open({ options: NOTED })
    // The cursor starts on the first option: its note shows, the other's does not.
    const firstNote = screen.getByText('Allergy is the specialty for allergies.')
    expect(screen.queryByText('Cardiology is the specialty for the heart.')).toBeNull()
    // The note stays out of the option's accessible name, and the focused
    // input — never the option — points at it (focus never leaves the input).
    expect(screen.getByRole('option', { name: 'Allergy' })).toBeVisible()
    expect(input).toHaveAttribute('aria-describedby', firstNote.id)
    expect(firstNote).toHaveAttribute('aria-hidden', 'true')
  })

  it('moves the note with the highlight', () => {
    const input = open({ options: NOTED })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.queryByText('Allergy is the specialty for allergies.')).toBeNull()
    const secondNote = screen.getByText('Cardiology is the specialty for the heart.')
    expect(input).toHaveAttribute('aria-describedby', secondNote.id)
    expect(screen.getByRole('option', { name: 'Cardiology' })).toBeVisible()
  })
})

describe('SearchSelect option hint', () => {
  it('always shows the hint, on every option', () => {
    open({
      options: [
        { value: 'PT/OT', hint: 'Adds two: Physical Therapy and Occupational Therapy' },
        { value: 'Cardiology' },
      ],
    })
    expect(
      screen.getByText('Adds two: Physical Therapy and Occupational Therapy'),
    ).toBeVisible()
    expect(screen.getByRole('searchbox')).not.toHaveAttribute('aria-describedby')
  })
})

describe('SearchSelect renderChip', () => {
  it('replaces the default chip, and the field stays the chip editor', () => {
    const onChange = vi.fn()
    render(
      <SearchSelect
        placeholder="Pick"
        options={OPTIONS}
        value={['Allergy']}
        onChange={onChange}
        renderChip={(v) => <span data-testid={`custom-${v}`}>{v}!</span>}
      />,
    )
    expect(screen.getByTestId('custom-Allergy')).toHaveTextContent('Allergy!')
    expect(document.querySelector('.chip.accent')).toBeNull()
    // The typing is in the field itself: no closed value, no search box in a list.
    expect(screen.getByRole('combobox').tagName).toBe('INPUT')
    expect(screen.queryByRole('searchbox')).toBeNull()
  })
})

describe('SearchSelect, short forms and counts', () => {
  const PLANS = [
    { value: 'Ashcombe Health', count: 12 },
    { value: 'Bramblecote Health Plan', count: 30, aliases: ['BHP'] },
    { value: 'Northfield Health Plan', count: 9, aliases: ['NFP'] },
  ]

  it('finds a plan by its short form, and never prints the short form in the list', () => {
    const input = open({ options: PLANS })
    fireEvent.change(input, { target: { value: 'bhp' } })
    const rows = screen.getAllByRole('option')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Bramblecote Health Plan')
    expect(rows[0]).not.toHaveTextContent('BHP')
  })

  it('shows each count by default, and none when the caller says a search is on', () => {
    open({ options: PLANS })
    expect(screen.getAllByRole('option')[1]).toHaveTextContent('30')
    cleanup()
    open({ options: PLANS, showCounts: false })
    const rows = screen.getAllByRole('option')
    expect(rows[1]).toHaveTextContent('Bramblecote Health Plan')
    expect(rows[1]).not.toHaveTextContent('30')
  })

  it('draws a check box on every row of a multi-pick, ticked on the chosen ones', () => {
    open({ options: PLANS, value: ['Ashcombe Health'] })
    const marks = document.querySelectorAll('.chk-mark')
    expect(marks).toHaveLength(3)
    expect(marks[0]).toHaveAttribute('data-on', 'true')
    expect(marks[1]).toHaveAttribute('data-on', 'false')
  })
})

describe('SearchSelect, the closed field and the list as the standard draws them', () => {
  const PLANS = [
    { value: 'Ashcombe Health', count: 12 },
    { value: 'BlueCross BlueShield of Wisconsin', count: 30 },
    { value: 'Tarnwell Health Plan', count: 9 },
  ]
  const mount = (value: string[], extra?: Partial<React.ComponentProps<typeof SearchSelect>>) =>
    render(
      <SearchSelect ariaLabel="Insurance" placeholder="Search plans…" options={PLANS} value={value} onChange={() => {}} {...extra} />,
    )

  it('says the picks as one bold value, never as chips', () => {
    mount(['Ashcombe Health', 'Tarnwell Health Plan'])
    const field = screen.getByRole('combobox', { name: 'Insurance' })
    expect(field).toHaveTextContent('2 picked: Ashcombe Health, Tarnwell Health Plan')
    expect(field).toHaveAttribute('title', '2 picked: Ashcombe Health, Tarnwell Health Plan')
    expect(document.querySelector('.chip')).toBeNull()
    expect(field.querySelector('.pv')).not.toHaveClass('none')
  })

  it('shows the placeholder, muted, while nothing is picked, and a single pick as its name', () => {
    mount([])
    expect(screen.getByRole('combobox', { name: 'Insurance' })).toHaveTextContent('Search plans…')
    expect(document.querySelector('.pv')).toHaveClass('none')
    cleanup()
    mount(['Ashcombe Health'], { multiple: false })
    expect(screen.getByRole('combobox', { name: 'Insurance' })).toHaveTextContent(/^Ashcombe Health$/)
  })

  it('opens with the search box and the foot inside the list, focus in the search box', () => {
    mount(['Ashcombe Health', 'Tarnwell Health Plan'])
    fireEvent.click(screen.getByRole('combobox', { name: 'Insurance' }))
    const search = screen.getByRole('searchbox', { name: 'Search Insurance' })
    expect(search.closest('.pop-search')).not.toBeNull()
    expect(search).toHaveFocus()
    const foot = document.querySelector('.pop-foot') as HTMLElement
    expect(foot).toHaveTextContent('2 picked')
    expect(foot.querySelector('button')).toHaveTextContent('Done')
    // The search box and the foot are in the list, and the rows between them.
    const list = search.closest('.pick-pop') as HTMLElement
    expect(list.contains(foot)).toBe(true)
    expect(list.contains(screen.getByRole('listbox'))).toBe(true)
  })

  it('has no foot for a single pick, and picking closes the list and returns to the field', () => {
    const onChange = vi.fn()
    mount([], { multiple: false, onChange })
    fireEvent.click(screen.getByRole('combobox', { name: 'Insurance' }))
    expect(document.querySelector('.pop-foot')).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /Ashcombe Health/ }))
    expect(onChange).toHaveBeenCalledWith(['Ashcombe Health'])
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Insurance' })).toHaveFocus()
  })

  it('keeps the list open while picking several, and Done closes it', () => {
    const onChange = vi.fn()
    mount(['Ashcombe Health'], { onChange })
    fireEvent.click(screen.getByRole('combobox', { name: 'Insurance' }))
    fireEvent.click(screen.getByRole('option', { name: /Tarnwell Health Plan/ }))
    expect(onChange).toHaveBeenCalledWith(['Ashcombe Health', 'Tarnwell Health Plan'])
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Insurance' })).toHaveFocus()
  })

  it('opens from the keyboard, and a typed letter starts the search', () => {
    mount([])
    const field = screen.getByRole('combobox', { name: 'Insurance' })
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(field).toHaveFocus()
    fireEvent.keyDown(field, { key: 't' })
    expect(screen.getByRole('searchbox')).toHaveValue('t')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Tarnwell Health Plan')]),
    )
  })

  it('gives a row its whole name as a title and lets a long name wrap instead of cutting it', () => {
    mount([])
    fireEvent.click(screen.getByRole('combobox', { name: 'Insurance' }))
    const row = screen.getByRole('option', { name: /BlueCross BlueShield of Wisconsin/ })
    expect(row).toHaveAttribute('title', 'BlueCross BlueShield of Wisconsin')
    expect(row.querySelector('.truncate')).toBeNull()
  })

  it('returns to the page order from the last control with Tab', () => {
    mount(['Ashcombe Health'])
    fireEvent.click(screen.getByRole('combobox', { name: 'Insurance' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Done' }), { key: 'Tab' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Insurance' })).toHaveFocus()
  })
})

describe('SearchSelect, picked chip hover text', () => {
  it('the default picked chip carries its whole value as hover text', () => {
    render(<SearchSelect placeholder="Pick" options={[]} value={['A very long specialty name that the chip cuts']} onChange={() => {}} allowCreate />)
    expect(screen.getByTitle('A very long specialty name that the chip cuts')).toBeInTheDocument()
  })

  it('a town option reads "name · town" as its title, shows the town under the name, and names its own listbox', () => {
    render(
      <SearchSelect
        placeholder="Pick"
        options={[{ value: '4', label: 'Hartlemere View Pediatrics', town: 'Caledonia', pin: true }]}
        value={[]}
        onChange={() => {}}
        multiple={false}
        renderChip={() => null}
        listboxId="town-list"
        ariaDescribedBy="hint-1 err-1"
        invalid
      />,
    )
    const box = screen.getByRole('combobox')
    fireEvent.focus(box)
    const row = screen.getByRole('option')
    expect(row).toHaveAttribute('title', 'Hartlemere View Pediatrics · Caledonia')
    expect(row.querySelector('.cl-opt-town')?.textContent).toBe('Caledonia')
    expect(document.getElementById('town-list')).toHaveAttribute('role', 'listbox')
    expect(box).toHaveAttribute('aria-controls', 'town-list')
    expect(box).toHaveAttribute('aria-describedby', 'hint-1 err-1')
    expect(box).toHaveAttribute('aria-invalid', 'true')
  })

  it('tells the caller what is typed', () => {
    const typed = vi.fn()
    render(<SearchSelect placeholder="Pick" options={[]} value={[]} onChange={() => {}} allowCreate onQueryChange={typed} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Har' } })
    expect(typed).toHaveBeenLastCalledWith('Har')
  })
})
