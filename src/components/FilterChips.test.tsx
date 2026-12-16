import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import FilterChips, { ToggleChip } from './FilterChips'

// The chip row under the filter bar -- yes/no chips with aria-pressed, and
// the Taking chip's menu that holds the "Show unknown" choice.

afterEach(cleanup)

describe('ToggleChip', () => {
  it('is one pressed-state button that flips on click', () => {
    const onToggle = vi.fn()
    render(<FilterChips><ToggleChip pressed={false} onToggle={onToggle}>Spanish spoken</ToggleChip></FilterChips>)
    const group = screen.getByRole('group', { name: 'More filters' })
    fireEvent.click(within(group).getByRole('button', { name: 'Spanish spoken', pressed: false }))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('with a menu, the chevron opens the choices; choosing one reports it and closes', () => {
    const onChange = vi.fn()
    render(
      <ToggleChip
        pressed
        onToggle={vi.fn()}
        menu={{
          ariaLabel: 'Which offices count as taking',
          title: 'Taking new patients',
          options: [
            { value: 'taking', label: 'Taking', hint: 'Only offices recorded as taking new patients' },
            { value: 'or-unrecorded', label: 'Taking or not recorded' },
          ],
          value: 'or-unrecorded',
          onChange,
        }}
      >
        Taking new patients
      </ToggleChip>,
    )
    expect(screen.getByRole('button', { name: 'Taking new patients', pressed: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Which offices count as taking' }))
    const menu = screen.getByRole('dialog', { name: 'Which offices count as taking' })
    expect(within(menu).getByRole('button', { name: 'Taking or not recorded', pressed: true })).toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('button', { name: /^Taking(?! or)/ }))
    expect(onChange).toHaveBeenCalledWith('taking')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('an unpressed chip marks no menu choice', () => {
    render(
      <ToggleChip
        pressed={false}
        onToggle={vi.fn()}
        menu={{ ariaLabel: 'Menu', title: 'T', options: [{ value: 'a', label: 'A' }], value: 'a', onChange: vi.fn() }}
      >
        Taking new patients
      </ToggleChip>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('button', { name: 'A', pressed: false })).toBeInTheDocument()
  })
})
