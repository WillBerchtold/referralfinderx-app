import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ChoiceRow from './ChoiceRow'

afterEach(() => cleanup())

const OPTIONS = [
  { value: 'a', label: 'Wrong phone or fax', hint: 'The number rings somewhere else.' },
  { value: 'b', label: 'Moved or closed' },
] as const

describe('ChoiceRow', () => {
  it('is one named radio group, each choice named by its label and described by its hint', () => {
    render(<ChoiceRow legend="What's wrong?" options={OPTIONS} value={null} onChange={() => {}} />)
    const group = screen.getByRole('radiogroup', { name: "What's wrong?" })
    const first = within(group).getByRole('radio', { name: 'Wrong phone or fax' })
    expect(first).toHaveAccessibleDescription('The number rings somewhere else.')
    expect(within(group).getByRole('radio', { name: 'Moved or closed' })).not.toHaveAttribute('aria-describedby')
    expect(screen.getByText("What's wrong?", { selector: 'legend' })).toBeVisible()
  })

  it('marks the chosen row and reports a new choice', () => {
    const onChange = vi.fn()
    render(<ChoiceRow legend="Pick" options={OPTIONS} value="a" onChange={onChange} layout="wrap" />)
    expect(screen.getByRole('radio', { name: 'Wrong phone or fax' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Moved or closed' })).not.toBeChecked()
    const chosen = document.querySelector('[data-choice="a"]')!
    // The chosen row is the standard's `.choice[data-on]` (soft green ground, green edge, filled dot).
    expect(chosen).toHaveAttribute('data-on', 'true')
    expect(chosen.className).toContain('choice')
    expect(document.querySelector('[data-choice="b"]')).toHaveAttribute('data-on', 'false')
    fireEvent.click(screen.getByRole('radio', { name: 'Moved or closed' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('can keep its legend for screen readers only, and be switched off as a whole', () => {
    render(<ChoiceRow legend="Send it to" hideLegend disabled options={OPTIONS} value={null} onChange={() => {}} />)
    expect(screen.getByText('Send it to', { selector: 'legend' })).toHaveClass('sr-only')
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })

  it('is the plain radio by default: a dot and the word, no box', () => {
    render(<ChoiceRow legend="Pick" options={OPTIONS} value="a" onChange={() => {}} />)
    const row = document.querySelector('[data-choice="a"]')!
    expect(row).toHaveClass('choice')
    expect(row).not.toHaveClass('choice-boxed')
    expect(row.querySelector('.choice-dot')).not.toBeNull()
  })

  it('keeps the boxed row for a caller that asks for it', () => {
    render(<ChoiceRow boxed legend="Pick" options={OPTIONS} value="a" onChange={() => {}} />)
    const row = document.querySelector('[data-choice="a"]')!
    expect(row).toHaveClass('choice', 'choice-boxed')
    expect(document.querySelector('[data-choice="b"]')).toHaveClass('choice-boxed')
  })
})
