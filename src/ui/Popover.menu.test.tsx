import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Popover, { MenuItem, MenuRule } from './Popover'

afterEach(cleanup)

function Menu({ menu, heading }: { menu?: boolean; heading?: string }) {
  const [open, setOpen] = useState(true)
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      menu={menu}
      heading={heading}
      ariaLabel={heading ? undefined : 'More actions'}
      trigger={<button type="button">More</button>}
    >
      <MenuItem icon="copy">Copy summary</MenuItem>
      <MenuItem icon="pencil">Suggest a change</MenuItem>
      <MenuItem icon="download" disabled>Export this office</MenuItem>
      <MenuRule />
      <MenuItem icon="flag" destructive>Report it closed</MenuItem>
    </Popover>
  )
}

describe('Popover as a menu', () => {
  it('is role=menu with menuitem entries and a separator when everything in it is an entry', () => {
    render(<Menu />)
    const menu = screen.getByRole('menu', { name: 'More actions' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toEqual([
      'Copy summary', 'Suggest a change', 'Export this office', 'Report it closed',
    ])
    expect(menu.querySelector('[role="separator"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('moves between the entries with Up and Down, wrapping, and skips a disabled one', () => {
    render(<Menu />)
    const menu = screen.getByRole('menu')
    // Opening puts focus on the first entry.
    expect(screen.getByRole('menuitem', { name: 'Copy summary' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Suggest a change' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Report it closed' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Copy summary' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(screen.getByRole('menuitem', { name: 'Report it closed' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Home' })
    expect(screen.getByRole('menuitem', { name: 'Copy summary' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'End' })
    expect(screen.getByRole('menuitem', { name: 'Report it closed' })).toHaveFocus()
  })

  it('shows the small head (.pop-h) and is named by it', () => {
    render(<Menu heading="This office" />)
    const head = screen.getByText('This office')
    expect(head).toHaveClass('pop-h')
    expect(screen.getByRole('menu', { name: 'This office' })).toContainElement(head)
  })

  it('stays a dialog, its entries plain buttons, when it holds something that is not an entry', () => {
    render(
      <Popover open onClose={() => {}} ariaLabel="Account menu" trigger={<button type="button">Me</button>}>
        <input aria-label="Name" />
        <MenuItem>Sign out</MenuItem>
      </Popover>,
    )
    expect(screen.getByRole('dialog', { name: 'Account menu' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('`menu={false}` keeps a list of entries a dialog', () => {
    render(<Menu menu={false} />)
    expect(screen.getByRole('dialog', { name: 'More actions' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem')).toBeNull()
  })

  it('an entry with no pop-over around it is a plain button', () => {
    render(<MenuItem>Custom</MenuItem>)
    expect(screen.getByRole('button', { name: 'Custom' })).toBeInTheDocument()
  })

  it('an entry that is on or off is a menuitemradio, checked rather than pressed', () => {
    render(
      <Popover open onClose={() => {}} ariaLabel="Sort offices" trigger={<button type="button">Sort</button>}>
        <MenuItem aria-pressed>Town</MenuItem>
        <MenuItem aria-pressed={false}>Specialty</MenuItem>
      </Popover>,
    )
    const on = screen.getByRole('menuitemradio', { name: 'Town' })
    expect(on).toHaveAttribute('aria-checked', 'true')
    expect(on).not.toHaveAttribute('aria-pressed')
    expect(screen.getByRole('menuitemradio', { name: 'Specialty' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menu', { name: 'Sort offices' })).toBeInTheDocument()
  })
})
