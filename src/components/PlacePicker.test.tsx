import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import PlacePicker from './PlacePicker'
import type { PlaceOption } from '../lib/types'
import { placeOptions as FIXTURE_PLACES } from '../dev/fixtureData'

const o = (id: string, kind: PlaceOption['kind'], label: string, state: string, count = 3, extra: Partial<PlaceOption> = {}): PlaceOption =>
  ({ id, kind, label, state, count, ...extra })

const OPTIONS: PlaceOption[] = [
  o('town:4103907000', 'town', 'Eugene', 'OR', 5, { county_id: '41039' }),
  o('place:4103907000:whiteaker', 'place', 'Whiteaker (Eugene)', 'OR', 2, { parent: 'town:4103907000' }),
  o('town:5505509280', 'town', 'Jefferson', 'WI', 4, { county_id: '55055' }),
  o('town:4104708490', 'town', 'Jefferson', 'OR', 1, { county_id: '41047' }),
  o('county:41039', 'county', 'Lane County', 'OR', 5),
  o('area:7', 'area', 'Bracklewood Valley', 'WI', 9),
]

function Harness({ initial = [], multiple = true, onPicked, options = OPTIONS }: {
  initial?: string[]; multiple?: boolean; onPicked?: () => void; options?: PlaceOption[]
}) {
  const [value, setValue] = useState<string[]>(initial)
  return (
    <>
      <PlacePicker options={options} value={value} onChange={setValue} multiple={multiple} onPicked={onPicked} />
      <output data-testid="value">{value.join('|')}</output>
    </>
  )
}

const input = () => screen.getByRole('combobox', { name: 'Type a town or county' })
const value = () => screen.getByTestId('value').textContent

describe('PlacePicker', () => {
  afterEach(cleanup)

  it('is a combobox over one listbox, with Areas, Counties and Towns as labelled groups', () => {
    render(<Harness />)
    const box = input()
    const listbox = screen.getByRole('listbox', { name: 'Town or county' })
    expect(box).toHaveAttribute('aria-controls', listbox.id)
    expect(box).toHaveAttribute('aria-expanded', 'true')
    expect(listbox).toHaveAttribute('aria-multiselectable', 'true')
    const groups = within(listbox).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label') ?? g.textContent?.split('\n')[0])).toHaveLength(3)
    expect(within(listbox).getByRole('group', { name: 'Areas' })).toBeInTheDocument()
    expect(within(listbox).getByRole('group', { name: 'Counties' })).toBeInTheDocument()
    const towns = within(listbox).getByRole('group', { name: 'Towns' })
    expect(within(towns).getAllByRole('option').map((el) => el.dataset.label)).toEqual([
      'Eugene', 'Whiteaker (Eugene)', 'Jefferson, OR', 'Jefferson, WI',
    ])
    // The place sits under its town, indented.
    expect(within(towns).getByRole('option', { name: /Whiteaker \(Eugene\)/ }).dataset.depth).toBe('1')
  })

  it('shows each option’s count', () => {
    render(<Harness />)
    expect(screen.getByRole('option', { name: /^Bracklewood Valley/ })).toHaveTextContent('9')
  })

  it('“Whit” finds Whiteaker (Eugene) and Eugene', () => {
    render(<Harness />)
    fireEvent.change(input(), { target: { value: 'Whit' } })
    expect(screen.getAllByRole('option').map((el) => el.dataset.label)).toEqual(['Eugene', 'Whiteaker (Eugene)'])
  })

  it('says plainly when nothing matches', () => {
    render(<Harness />)
    fireEvent.change(input(), { target: { value: 'zzz' } })
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument()
  })

  it('arrows move the active option (aria-activedescendant), Enter picks it, chips show what is picked', () => {
    render(<Harness />)
    const box = input()
    const first = screen.getAllByRole('option')[0]
    expect(box).toHaveAttribute('aria-activedescendant', first.id)
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    const second = screen.getAllByRole('option')[1]
    expect(box).toHaveAttribute('aria-activedescendant', second.id)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(value()).toBe('county:41039')
    expect(screen.getByRole('option', { name: /Lane County/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(screen.getByRole('group', { name: 'Chosen' })).getByText('Lane County')).toBeInTheDocument()
    fireEvent.keyDown(box, { key: 'End' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(value()).toBe('county:41039|town:5505509280')
    fireEvent.keyDown(box, { key: 'Home' })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(box).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option').at(-1)?.id)
  })

  it('Backspace in an empty box removes the last chip; a chip’s × removes it', () => {
    render(<Harness initial={['area:7', 'town:4103907000']} />)
    fireEvent.keyDown(input(), { key: 'Backspace' })
    expect(value()).toBe('area:7')
    fireEvent.change(input(), { target: { value: 'b' } })
    fireEvent.keyDown(input(), { key: 'Backspace' })
    expect(value()).toBe('area:7')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bracklewood Valley' }))
    expect(value()).toBe('')
  })

  it('Escape clears the typed text first, and lets the pop-over close when the box is empty', () => {
    const outer = vi.fn()
    render(<div onKeyDown={(e) => { if (e.key === 'Escape') outer() }}><Harness /></div>)
    fireEvent.change(input(), { target: { value: 'bos' } })
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(input()).toHaveValue('')
    expect(outer).not.toHaveBeenCalled()
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(outer).toHaveBeenCalledTimes(1)
  })

  it('clicking an option toggles it', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('option', { name: /^Eugene/ }))
    expect(value()).toBe('town:4103907000')
    fireEvent.click(screen.getByRole('option', { name: /^Eugene/ }))
    expect(value()).toBe('')
  })

  it('single-select (forms): one value, the pick replaces it and says it is done', () => {
    const picked = vi.fn()
    render(<Harness multiple={false} onPicked={picked} initial={['town:5505509280']} />)
    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-multiselectable', 'true')
    expect(screen.queryByRole('group', { name: 'Chosen' })).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /^Eugene/ }))
    expect(value()).toBe('town:4103907000')
    expect(picked).toHaveBeenCalledTimes(1)
  })

  it('a legacy text value still shows as a chip, by its text', () => {
    render(<Harness initial={['Madras, OR']} />)
    expect(screen.getByRole('button', { name: 'Remove Madras, OR' })).toBeInTheDocument()
  })

  it('the fixture’s worst-case lengths keep the full name for hover and screen readers', () => {
    render(<Harness options={FIXTURE_PLACES} />)
    const long = FIXTURE_PLACES.find((p) => p.kind === 'area' && p.label.length >= 60)
    expect(long).toBeDefined()
    const row = screen.getByRole('option', { name: new RegExp(`^${long!.label}`) })
    expect(row.querySelector('[title]')?.getAttribute('title')).toBe(long!.label)
  })

  it('never says an id on screen', () => {
    const { container } = render(<PlacePicker options={FIXTURE_PLACES} value={['place:4103907000:whiteaker', 'area:999']} onChange={() => {}} hint="Pick one or more" />)
    expect(container.textContent).not.toMatch(/town:|county:|place:|area:|geoid/)
  })
})
