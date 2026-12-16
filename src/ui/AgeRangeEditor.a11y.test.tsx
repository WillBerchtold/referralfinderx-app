import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AgeRangeEditor, { type AgeRangeRow } from './AgeRangeEditor'

afterEach(() => cleanup())

/* The "Ages seen" list must not hold its chips' remove buttons (or the
   empty line) as direct children, which a list may not have (axe
   aria-required-children, WCAG 1.3.1). Every child is a list item. */
describe('AgeRangeEditor, the "Ages seen" list', () => {
  it('holds one list item per chip, with its remove button inside it', () => {
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 216 }, { minAgeMonths: 216, underAgeMonths: null }]
    render(<AgeRangeEditor ranges={ranges} onChange={vi.fn()} onClearAll={vi.fn()} />)
    const list = screen.getByRole('list', { name: 'Ages seen' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    for (const child of list.children) expect(child).toHaveAttribute('role', 'listitem')
    expect(within(items[0]).getByRole('button', { name: /^Remove / })).toBeInTheDocument()
  })

  it('says "Ages not recorded" as a list item when there are none', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    const list = screen.getByRole('list', { name: 'Ages seen' })
    for (const child of list.children) expect(child).toHaveAttribute('role', 'listitem')
    expect(within(list).getByText('Ages not recorded')).toBeInTheDocument()
  })
})
