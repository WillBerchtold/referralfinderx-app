import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Drawer from './Drawer'

afterEach(cleanup)

function renderDrawer(modal = true) {
  render(
    <>
      <button type="button">Opener</button>
      <Drawer open onClose={() => {}} title="Ask or report" modal={modal} footer={<button type="button">Send</button>}>
        <input aria-label="Details" />
      </Drawer>
    </>,
  )
}

describe('Drawer, where focus starts', () => {
  it('starts on the heading, so no ring sits on Close as it opens', () => {
    renderDrawer()
    const heading = screen.getByRole('heading', { name: 'Ask or report' })
    expect(heading).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Close' })).not.toHaveFocus()
    // Focusable by script only, and drawn without an outline.
    expect(heading).toHaveAttribute('tabindex', '-1')
    expect(heading).toHaveClass('!outline-none')
  })

  it('keeps keyboard users inside: Shift+Tab from the heading wraps to the last control', () => {
    renderDrawer()
    fireEvent.keyDown(screen.getByRole('heading', { name: 'Ask or report' }), { key: 'Tab', shiftKey: true })
    expect(screen.getByRole('button', { name: 'Send' })).toHaveFocus()
  })
})
