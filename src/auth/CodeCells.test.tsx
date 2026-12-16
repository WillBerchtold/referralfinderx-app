import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import CodeCells from './CodeCells'

afterEach(() => cleanup())

function Harness({ error }: { error?: string }) {
  const [code, setCode] = useState('')
  return <CodeCells code={code} setCode={setCode} error={error} />
}

describe('CodeCells', () => {
  it('is ONE one-time-code field over drawn cells that screen readers skip', () => {
    const { container } = render(<Harness />)
    const inputs = container.querySelectorAll('input')
    expect(inputs).toHaveLength(1)
    const input = screen.getByLabelText('6-digit code')
    expect(input).toBe(inputs[0])
    expect(input).toHaveAttribute('autocomplete', 'one-time-code')
    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveClass('code-input')
    const cells = container.querySelector('.code-cells .cells')
    expect(cells).toHaveAttribute('aria-hidden', 'true')
    expect(cells?.querySelectorAll('span')).toHaveLength(6)
  })

  it('takes a pasted code with spaces or a dash whole (no maxlength cutting it short)', () => {
    render(<Harness />)
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement
    expect(input).not.toHaveAttribute('maxlength')
    fireEvent.change(input, { target: { value: '123 456' } })
    expect(input.value).toBe('123456')
    fireEvent.change(input, { target: { value: 'Code: 654-321 extra 9' } })
    expect(input.value).toBe('654321')
  })

  it('keeps digits only, six at most', () => {
    render(<Harness />)
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement
    fireEvent.change(input, { target: { value: '12a3' } })
    expect(input.value).toBe('123')
    fireEvent.change(input, { target: { value: '12345678' } })
    expect(input.value).toBe('123456')
  })

  it('lights the cell the next digit lands in while focused', () => {
    const { container } = render(<Harness />)
    const input = screen.getByLabelText('6-digit code')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '12' } })
    const spans = [...container.querySelectorAll('.cells span')]
    // classList, not an exact className match: each span also carries the
    // `code-digit` typography class now that it draws its own digit.
    expect(spans.map((s) => s.classList.contains('on'))).toEqual([false, false, true, false, false, false])
    fireEvent.blur(input)
    expect(container.querySelectorAll('.cells span.on')).toHaveLength(0)
  })

  it('draws each digit inside its own cell, not the (invisible) input', () => {
    const { container } = render(<Harness />)
    const input = screen.getByLabelText('6-digit code') as HTMLInputElement
    fireEvent.change(input, { target: { value: '482913' } })
    const spans = [...container.querySelectorAll('.cells span')]
    expect(spans.map((s) => s.textContent)).toEqual(['4', '8', '2', '9', '1', '3'])
    // The visible glyphs are the cells' own text, centred by layout rather
    // than by matching the input's letter-spacing to the cell pitch (the
    // live bug: every digit sat one cell off). The input draws nothing.
    expect(input).toHaveClass('text-transparent', 'caret-transparent')
    expect(input.className).not.toMatch(/letter-spacing/)
  })

  it('leaves the not-yet-typed cells empty', () => {
    const { container } = render(<Harness />)
    const input = screen.getByLabelText('6-digit code')
    fireEvent.change(input, { target: { value: '48' } })
    const spans = [...container.querySelectorAll('.cells span')]
    expect(spans.map((s) => s.textContent)).toEqual(['4', '8', '', '', '', ''])
  })

  it('draws a wrong code as the bad cells plus an announced line tied to the field', () => {
    const { container } = render(<Harness error="That code didn't match." />)
    expect(container.querySelector('.code-cells')).toHaveClass('bad')
    const input = screen.getByLabelText('6-digit code')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent("That code didn't match.")
    expect(alert).toHaveClass('error-line')
    expect(input.getAttribute('aria-describedby')).toBe(alert.id)
  })
})
