import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Button from './Button'

afterEach(cleanup)

/**
 * The design standard's buttons: radius 6 and solid, one primary, the busy
 * state as dots and words, danger without a red block.
 */
describe('Button', () => {
  it('draws each kind with the standard class', () => {
    render(
      <>
        <Button variant="primary">Copy fax</Button>
        <Button>Suggest a change</Button>
        <Button variant="text">Undo</Button>
        <Button variant="quiet">Cancel</Button>
        <Button variant="ghost">Back</Button>
        <Button variant="danger">Remove</Button>
        <Button variant="danger-solid">Remove for good</Button>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Copy fax' })).toHaveClass('btn', 'btn-primary')
    expect(screen.getByRole('button', { name: 'Suggest a change' })).toHaveClass('btn', 'btn-secondary')
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveClass('btn-text')
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('btn-quiet')
    expect(screen.getByRole('button', { name: 'Back' })).toHaveClass('btn-ghost')
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveClass('btn-danger')
    const signed = screen.getByRole('button', { name: 'Remove for good' })
    expect(signed).toHaveClass('btn-danger', 'btn-danger-solid')
    // Never a filled red plate: no background utility on the signed press.
    expect(signed.className).not.toMatch(/bg-\[/)
  })

  it('sizes by class, not by a utility that would beat the sheet', () => {
    render(<><Button size="sm">Small</Button><Button size="lg">Large</Button></>)
    expect(screen.getByRole('button', { name: 'Small' })).toHaveClass('btn-sm')
    expect(screen.getByRole('button', { name: 'Large' })).toHaveClass('btn-lg')
  })

  it('says what it is doing while busy: three dots, the words, and no second press', () => {
    render(<Button variant="primary" loading busyLabel="Saving…">Save</Button>)
    const busy = screen.getByRole('button', { name: 'Saving…' })
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(busy.querySelectorAll('.busy i')).toHaveLength(3)
    expect(busy.querySelector('.busy')).toHaveAttribute('aria-hidden', 'true')
    expect(busy).toHaveClass('opacity-100')
  })

  it('keeps its own label while busy when no busy words are given', () => {
    render(<Button loading>Send</Button>)
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })

  it('is square when it has an icon and no words: boxed when it stands alone, bare when quiet', () => {
    render(
      <>
        <Button iconOnly icon="copy" aria-label="Copy" />
        <Button iconOnly icon="x" variant="ghost" aria-label="Close" />
        <Button iconOnly icon="plus" variant="primary" aria-label="Add" />
      </>,
    )
    expect(screen.getByRole('button', { name: 'Copy' })).toHaveClass('iconbtn', 'boxed')
    const close = screen.getByRole('button', { name: 'Close' })
    expect(close).toHaveClass('iconbtn')
    expect(close).not.toHaveClass('boxed')
    // The plate stays a plate.
    expect(screen.getByRole('button', { name: 'Add' })).toHaveClass('btn', 'btn-primary')
  })

  it('draws a button glyph at the standard\'s 17 px, a small one at the small step, an icon button\'s at 20', () => {
    render(
      <>
        <Button icon="plus">Add</Button>
        <Button icon="plus" size="sm">Add small</Button>
        <Button iconOnly icon="copy" aria-label="Copy" />
      </>,
    )
    const glyph = (name: string) => screen.getByRole('button', { name }).querySelector('svg') as SVGElement
    expect(glyph('Add').style.width).toBe('17px')
    expect(glyph('Add small').style.width).toBe('')
    expect(glyph('Add small')).toHaveClass('icon--sm')
    expect(glyph('Copy').style.width).toBe('20px')
  })
})
