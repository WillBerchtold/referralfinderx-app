import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import SearchSelect, { type ComboOption } from './SearchSelect'

/**
 * `SearchSelect`'s second group (`more`), the rows a caller has already
 * matched for the typed text (the standard list's names the clinic has not
 * used), drawn after the matching options under one heading.
 */

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView ??= vi.fn()
})
afterEach(() => cleanup())

const HEADING = 'More from the ReferralFinderX list'
const CLINIC: ComboOption[] = [{ value: 'Cardiac Rehab', count: 4 }, { value: 'Neurology', count: 2 }]

function Editor({
  more,
  initial = [] as string[],
  onChange,
}: {
  more?: { title: string; options: ComboOption[] }
  initial?: string[]
  onChange?: (v: string[]) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <SearchSelect
      placeholder="Search the list…"
      ariaLabel="Tags"
      options={CLINIC}
      value={value}
      onChange={(v) => { setValue(v); onChange?.(v) }}
      allowCreate
      canCreate={() => false}
      more={more}
    />
  )
}

const typeInto = (input: HTMLElement, text: string) => {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
}

describe('the second group follows the clinic group, under its heading', () => {
  it('clinic matches first, then the heading and the extra rows in order', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Cardiology' }, { value: 'Cardiac Surgery' }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const names = screen.getAllByRole('option').map((o) => o.textContent)
    expect(names[0]).toContain('Cardiac Rehab')
    expect(names.slice(1)).toEqual(['Cardiology', 'Cardiac Surgery'])
    expect(screen.getByText(HEADING)).toBeInTheDocument()
  })

  it('rows the caller matched by another spelling are shown even when the typed text is not in them', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Physical Therapy' }] }} />)
    typeInto(screen.getByRole('combobox'), 'PT')
    expect(screen.getByRole('option', { name: 'Physical Therapy' })).toBeInTheDocument()
  })

  it('an extra row already among the options or picked is not repeated (case-insensitive)', () => {
    render(
      <Editor
        initial={['Cardiology']}
        more={{ title: HEADING, options: [{ value: 'cardiac rehab' }, { value: 'CARDIOLOGY' }, { value: 'Cardiac Surgery' }] }}
      />,
    )
    typeInto(screen.getByRole('combobox'), 'card')
    const group = screen.getByRole('group', { name: HEADING })
    expect(within(group).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cardiac Surgery'])
  })

  it('with no extra rows there is no heading and no group', () => {
    render(<Editor more={{ title: HEADING, options: [] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.queryByText(HEADING)).toBeNull()
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('a caller that passes no `more` draws no group and no heading', () => {
    render(<Editor />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })
})

describe('extra rows carry no count', () => {
  it('the clinic row keeps its count; the extra row shows none even if one is passed', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Cardiology', count: 9 }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.getByRole('option', { name: /Cardiac Rehab/ })).toHaveTextContent('4')
    const lib = screen.getByRole('option', { name: 'Cardiology' })
    expect(lib.querySelector('.num')).toBeNull()
    expect(lib).not.toHaveTextContent('9')
  })
})

describe('an extra row is picked through the normal pick path', () => {
  it('a click adds the value and clears the typed text', () => {
    const onChange = vi.fn()
    render(<Editor onChange={onChange} more={{ title: HEADING, options: [{ value: 'Cardiology' }] }} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    fireEvent.click(screen.getByRole('option', { name: 'Cardiology' }))
    expect(onChange).toHaveBeenLastCalledWith(['Cardiology'])
    expect(input).toHaveValue('')
  })

  it('arrowing past the clinic rows to the extra row and pressing Enter picks it', () => {
    const onChange = vi.fn()
    render(<Editor onChange={onChange} more={{ title: HEADING, options: [{ value: 'Cardiology' }] }} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith(['Cardiology'])
    expect(input).toHaveValue('')
  })
})

describe('the group is announced and the keyboard crosses it', () => {
  it('role="group" labelled by a role="presentation" heading inside the listbox', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Cardiology' }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const listbox = screen.getByRole('listbox')
    const group = within(listbox).getByRole('group', { name: HEADING })
    const headId = group.getAttribute('aria-labelledby')!
    const head = document.getElementById(headId)!
    expect(head).toHaveAttribute('role', 'presentation')
    expect(group.contains(head)).toBe(true)
    // The PlacePicker head's look: muted, 13 px, semibold.
    expect(head.className).toContain('font-semibold')
    expect(head.className).toContain('text-[length:var(--fs-13)]')
    expect(head.className).toContain('text-[var(--ds-color-muted)]')
  })

  it('the arrows move through both groups in order and wrap', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Cardiology' }, { value: 'Cardiac Surgery' }] }} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    const activeName = () => document.getElementById(input.getAttribute('aria-activedescendant')!)?.textContent
    expect(activeName()).toContain('Cardiac Rehab')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeName()).toBe('Cardiology')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeName()).toBe('Cardiac Surgery')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeName()).toContain('Cardiac Rehab')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(activeName()).toBe('Cardiac Surgery')
  })

  it('with only extra rows there is no "No matches" line', () => {
    render(<Editor more={{ title: HEADING, options: [{ value: 'Physical Therapy' }] }} />)
    typeInto(screen.getByRole('combobox'), 'PT')
    expect(screen.queryByText(/No matches for/)).toBeNull()
    expect(screen.getByRole('option', { name: 'Physical Therapy' })).toBeInTheDocument()
  })

  it('with neither group, "No matches" and the empty action show', () => {
    render(
      <SearchSelect
        placeholder="Search"
        options={CLINIC}
        value={[]}
        onChange={() => {}}
        allowCreate
        canCreate={() => false}
        more={{ title: HEADING, options: [] }}
        emptyAction={() => <button type="button">Ask us to add it</button>}
      />,
    )
    typeInto(screen.getByRole('combobox'), 'zzz')
    expect(screen.getByText(/No matches for/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask us to add it' })).toBeInTheDocument()
    expect(screen.queryByText(HEADING)).toBeNull()
  })

  it('the "n of m shown" line still counts only the clinic group', () => {
    const many: ComboOption[] = Array.from({ length: 45 }, (_, i) => ({ value: `Card ${i + 1}` }))
    render(
      <SearchSelect
        placeholder="Search"
        options={many}
        value={[]}
        onChange={() => {}}
        allowCreate
        canCreate={() => false}
        more={{ title: HEADING, options: [{ value: 'Cardiology' }] }}
      />,
    )
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.getByText(/40 of 45 of your names shown/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Cardiology' })).toBeInTheDocument()
  })
})
