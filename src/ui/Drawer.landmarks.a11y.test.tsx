import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Drawer from './Drawer'

afterEach(cleanup)

/* The drawer is portaled to <body>, so a bare <header>/<footer> in it
   would become a second banner and contentinfo
   landmark beside the shell's own top bar (axe landmark-no-duplicate-banner,
   landmark-unique). The dialog is the landmark; its head and foot are not. */
describe('Drawer, landmarks', () => {
  it('adds no banner or contentinfo landmark to the page', () => {
    render(
      <Drawer open onClose={() => {}} title="Suggest a change" footer={<button type="button">Send</button>}>
        <p>Body</p>
      </Drawer>,
    )
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('contentinfo')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Suggest a change' })).toBeInTheDocument()
  })
})
