import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { readDay } from '../lib/dates'
import DayFields from './DayFields'

afterEach(cleanup)
// jsdom draws no layout, so it has no scrollIntoView; an open list asks for it.
Element.prototype.scrollIntoView = vi.fn()

const MAX = '2026-10-14'

describe('readDay: the three day-first lists, read as one day', () => {
  it('gives no day and no problem when nothing is chosen', () => {
    expect(readDay('', '', '', MAX)).toEqual({ value: '', problem: null })
  })

  it('asks for the rest while the day is half chosen', () => {
    expect(readDay('16', '', '', MAX).problem).toMatch(/Choose the day, the month and the year/)
    expect(readDay('16', '9', '', MAX).value).toBe('')
  })

  it('reads a whole real day as YYYY-MM-DD', () => {
    expect(readDay('16', '9', '2026', MAX)).toEqual({ value: '2026-09-16', problem: null })
    expect(readDay('1', '1', '2025', MAX).value).toBe('2025-01-01')
  })

  it('refuses a day that is not on the calendar, leap years included', () => {
    expect(readDay('31', '2', '2025', MAX).problem).toBe('There is no 31 Feb 2025. Choose another day.')
    expect(readDay('29', '2', '2025', MAX).problem).toBe('There is no 29 Feb 2025. Choose another day.')
    expect(readDay('29', '2', '2024', MAX)).toEqual({ value: '2024-02-29', problem: null })
    expect(readDay('31', '4', '2026', MAX).problem).toBe('There is no 31 Apr 2026. Choose another day.')
  })

  it('keeps the old max rule: today is allowed, tomorrow is not', () => {
    expect(readDay('14', '10', '2026', MAX).value).toBe('2026-10-14')
    expect(readDay('15', '10', '2026', MAX)).toEqual({ value: '', problem: 'That day has not come yet. Choose today or earlier.' })
  })
})

async function choose(list: string, row: string) {
  fireEvent.click(await screen.findByRole('combobox', { name: list }))
  fireEvent.click(await screen.findByRole('option', { name: row }))
}

function mount(reveal = false) {
  const onChange = vi.fn()
  const out = render(
    <div>
      <span id="lbl">Date</span>
      <DayFields value="" max={MAX} labelledBy="lbl" onChange={onChange} reveal={reveal} />
      <button type="button">elsewhere</button>
    </div>,
  )
  return { onChange, ...out }
}

