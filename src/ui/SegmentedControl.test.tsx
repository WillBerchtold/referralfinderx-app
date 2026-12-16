import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SegmentedControl from './SegmentedControl'

afterEach(() => cleanup())

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
]

function tabIndexes(): string[] {
  return screen.getAllByRole('radio').map((r) => r.getAttribute('tabindex') ?? '')
}

function Controlled({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  return <SegmentedControl ariaLabel="Pick one" options={OPTIONS} value={value} onChange={setValue} />
}

describe('SegmentedControl: one tab stop for the group', () => {
  it('with nothing chosen, the first segment is the tab stop and nothing is checked', () => {
    render(<SegmentedControl ariaLabel="Pick one" options={OPTIONS} value="" onChange={vi.fn()} />)
    expect(tabIndexes()).toEqual(['0', '-1', '-1'])
    for (const r of screen.getAllByRole('radio')) expect(r).toHaveAttribute('aria-checked', 'false')
  })

  it('with a value chosen, only the chosen segment is the tab stop (unchanged)', () => {
    render(<SegmentedControl ariaLabel="Pick one" options={OPTIONS} value="b" onChange={vi.fn()} />)
    expect(tabIndexes()).toEqual(['-1', '0', '-1'])
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('aria-checked', 'true')
  })

  it('from the first segment with nothing chosen, the arrows choose and move focus as before', () => {
    render(<Controlled initial="" />)
    const alpha = screen.getByRole('radio', { name: 'Alpha' })
    alpha.focus()
    fireEvent.keyDown(alpha, { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveFocus()
    expect(tabIndexes()).toEqual(['-1', '0', '-1'])
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Beta' }), { key: 'End' })
    expect(screen.getByRole('radio', { name: 'Gamma' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Gamma' }), { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveFocus()
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('aria-checked', 'true')
  })

  it('keeps the group and segment names', () => {
    render(<SegmentedControl ariaLabel="Pick one" options={OPTIONS} value="" onChange={vi.fn()} />)
    expect(screen.getByRole('radiogroup', { name: 'Pick one' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Alpha', 'Beta', 'Gamma'])
  })
})
