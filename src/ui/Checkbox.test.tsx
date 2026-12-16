import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import Checkbox from './Checkbox'

afterEach(cleanup)

/** The design standard's check box: a real input, ticked green, never filled. */
describe('Checkbox', () => {
  it('is a real check box named by its label, and reports a press', () => {
    const onChange = vi.fn()
    render(<Checkbox label="Spanish spoken" onChange={onChange} />)
    const box = screen.getByRole('checkbox', { name: 'Spanish spoken' })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('draws the tick after the input so the sheet can show it when ticked', () => {
    render(<Checkbox label="Taking new patients" defaultChecked />)
    const box = screen.getByRole('checkbox')
    expect(box).toBeChecked()
    const tick = box.nextElementSibling!
    expect(tick.tagName.toLowerCase()).toBe('svg')
    expect(tick).toHaveClass('ico-tick')
    expect(box.closest('.chk-box')).not.toBeNull()
  })

  it('draws its tick at the standard\'s 13 px', () => {
    render(<Checkbox label="Taking new patients" defaultChecked />)
    const tick = screen.getByRole('checkbox').nextElementSibling as SVGElement
    expect(tick.style.width).toBe('13px')
    expect(tick.style.height).toBe('13px')
  })

  it('is part ticked on request, and can be disabled', () => {
    render(<><Checkbox label="Some offices" indeterminate /><Checkbox label="Include closed" disabled /></>)
    expect((screen.getByRole('checkbox', { name: 'Some offices' }) as HTMLInputElement).indeterminate).toBe(true)
    expect(screen.getByRole('checkbox', { name: 'Include closed' })).toBeDisabled()
  })
})