describe('DayFields: the group', () => {
  it('is three columns at every width, no wider than 360 from 1024, at the standard field height', () => {
    mount()
    const group = screen.getByRole('group', { name: 'Date' })
    // The 360 cap is on the three lists only; the words under them take the form's width.
    expect(group.className).not.toContain('max-w')
    // One box (`.dmy`) holds the three lists: the 360 cap and the three columns are its CSS,
    // and the group's own box takes the form's width for the words under it.
    const lists = group.firstElementChild as HTMLElement
    expect(lists.className).toContain('dmy')
    expect(lists.className).not.toMatch(/auto-fit|auto-fill|sm:|md:|lg:/)
    expect(lists.children).toHaveLength(3)
    for (const box of screen.getAllByRole('combobox')) {
      // No size="sm" (40): the default is the app's field, `.input` at 48.
      expect(box.className).toContain('input')
      expect(box.className).not.toContain('min-h-10')
    }
  })

  it('keeps a visible label in every cell, before and after a day is chosen', async () => {
    mount()
    const group = screen.getByRole('group', { name: 'Date' })
    const labels = () => Array.from(group.querySelectorAll('.dmy-cell > .fl')).map((n) => n.textContent)
    expect(labels()).toEqual(['Day', 'Month', 'Year'])
    await choose('Day', '14')
    await choose('Month', 'October')
    await choose('Year', '2026')
    // The label is not the placeholder: it is still there with the value under it.
    expect(labels()).toEqual(['Day', 'Month', 'Year'])
    expect(screen.getByRole('combobox', { name: 'Month' })).toHaveTextContent('October')
    expect(screen.getByRole('combobox', { name: 'Day' })).toHaveTextContent('14')
  })

  it('spells the month out and draws a chevron on Month only', () => {
    mount()
    const group = screen.getByRole('group', { name: 'Date' })
    expect(group.querySelectorAll('.sel-chev')).toHaveLength(1)
    expect(group.querySelector('.dmy-cell.sel .sel-chev')).not.toBeNull()
    fireEvent.click(screen.getByRole('combobox', { name: 'Month' }))
    const months = screen.getAllByRole('option').map((o) => o.textContent)
    expect(months).toContain('October')
    expect(months).not.toContain('Oct')
  })

  it('says nothing about a half-chosen day while the person is mid-pick', async () => {
    const { onChange } = mount()
    await choose('Day', '16')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    // The caller still hears it, to hold a submit.
    expect(onChange).toHaveBeenLastCalledWith('', 'Choose the day, the month and the year, or clear them.')
    // Focus moving between the lists is still inside the group.
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Day' }), { relatedTarget: screen.getByRole('combobox', { name: 'Month' }) })
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
  })

  it('says it once focus leaves the group', async () => {
    mount()
    await choose('Day', '16')
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Day' }), { relatedTarget: screen.getByText('elsewhere') })
    expect(screen.getByTestId('close-date-problem').textContent).toMatch(/Choose the day, the month and the year/)
  })

  it('does not arm the message by leaving the group with nothing chosen', async () => {
    mount()
    const day = screen.getByRole('combobox', { name: 'Day' })
    // Tab through the three empty lists and out to elsewhere, then back in.
    fireEvent.focusOut(day, { relatedTarget: screen.getByRole('combobox', { name: 'Month' }) })
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Year' }), { relatedTarget: screen.getByText('elsewhere') })
    // Back in the group, one list picked while focus is still inside: no message.
    await choose('Day', '16')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
  })

  it('does not arm the message after Clear and a trip out of the group', async () => {
    mount()
    await choose('Day', '16')
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Day' }), { relatedTarget: screen.getByText('elsewhere') })
    await choose('Month', 'September')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
  })

  it('ties the message to every list: described by it, and marked invalid', async () => {
    mount()
    await choose('Day', '16')
    for (const name of ['Day', 'Month', 'Year']) {
      const box = screen.getByRole('combobox', { name })
      expect(box).not.toHaveAttribute('aria-invalid')
    }
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Day' }), { relatedTarget: screen.getByText('elsewhere') })
    const message = screen.getByTestId('close-date-problem')
    expect(message.id).not.toBe('')
    for (const name of ['Day', 'Month', 'Year']) {
      const box = screen.getByRole('combobox', { name })
      expect(box.getAttribute('aria-describedby')).toContain(message.id)
      expect(box).toHaveAttribute('aria-invalid', 'true')
    }
  })

  it('keeps Clear on the same line as the echo or the message', async () => {
    const out = render(
      <div>
        <span id="lbl">Date</span>
        <DayFields value="" max={MAX} labelledBy="lbl" onChange={() => {}} echo={<span data-testid="echo">Day chosen</span>} />
      </div>,
    )
    await choose('Day', '16')
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Day' }), { relatedTarget: document.body })
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear.parentElement).toBe(screen.getByTestId('close-date-problem').parentElement?.parentElement)
    out.unmount()
  })

  it('sizes the read row to the box and fits Clear to its 18 px line, with no negative margins', async () => {
    const out = render(
      <div>
        <span id="lbl">Date</span>
        <DayFields value="" max={MAX} labelledBy="lbl" onChange={() => {}} echo={<span>Day chosen</span>} />
      </div>,
    )
    await choose('Day', '16')
    const row = screen.getByTestId('day-fields-read')
    expect(row.className).toMatch(/\bw-full\b/)
    expect(row.className).toMatch(/max-w-\[360px\]/)
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear.className).toMatch(/!h-\[18px\]/)
    expect(clear.className).toMatch(/!min-h-0/)
    expect(clear.className).not.toMatch(/-my-/)
    out.unmount()
  })

  it('says it when the caller reveals it (submit pressed)', async () => {
    const { rerender, onChange } = mount()
    await choose('Month', 'September')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    rerender(
      <div>
        <span id="lbl">Date</span>
        <DayFields value="" max={MAX} labelledBy="lbl" onChange={onChange} reveal />
      </div>,
    )
    expect(screen.getByTestId('close-date-problem')).toBeInTheDocument()
  })

  it('offers Clear only while a list is set, and Clear empties all three and the message', async () => {
    const { onChange } = mount()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
    await choose('Year', '2025')
    fireEvent.focusOut(screen.getByRole('combobox', { name: 'Year' }), { relatedTarget: screen.getByText('elsewhere') })
    expect(screen.getByTestId('close-date-problem')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onChange).toHaveBeenLastCalledWith('', null)
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
    // Back to mid-pick: choosing again does not shout straight away.
    await choose('Day', '3')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
  })
  it('says the echo under the group in the standard\'s read line, 6 px under the box, with Clear beside it', async () => {
    const onChange = vi.fn()
    render(
      <div>
        <span id="lbl">Date</span>
        <DayFields value="" max={MAX} labelledBy="lbl" onChange={onChange} echo={<span data-testid="echo">Day chosen: 14 Oct 2026</span>} />
      </div>,
    )
    await choose('Year', '2026')
    const group = screen.getByRole('group', { name: 'Date' })
    // The group is the grid whose gap is the 6 px; the read line is its second row.
    expect(group.className).toContain('gap-1.5')
    const read = screen.getByTestId('day-fields-read')
    expect(group.children[1]).toBe(read)
    expect(read.className).toContain('dmy-read')
    expect(read).toContainElement(screen.getByTestId('echo'))
    expect(read).toContainElement(screen.getByRole('button', { name: 'Clear' }))
  })
})
