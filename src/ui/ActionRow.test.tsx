import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ActionRow from './ActionRow'

afterEach(() => cleanup())

describe('ActionRow', () => {
  it('is a wrapping row: text that may shrink and break, then the actions, in DOM order', () => {
    render(
      <ActionRow data-testid="row" actions={<><button type="button">View only</button><button type="button">Maintenance</button></>}>
        <p>Combermere Community Health Partnership of Northern Wisconsin</p>
      </ActionRow>,
    )
    const row = screen.getByTestId('row')
    expect(row.tagName).toBe('DIV')
    expect(row.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'items-center', 'gap-x-3', 'gap-y-2']))

    const [text, actions] = Array.from(row.children) as HTMLElement[]
    expect(row.children).toHaveLength(2)
    expect(text.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_12rem]', '[overflow-wrap:anywhere]']))
    expect(text).toHaveTextContent('Combermere Community Health Partnership')
    expect(actions.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'gap-2', 'ml-auto']))

    // the buttons come after the text and keep their order, so when they drop
    // under it they read in the same order
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['View only', 'Maintenance'])
    expect(buttons.every((b) => actions.contains(b))).toBe(true)
    expect(text.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders as an li so a list row stays a list item', () => {
    render(
      <ul>
        <ActionRow as="li" actions={<button type="button">Remove</button>}>Visit type</ActionRow>
      </ul>,
    )
    const item = screen.getByRole('listitem')
    expect(item).toHaveTextContent('Visit type')
    expect(item).toContainElement(screen.getByRole('button', { name: 'Remove' }))
  })

  it('adds the caller\'s classes without dropping its own, and passes attributes through', () => {
    render(
      <ActionRow
        data-testid="row"
        aria-label="Clinic row"
        className="rounded-[var(--r-xs)] px-3 py-2"
        textClassName="text-[var(--ink)]"
        actionsClassName="pt-0.5"
        actions={<button type="button">Open</button>}
      >
        Name
      </ActionRow>,
    )
    const row = screen.getByTestId('row')
    expect(row).toHaveAttribute('aria-label', 'Clinic row')
    expect(row.className).toContain('flex-wrap')
    expect(row.className).toContain('px-3')
    const [text, actions] = Array.from(row.children) as HTMLElement[]
    expect(text.className).toContain('min-w-0')
    expect(text.className).toContain('text-[var(--ink)]')
    expect(actions.className).toContain('ml-auto')
    expect(actions.className).toContain('pt-0.5')
  })

  it('renders no empty actions box when there are no actions', () => {
    render(<ActionRow data-testid="row">Only text</ActionRow>)
    expect(screen.getByTestId('row').children).toHaveLength(1)
    render(<ActionRow data-testid="row2" actions={false}>Only text</ActionRow>)
    expect(screen.getByTestId('row2').children).toHaveLength(1)
  })

  it('asks for less room for a short text with one small action, and can line the actions up at the top', () => {
    render(
      <ActionRow data-testid="row" textBasis="6rem" align="start" actions={<span>Confirmed</span>}>
        iPhone
      </ActionRow>,
    )
    const row = screen.getByTestId('row')
    expect(row.className.split(/\s+/)).toContain('items-start')
    expect(row.className.split(/\s+/)).not.toContain('items-center')
    const [text, actions] = Array.from(row.children) as HTMLElement[]
    expect(text.className.split(/\s+/)).toContain('flex-[1_1_6rem]')
    expect(text.className).not.toContain('12rem')
    // the actions box never runs past the row: it may shrink and its own items wrap
    expect(actions.className.split(/\s+/)).toEqual(expect.arrayContaining(['max-w-full', 'min-w-0', 'flex-wrap', 'items-center']))
  })

  it('can ask only for the text\'s own width and take the panel head\'s gaps', () => {
    render(
      <ActionRow data-testid="row" textBasis="auto" gap="panel" actions={<button type="button">Add a device</button>}>
        Devices
      </ActionRow>,
    )
    const row = screen.getByTestId('row')
    const classes = row.className.split(/\s+/)
    // the panel head's own 14 across and 6 between lines, not the default 12 and 8
    expect(classes).toEqual(expect.arrayContaining(['gap-x-3.5', 'gap-y-1.5']))
    expect(classes).not.toContain('gap-x-3')
    expect(classes).not.toContain('gap-y-2')
    const [text] = Array.from(row.children) as HTMLElement[]
    expect(text.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_auto]', '[overflow-wrap:anywhere]']))
    expect(text.className).not.toContain('12rem')
  })
})
