import { useState } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react'
import FiltersSection, { ROWS_IN_VIEW } from './FiltersSection'
import type { FilterClause, SentenceField } from './FilterChips'

// The filters are one bar of labeled
// segments, each opening its own picker, over a chip row with Clear all and
// the page's actions at its end.

afterEach(cleanup)

function makeField(overrides: Partial<SentenceField> = {}): SentenceField {
  return {
    key: 'specialty',
    label: 'Specialty',
    operators: [{ value: 'is', label: 'is', multiple: false }],
    options: [{ value: 'Cardiology', count: 12 }, { value: 'Dermatology', count: 3 }],
    placeholder: 'Type a specialty',
    hint: 'Pick one',
    values: [],
    onChange: vi.fn(),
    ...overrides,
  }
}

const MULTI = [{ value: 'any of', label: 'any of', multiple: true }]

/** Keeps a field's values in local state, so a pick really lands. */
function Controlled({ field }: { field: SentenceField }) {
  const [values, setValues] = useState<string[]>(field.values)
  return <FiltersSection fields={[{ ...field, values, onChange: setValues }]} />
}

const segment = (name: RegExp) => screen.getByRole('button', { name })

describe('FiltersSection', () => {
  it('draws each field as a segment named by its label and value, in one Filters group', () => {
    render(
      <FiltersSection
        fields={[
          makeField(),
          makeField({ key: 'location', label: 'Town or county', any: 'Anywhere', hint: undefined, operators: MULTI }),
        ]}
      />,
    )
    const bar = screen.getByRole('group', { name: 'Filters' })
    expect(within(bar).getByRole('button', { name: 'Specialty, Any' })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Town or county, Anywhere' })).toBeInTheDocument()
    // Nothing is open until a segment is pressed.
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a one-value picker: typing narrows, a pick replaces the value and closes', () => {
    const onChange = vi.fn()
    render(<FiltersSection fields={[makeField({ values: ['Dermatology'], onChange })]} />)
    fireEvent.click(segment(/^Specialty, Dermatology$/))
    const dialog = screen.getByRole('dialog', { name: 'Specialty' })
    // The chosen row is marked; counts ride at the row's end.
    expect(within(dialog).getByRole('button', { name: /Dermatology/, pressed: true })).toBeInTheDocument()
    expect(within(dialog).getByText('12')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Type a specialty' }), { target: { value: 'card' } })
    expect(within(dialog).queryByRole('button', { name: /Dermatology/ })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: /Cardiology/ }))
    expect(onChange).toHaveBeenCalledWith(['Cardiology'])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Enter in the picker box takes the first match', () => {
    const onChange = vi.fn()
    render(<FiltersSection fields={[makeField({ onChange })]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    const box = screen.getByRole('textbox', { name: 'Type a specialty' })
    fireEvent.change(box, { target: { value: 'derm' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith(['Dermatology'])
  })

  it('a several-value picker stays open for the next pick, and the segment reads the first value plus a count', () => {
    render(
      <Controlled
        field={makeField({
          key: 'insurance', label: 'Insurance', operators: MULTI, hint: 'Pick one or more',
          options: ['Ashcombe Health', 'Tarnwell Health', 'Medicare'], placeholder: 'Type a plan',
        })}
      />,
    )
    fireEvent.click(segment(/^Insurance, Any$/))
    for (const plan of ['Ashcombe Health', 'Tarnwell Health', 'Medicare']) {
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Insurance' })).getByRole('button', { name: plan }))
    }
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { pressed: true })).toHaveLength(3)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(segment(/^Insurance, Ashcombe Health \+2$/)).toBeInTheDocument()
    // Two values read in full.
    fireEvent.click(segment(/^Insurance, Ashcombe Health \+2$/))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Medicare' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(segment(/^Insurance, Ashcombe Health, Tarnwell Health$/)).toBeInTheDocument()
  })

  it('an "Any" row clears the field; Clear does the same where the field has a hint', () => {
    const onChange = vi.fn()
    render(
      <FiltersSection
        fields={[
          makeField({ key: 'sub', label: 'Subspecialty', any: 'Any', hint: undefined, operators: MULTI, values: ['Echo'], options: ['Echo'], onChange }),
          makeField({ values: ['Cardiology'], onChange }),
        ]}
      />,
    )
    fireEvent.click(segment(/^Subspecialty, Echo$/))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Any' }))
    expect(onChange).toHaveBeenLastCalledWith([])

    fireEvent.click(segment(/^Specialty, Cardiology$/))
    // The picker's own Clear (the segment's round clear button has the same name).
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Specialty' })).getByRole('button', { name: 'Clear Specialty' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('a set segment has a round clear button right after it; an empty one has none', () => {
    render(
      <FiltersSection
        fields={[
          makeField({ values: ['Cardiology'] }),
          makeField({ key: 'insurance', label: 'Insurance', operators: MULTI, options: ['Ashcombe Health'], values: [] }),
          makeField({ key: 'location', label: 'Town or county', any: 'Anywhere', operators: MULTI, options: ['Brookfield'], values: ['Brookfield'] }),
        ]}
      />,
    )
    const bar = screen.getByRole('group', { name: 'Filters' })
    // Document order is Tab order: each clear button straight after its segment.
    expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Specialty, Cardiology', 'Clear Specialty', 'Insurance, Any', 'Town or county, Brookfield', 'Clear Town or county',
    ])
    // A sibling of the segment's button, never inside it.
    const clear = within(bar).getByRole('button', { name: 'Clear Specialty' })
    expect(clear.closest('[data-seg]')).toBeNull()
    expect(clear.closest('[data-filter]')).toBe(segment(/^Specialty, /).closest('[data-filter]'))
  })

  it('one click on the clear button clears that field, opens no picker, and puts focus on the segment', () => {
    render(<Controlled field={makeField({ values: ['Cardiology'] })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear Specialty' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const seg = segment(/^Specialty, /)
    expect(seg).toHaveAccessibleName('Specialty, Any')
    expect(seg).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Clear Specialty' })).toBeNull()
  })

  it('the clear button calls the clause of the same key when the page gives one', () => {
    const onRemove = vi.fn()
    const onChange = vi.fn()
    render(
      <FiltersSection
        fields={[makeField({ values: ['Cardiology'], onChange })]}
        clauses={[{ key: 'specialty', field: 'specialty', onRemove }]}
        onClearAll={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Clear Specialty' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('the clear button is a real button of its own, so Enter and Space work as on any button', () => {
    render(<Controlled field={makeField({ values: ['Cardiology'] })} />)
    const clear = screen.getByRole('button', { name: 'Clear Specialty' })
    expect(clear.tagName).toBe('BUTTON')
    expect(clear).toHaveAttribute('type', 'button')
  })

  it('draws the rows the list shows in the opening frame (eight), then ten a frame up to 50, and says how many more typing reaches', async () => {
    const options = Array.from({ length: 80 }, (_, i) => `Specialty ${String(i).padStart(2, '0')}`)
    render(<FiltersSection fields={[makeField({ options })]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    const dialog = screen.getByRole('dialog')
    const rows = () => within(dialog).getAllByRole('button', { name: /^Specialty \d\d$/ })
    expect(rows()).toHaveLength(ROWS_IN_VIEW)
    expect(ROWS_IN_VIEW).toBe(8)
    await waitFor(() => expect(rows()).toHaveLength(50))
    expect(within(dialog).getByText('30')).toBeInTheDocument()
  })

  /* The opening frame draws what the list
     shows -- its 20rem over 40-tall rows -- with the "Any" row counted, and
     no row under the fold; the rest follow a frame later. */
  it('with an "Any" row, the opening frame draws eight rows in all, Any among them', async () => {
    const options = Array.from({ length: 22 }, (_, i) => ({ value: `Specialty ${String(i).padStart(2, '0')}`, count: i + 1 }))
    render(<FiltersSection fields={[makeField({ options, any: 'Any specialty' })]} />)
    fireEvent.click(segment(/^Specialty, Any specialty$/))
    const list = within(screen.getByRole('dialog')).getByRole('group', { name: 'Specialty' })
    expect(within(list).getAllByRole('button')).toHaveLength(8)
    expect(within(list).getAllByRole('button')[0]).toHaveAccessibleName('Any specialty')
    await waitFor(() => expect(within(list).getAllByRole('button')).toHaveLength(23))
  })

  /* Each later frame draws its own new rows only, never again every row
     above it (which would be 11, then 21, then 23 rows for the 22
     specialties of By group). */
  it('a row already drawn is not drawn again as the next rows arrive', async () => {
    const reads = new Map<string, number>()
    const options = Array.from({ length: 30 }, (_, i) => {
      const value = `Specialty ${String(i).padStart(2, '0')}`
      return {
        value,
        get label() {
          reads.set(value, (reads.get(value) ?? 0) + 1)
          return value
        },
      }
    })
    render(<FiltersSection fields={[makeField({ options })]} />)
    reads.clear()
    fireEvent.click(segment(/^Specialty, Any$/))
    const dialog = screen.getByRole('dialog')
    const first = reads.get('Specialty 00')
    expect(first).toBeGreaterThan(0)
    await waitFor(() => expect(within(dialog).getAllByRole('button', { name: /^Specialty \d\d$/ })).toHaveLength(30))
    expect(reads.get('Specialty 00')).toBe(first)
    expect(reads.get('Specialty 29')).toBe(first)
  })

  it('puts the extra segment after the fields, and the chip row under the bar with Clear all only while something is set', () => {
    const onClearAll = vi.fn()
    const clause: FilterClause = { key: 'specialty', field: 'specialty', onRemove: vi.fn() }
    const { rerender } = render(
      <FiltersSection
        fields={[makeField()]}
        extra={<div><button type="button">Patient&rsquo;s age, Any age</button></div>}
        onClearAll={onClearAll}
        toggles={<button type="button" aria-pressed="true">Taking new patients</button>}
        actions={<button type="button">Save this search</button>}
      />,
    )
    const bar = screen.getByRole('group', { name: 'Filters' })
    const buttons = within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)
    expect(buttons).toEqual(['Specialty, Any', 'Patient’s age, Any age'])
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Taking new patients' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save this search' })).toBeInTheDocument()

    rerender(
      <FiltersSection
        fields={[makeField()]}
        clauses={[clause]}
        onClearAll={onClearAll}
        toggles={<button type="button" aria-pressed="true">Taking new patients</button>}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onClearAll).toHaveBeenCalled()
  })

  it('says its status politely when given one', () => {
    render(<FiltersSection fields={[]} status="2 filters applied." />)
    expect(screen.getByRole('status')).toHaveTextContent('2 filters applied.')
  })

  // A wide panel that would run past the bar's right
  // edge opens to the left, its right edge on the segment's; one that fits
  // opens to the right as before.
  it.each([
    ['runs past the bar: opens to the left', 967, 1100, 'right-0'],
    ['fits: opens to the right', 604, 724, 'left-0'],
  ])('a wide panel that %s', (_label, segLeft, segRight, edge) => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const box = this.classList.contains('ff-cells')
        ? { left: 253, right: 1236 }
        : { left: segLeft, right: segRight }
      return { ...box, top: 197, bottom: 253, width: box.right - box.left, height: 56, x: box.left, y: 197, toJSON: () => ({}) } as DOMRect
    })
    try {
      render(<FiltersSection fields={[makeField({ wide: true })]} extra={<div><button type="button">Patient&rsquo;s age, Any age</button></div>} />)
      fireEvent.click(segment(/^Specialty, Any$/))
      expect(screen.getByRole('dialog', { name: 'Specialty' }).className).toContain(edge)
    } finally {
      rect.mockRestore()
    }
  })

  // A right-column segment's panel keeps the 16 gutter on BOTH sides, on open
  // and on resize. One clamp (Popover's): a negative margin on the segment
  // would add to Popover's shift and throw the Tags and Town or county
  // pickers off the LEFT edge (-156 and -40 px).
  // jsdom measures nothing, so the segment's box, the panel's width and the
  // page width are stubbed: the right-hand segment of a 390 phone's two
  // columns, x 199 to 374.
  it.each([
    ['a non-wide panel (300 wide)', 300, false],
    ['the wide Tags panel (358 wide, the screen less the gutters)', 358, true],
  ])('%s from a right-column segment stays 16 in from both edges at 360, 375 and 390', (_label, panelW, wide) => {
    let vw = 390
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => vw)
    const offset = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => Math.min(panelW, vw - 32))
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ left: 199, right: vw - 16, top: 100, bottom: 160, width: vw - 215, height: 60, x: 199, y: 100, toJSON: () => ({}) }) as DOMRect,
    )
    try {
      render(<FiltersSection fields={[makeField({ wide })]} extra={<div><button type="button">Patient&rsquo;s age, Any age</button></div>} />)
      fireEvent.click(segment(/^Specialty, Any$/))
      const dialog = screen.getByRole('dialog', { name: 'Specialty' })
      const edges = () => {
        const shift = Number.parseFloat(dialog.style.left || '0')
        const w = Math.min(panelW, vw - 32)
        return { left: 199 + shift, right: 199 + shift + w }
      }
      for (const next of [390, 375, 360]) {
        vw = next
        fireEvent(window, new Event('resize'))
        const { left, right } = edges()
        expect(left, `left edge at ${next}`).toBeGreaterThanOrEqual(16)
        expect(right, `right edge at ${next}`).toBeLessThanOrEqual(next - 16)
        // One clamp only: nothing else moves the panel.
        expect(dialog.style.marginLeft).toBe('')
      }
      // The panel at 390 sits flush with the right gutter.
      vw = 390
      fireEvent(window, new Event('resize'))
      expect(edges().right).toBe(374)
    } finally {
      width.mockRestore()
      offset.mockRestore()
      rect.mockRestore()
    }
  })

  it('a panel that fits on a wide screen is left where it opened (1024)', () => {
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1024)
    const offset = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 292, right: 500, top: 100, bottom: 160, width: 208, height: 60, x: 292, y: 100, toJSON: () => ({}) } as DOMRect,
    )
    try {
      render(<FiltersSection fields={[makeField()]} extra={<div><button type="button">Patient&rsquo;s age, Any age</button></div>} />)
      fireEvent.click(segment(/^Specialty, Any$/))
      const dialog = screen.getByRole('dialog', { name: 'Specialty' })
      expect(dialog.style.left).toBe('')
      expect(dialog.style.marginLeft).toBe('')
    } finally {
      width.mockRestore()
      offset.mockRestore()
      rect.mockRestore()
    }
  })

  it('wholeWord: a long value is drawn word by word, with the full name in the title and the accessible name', () => {
    const full = 'Physical Medicine and Rehabilitation'
    render(<FiltersSection fields={[makeField({ values: [full], wholeWord: true })]} />)
    const seg = screen.getByRole('button', { name: `Specialty, ${full}` })
    // the label carries its own title too; the value's
    // title comes after it
    const titles = [...seg.querySelectorAll('[title]')].map((n) => n.getAttribute('title'))
    expect(titles[0]).toBe('Specialty')
    expect(titles[1]).toBe(full)
    expect([...seg.querySelectorAll('[data-w]')].map((w) => w.textContent)).toEqual(['Physical', 'Medicine', 'and', 'Rehabilitation'])
  })

  it('finds a choice by another name for it, after the names that match, with the reason where there is one', () => {
    const onChange = vi.fn()
    const meant = (typed: string) => typed === 'diab' ? [{ value: 'Dermatology', why: 'Treats diabetes' }, { value: 'Not on this list' }] : []
    render(<FiltersSection fields={[makeField({ meant, onChange })]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'diab' } })
    const rows = within(screen.getByRole('group', { name: 'Specialty' })).getAllByRole('button')
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Dermatology')])
    expect(rows[0]).toHaveTextContent('Treats diabetes')
    fireEvent.click(rows[0])
    expect(onChange).toHaveBeenCalledWith(['Dermatology'])
  })

  it('without wholeWord a value stays one plain text node', () => {
    render(<FiltersSection fields={[makeField({ values: ['Cardiology'] })]} />)
    expect(segment(/^Specialty, Cardiology$/).querySelector('[data-w]')).toBeNull()
  })

  // A label cut with "..." says itself on hover, and on a
  // phone (no hover) it wraps to a second line instead ("Town or county" at
  // 125 % text).
  it('gives each segment label its whole text on hover, and lets it wrap on a phone', () => {
    render(<FiltersSection fields={[makeField({ values: ['Cardiology'] })]} />)
    const label = segment(/^Specialty, Cardiology$/).querySelector('[title="Specialty"]') as HTMLElement
    expect(label).toHaveTextContent('Specialty')
    // The intake form's label (compact.css
    // `.ff-l`): one line with "…" at a desk, wrapping under 520 (a phone),
    // where there is no hover to read the rest.
    expect(label.className.split(/\s+/)).toContain('ff-l')
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8').replace(/\s+/g, ' ')
    expect(css).toMatch(/\.ff-l \{ display: block; min-width: 0;[^}]*white-space: nowrap;/)
    expect(css).toMatch(/@container ff \(max-width: 32\.4375rem\) \{[^@]*\.ff-l \{ white-space: normal; overflow: visible;/)
  })

  it('is the intake form: one box, the chosen value bold after a green tick, a clear in the chevron\'s place', () => {
    render(
      <FiltersSection
        lead={<div className="ff-cell ff-name">name</div>}
        fields={[makeField({ values: ['Cardiology'] }), makeField({ key: 'insurance', label: 'Insurance', values: [] })]}
        trailing={[makeField({ key: 'subspecialty', label: 'Tags', any: 'Any tag', values: [] })]}
        extra={<div data-filter="age"><button type="button">Patient&rsquo;s age, Any age</button></div>}
        clauses={[{ key: 'specialty', field: 'specialty', onRemove: vi.fn() }]}
        onClearAll={vi.fn()}
        toggles={<button type="button" aria-pressed="true">Taking new patients</button>}
      />,
    )
    const bar = screen.getByRole('group', { name: 'Filters' })
    // The name first, then the fields, the age, and Tags last.
    const order = [...bar.children].map((c) => c.getAttribute('data-filter') ?? (c.classList.contains('ff-name') ? 'name' : '?'))
    expect(order).toEqual(['name', 'specialty', 'insurance', 'age', 'subspecialty'])
    const chosen = segment(/^Specialty, Cardiology$/)
    expect(chosen.querySelector('.ff-tick')).not.toBeNull()
    expect(chosen.querySelector('.ff-dd')).toBeNull()
    expect(screen.getByRole('button', { name: 'Clear Specialty' })).toBeInTheDocument()
    const open = segment(/^Insurance, Any$/)
    expect(open.querySelector('.ff-tick')).toBeNull()
    expect(open.querySelector('.ff-dd')).not.toBeNull()
    // Clear all is the text button, at the end of the checkbox row.
    const clear = screen.getByRole('button', { name: 'Clear all' })
    expect(clear.className).toContain('btn-text')
    expect(clear.closest('.ff-checks')).not.toBeNull()
  })
})

