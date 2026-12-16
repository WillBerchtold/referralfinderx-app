import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Field from './Field'
import Input from './Input'

afterEach(cleanup)

/**
 * The design standard's intake form: one box per question, the label inside
 * it, the value under the label. The hint and the error are under the box.
 */
describe('Field, the form cell', () => {
  it('puts the label and the control in one box, and the hint and error under it', () => {
    render(
      <Field label="Fax" hint="Ten digits." error="A fax has 10 digits. This one has 8.">
        {(f) => <Input {...f} defaultValue="262-555-02" invalid />}
      </Field>,
    )
    const input = screen.getByLabelText('Fax')
    const cell = input.closest('.field-cell')!
    expect(cell).not.toBeNull()
    expect(cell.querySelector('label')).toHaveTextContent('Fax')
    expect(cell).toHaveClass('is-error')
    const hint = screen.getByText('Ten digits.')
    const alert = screen.getByRole('alert')
    expect(cell.contains(hint)).toBe(false)
    expect(cell.contains(alert)).toBe(false)
    expect(input).toHaveAccessibleDescription(/Ten digits\./)
    expect(alert).toHaveTextContent('A fax has 10 digits. This one has 8.')
  })

  it('marks a required box with an asterisk and says so in words', () => {
    render(<Field label="Office name" required>{(f) => <Input {...f} />}</Field>)
    expect(screen.getByLabelText(/Office name/)).toBeInTheDocument()
    expect(screen.getByText('(required)')).toHaveClass('sr-only')
  })

  it('says Changed beside the label and shows what was there, in words', () => {
    render(
      <Field label="Fax" changed was="Was 920-555-0133">
        {(f) => <Input {...f} defaultValue="920-555-0134" />}
      </Field>,
    )
    const cell = screen.getByLabelText(/Fax/).closest('.field-cell')!
    expect(cell).toHaveClass('edited')
    expect(cell).toHaveTextContent('Changed')
    expect(cell).toHaveTextContent('Was 920-555-0133')
  })

  it('keeps the first child of a fragment in the box and puts what follows under it', () => {
    render(
      <Field label="Condition text">
        {(f) => (
          <>
            <Input {...f} />
            <p role="note">Leave out patient names.</p>
          </>
        )}
      </Field>,
    )
    const cell = screen.getByLabelText('Condition text').closest('.field-cell')!
    expect(cell.contains(screen.getByRole('note'))).toBe(false)
    expect(screen.getByRole('note').parentElement).toBe(cell.parentElement)
  })
})
