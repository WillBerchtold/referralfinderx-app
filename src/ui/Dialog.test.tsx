import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Dialog from './Dialog'

afterEach(cleanup)

function open(extra: Partial<React.ComponentProps<typeof Dialog>> = {}) {
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  render(
    <>
      <button type="button">Opener</button>
      <Dialog
        open
        title="Mark this office verified?"
        confirmLabel="Mark verified"
        cancelLabel="Not yet"
        onConfirm={onConfirm}
        onClose={onClose}
        {...extra}
      >
        Your name and today's date go on the record.
      </Dialog>
    </>,
  )
  return { onConfirm, onClose }
}

describe('Dialog, one question', () => {
  it('asks one question and says what happens next, named by its title', () => {
    open()
    const dialog = screen.getByRole('dialog', { name: 'Mark this office verified?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveClass('pop-surface', 'dialog')
    expect(dialog).toHaveAccessibleDescription("Your name and today's date go on the record.")
  })

  it('answers with words, never OK and Cancel, and starts on the answer that does it', () => {
    open()
    expect(within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Not yet', 'Mark verified'])
    expect(screen.getByRole('button', { name: 'Mark verified' })).toHaveFocus()
  })

  it('draws the answer that does not as the quiet button, the one that does as the only plate', () => {
    open()
    expect(screen.getByRole('button', { name: 'Not yet' })).toHaveClass('btn-quiet')
    expect(screen.getByRole('button', { name: 'Not yet' })).not.toHaveClass('btn-secondary')
    expect(screen.getByRole('button', { name: 'Mark verified' })).toHaveClass('btn-primary')
  })

  it('on a danger dialog starts on the safe answer and wears the declined rule', () => {
    open({ danger: true, confirmLabel: 'Close this office' })
    expect(screen.getByRole('dialog')).toHaveClass('danger')
    expect(screen.getByRole('button', { name: 'Not yet' })).toHaveFocus()
  })

  it('confirms from the confirm answer, and closes from the other, Escape and the wash', () => {
    const { onConfirm, onClose } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Mark verified' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(document.querySelector('.scrim') as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('keeps Tab inside: from the last answer to the first, and back', () => {
    open()
    const dialog = screen.getByRole('dialog')
    screen.getByRole('button', { name: 'Mark verified' }).focus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Not yet' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Mark verified' })).toHaveFocus()
  })

  it('says it is working on the confirm answer and cannot be pressed twice', () => {
    const { onConfirm } = open({ busy: true, busyLabel: 'Saving…' })
    const confirm = screen.getByRole('button', { name: 'Saving…' })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('draws nothing while closed', () => {
    render(<Dialog open={false} title="Q?" confirmLabel="Yes" cancelLabel="No" onConfirm={() => {}} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('gives focus back to the opener when it closes', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { rerender } = render(<Dialog open title="Q?" confirmLabel="Yes" cancelLabel="No" onConfirm={() => {}} onClose={() => {}} />)
    expect(opener).not.toHaveFocus()
    rerender(<Dialog open={false} title="Q?" confirmLabel="Yes" cancelLabel="No" onConfirm={() => {}} onClose={() => {}} />)
    expect(opener).toHaveFocus()
    opener.remove()
  })
})