// On a phone every cell opens its picker as
// the bottom sheet, and the folded form keeps the name box only while it
// holds a name.
describe('FiltersSection on a phone', () => {
  it('sheet: a cell opens its picker as the bottom sheet on <body>, the list filling it', () => {
    const onChange = vi.fn()
    render(<FiltersSection sheet fields={[makeField({ onChange })]} />)
    const seg = segment(/^Specialty, Any$/)
    fireEvent.click(seg)
    const sheet = screen.getByRole('dialog', { name: 'Specialty' })
    expect(sheet).toHaveClass('psheet')
    expect(screen.getByRole('group', { name: 'Filters' })).not.toContainElement(sheet)
    expect(sheet.closest('[data-picker-sheet]')).toHaveAttribute('data-tour', 'filter-specialty')
    // The list fills the sheet (no pop-over cap), under the usual search box.
    const list = within(sheet).getByRole('group', { name: 'Specialty' })
    expect(list.className).toContain('flex-1')
    expect(list.className).not.toContain('max-h-')
    expect(within(sheet).getByRole('textbox', { name: 'Type a specialty' }).parentElement).toHaveClass('ff-psearch')
    fireEvent.click(within(sheet).getByRole('button', { name: /^Cardiology/ }))
    expect(onChange).toHaveBeenCalledWith(['Cardiology'])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the wash closes the sheet', () => {
    render(<FiltersSection sheet fields={[makeField()]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    fireEvent.click(document.querySelector('.psheet-wash')!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('without sheet, the pop-over drops below the cell as before', () => {
    render(<FiltersSection fields={[makeField()]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    const pop = screen.getByRole('dialog', { name: 'Specialty' })
    expect(pop).not.toHaveClass('psheet')
    expect(pop.closest('[data-filter="specialty"]')).not.toBeNull()
    expect(within(pop).getByRole('group', { name: 'Specialty' }).className).toContain('max-h-')
  })

  it('the folded form keeps its name box only while it holds a name (foldKeepsLead)', () => {
    const lead = <div className="ff-name">name box</div>
    const { rerender } = render(<FiltersSection lead={lead} fields={[makeField()]} fold foldSummary={['Cardiology']} />)
    const form = document.querySelector('.ff-form')!
    expect(form).toHaveAttribute('data-folded')
    expect(form).not.toHaveAttribute('data-keep-lead')
    rerender(<FiltersSection lead={lead} fields={[makeField()]} fold foldKeepsLead foldSummary={['“Sample”', 'Cardiology']} />)
    expect(form).toHaveAttribute('data-keep-lead')
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toMatch(/\.ff-form\[data-folded\]:not\(\[data-keep-lead\]\) \.ff-cells \{\s*display: none;/)
  })
})

// The phone sheet's rows, its start screen and its folded line of removable
// chips.
describe('FiltersSection on a phone', () => {
  it('a one-pick sheet: rows from the sheet\'s inset with no empty check slot, "N offices" at the end, no foot', () => {
    render(<FiltersSection sheet fields={[makeField({ values: ['Dermatology'] })]} />)
    fireEvent.click(segment(/^Specialty, Dermatology$/))
    const sheet = screen.getByRole('dialog', { name: 'Specialty' })
    const cardiology = within(sheet).getByRole('button', { name: /^Cardiology/ })
    // No check column before the words: the only tick is the chosen row's, at its end.
    expect(cardiology.querySelector('svg')).toBeNull()
    expect(cardiology).toHaveTextContent('Cardiology12 offices')
    expect(cardiology.querySelector('.ff-pcount')).toHaveTextContent('12 offices')
    const chosen = within(sheet).getByRole('button', { name: /^Dermatology/ })
    expect(chosen).toHaveAttribute('aria-pressed', 'true')
    expect(chosen.lastElementChild?.tagName.toLowerCase()).toBe('svg')
    // No "Pick one" foot and no Clear in a one-pick sheet (Close and the rows say it all).
    expect(within(sheet).queryByText('Pick one')).toBeNull()
    expect(within(sheet).queryByRole('button', { name: 'Clear Specialty' })).toBeNull()
  })

  it('a several-pick sheet keeps its checks and its hint, and shows Clear only once something is picked', () => {
    const field = makeField({ key: 'insurance', label: 'Insurance', operators: MULTI, hint: 'Pick one or more' })
    const { rerender } = render(<FiltersSection sheet fields={[field]} />)
    fireEvent.click(segment(/^Insurance, Any$/))
    let sheet = screen.getByRole('dialog', { name: 'Insurance' })
    expect(within(sheet).getByText('Pick one or more')).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: 'Clear Insurance' })).toBeNull()
    expect(within(sheet).getByRole('button', { name: /^Cardiology/ }).querySelector('svg')).not.toBeNull()
    rerender(<FiltersSection sheet fields={[{ ...field, values: ['Cardiology'] }]} />)
    sheet = screen.getByRole('dialog', { name: 'Insurance' })
    expect(within(sheet).getByRole('button', { name: 'Clear Insurance' })).toBeEnabled()
  })

  it('the desk pop-over keeps its check slot, its bare count and its foot', () => {
    render(<FiltersSection fields={[makeField()]} />)
    fireEvent.click(segment(/^Specialty, Any$/))
    const pop = screen.getByRole('dialog', { name: 'Specialty' })
    const row = within(pop).getByRole('button', { name: /^Cardiology/ })
    expect(row.querySelector('svg')).not.toBeNull()
    expect(row).toHaveTextContent(/^Cardiology12$/)
    expect(within(pop).getByText('Pick one')).toBeInTheDocument()
  })

  it('before a search: More filters (with the page\'s tools beside it) opens the other cells', () => {
    render(<FiltersSection sheet fields={[makeField()]} tools={<button type="button">Recent</button>} />)
    const form = document.querySelector('.ff-form')!
    expect(form).toHaveAttribute('data-phone')
    expect(form).toHaveAttribute('data-start')
    const row = document.querySelector<HTMLElement>('.ff-more')!
    const more = within(row).getByRole('button', { name: 'More filters' })
    expect(within(row).getByRole('button', { name: 'Recent' })).toBeInTheDocument()
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more).toHaveAttribute('aria-controls', screen.getByRole('group', { name: 'Filters' }).id)
    fireEvent.click(more)
    expect(form).toHaveAttribute('data-more')
    expect(within(row).getByRole('button', { name: 'Fewer filters' })).toHaveAttribute('aria-expanded', 'true')
    // compact.css holds the rest back until then, except while the tour runs.
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toContain(':root:not([data-touring]) .ff-form[data-start]:not([data-more]) .ff-cells > .ff-cell:nth-child(n + 3)')
  })

  it('folded: each set value is a chip with its own remove, then "Filters N" last', () => {
    const removeSpec = vi.fn()
    const removeTaking = vi.fn()
    render(
      <FiltersSection
        sheet
        fold
        fields={[makeField({ values: ['Cardiology'] })]}
        foldChips={[
          { key: 'specialty', label: 'Cardiology', onRemove: removeSpec },
          { key: 'taking', label: 'Taking new patients', onRemove: removeTaking },
        ]}
        tools={<button type="button">Save this search</button>}
      />,
    )
    const fold = document.querySelector<HTMLElement>('.ff-fold')!
    const filters = within(fold).getByRole('button', { name: /^Filters/ })
    expect(filters).toHaveTextContent('Filters 2')
    expect(fold.lastElementChild).toBe(filters)
    expect(fold.firstElementChild).toHaveTextContent('Cardiology')
    fireEvent.click(within(fold).getByRole('button', { name: 'Remove Taking new patients' }))
    expect(removeTaking).toHaveBeenCalledTimes(1)
    expect(removeSpec).not.toHaveBeenCalled()
    // Focus waits on Filters, which stays while anything is set.
    expect(document.activeElement).toBe(filters)
    // No More filters once a search is on; the tools wait in the form.
    expect(screen.queryByRole('button', { name: 'More filters' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save this search' }).closest('.ff-more')).not.toBeNull()
  })

  it('removing the last chip ends the search: focus goes to the Specialty cell, not the page root', async () => {
    const field = makeField({ values: ['Cardiology'] })
    const chips = [{ key: 'specialty', label: 'Cardiology', onRemove: vi.fn() }]
    const { rerender } = render(<FiltersSection sheet fold fields={[field]} foldChips={chips} />)
    const fold = document.querySelector<HTMLElement>('.ff-fold')!
    fireEvent.click(within(fold).getByRole('button', { name: 'Remove Cardiology' }))
    // Parked on Filters while the remove is on its way.
    expect(document.activeElement).toBe(within(fold).getByRole('button', { name: /^Filters/ }))
    // The remove lands: no criterion, so the fold goes and "Filters" with it.
    rerender(<FiltersSection sheet fields={[makeField({ values: [] })]} foldChips={[]} />)
    expect(screen.queryByRole('button', { name: /^Filters/ })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Specialty, Any$/ })))
  })

  it('removing one of several chips leaves focus on Filters, which stays', () => {
    const chips = [
      { key: 'specialty', label: 'Cardiology', onRemove: vi.fn() },
      { key: 'taking', label: 'Taking new patients', onRemove: vi.fn() },
    ]
    const { rerender } = render(<FiltersSection sheet fold fields={[makeField({ values: ['Cardiology'] })]} foldChips={chips} />)
    fireEvent.click(within(document.querySelector<HTMLElement>('.ff-fold')!).getByRole('button', { name: 'Remove Taking new patients' }))
    rerender(<FiltersSection sheet fold fields={[makeField({ values: ['Cardiology'] })]} foldChips={chips.slice(0, 1)} />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Filters/ }))
  })

  it('compact.css: the start row shares its lines evenly, the Search by control stays inside its cell, the start line avoids an orphan', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toMatch(/\.ff-form\[data-start\] \.ff-more > \.ff-more-b \{\s*flex: 1 1 auto;/)
    expect(css).toMatch(/\.ff-form\[data-start\] \.ff-more \.cr-tools-rs > \* \{\s*flex: 1 1 0;/)
    expect(css).toMatch(/\.ff-name-l \{[^}]*margin-right: 0;/)
    expect(css).toMatch(/\.es-title \{[^}]*text-wrap: pretty;/)
  })

  it('without foldChips the folded line keeps its plain badges (no remove buttons)', () => {
    render(<FiltersSection fold fields={[makeField({ values: ['Cardiology'] })]} foldSummary={['Cardiology']} />)
    const fold = document.querySelector<HTMLElement>('.ff-fold')!
    expect(within(fold).queryByRole('button', { name: /^Remove/ })).toBeNull()
    expect(fold).toHaveTextContent('Cardiology')
    expect(document.querySelector('.ff-more')).toBeNull()
  })
})
