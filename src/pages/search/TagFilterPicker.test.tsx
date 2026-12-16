import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import TagFilterPicker from './TagFilterPicker'
import type { SearchTagOption, TagPick } from '../../lib/directory'
import type { VocabularyMatch } from '../../lib/types'

// jsdom has no Element.scrollIntoView: the list's keep-the-cursor-visible
// scroll is a noop here, as in SearchSelect.test.tsx.
window.HTMLElement.prototype.scrollIntoView ??= vi.fn()

const { suggestVocabulary } = vi.hoisted(() => ({
  suggestVocabulary: vi.fn((_kind: string, _q: string): Promise<VocabularyMatch[]> => Promise.resolve([])),
}))

vi.mock('../../lib/api', () => ({ api: { suggestVocabulary } }))

const OPTIONS: SearchTagOption[] = [
  { value: 'Allergy Immunotherapy', count: 7, type: 'procedure' },
  { value: 'Allergy Skin Testing', count: 9, type: 'test' },
  { value: 'Echocardiography', count: 5, type: 'test' },
  { value: 'Seasonal Allergies', count: 11, type: 'condition' },
  { value: 'Heart Failure', count: 3 },
]

function renderPicker(over: { options?: SearchTagOption[]; picks?: TagPick[]; showCounts?: boolean } = {}) {
  const onChange = vi.fn()
  const picks = over.picks ?? [{ type: 'test', name: 'Allergy Skin Testing' }]
  render(
    <TagFilterPicker options={over.options ?? OPTIONS} picks={picks} onChange={onChange} showCounts={over.showCounts} />,
  )
  return { onChange }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const optionRows = () =>
  within(screen.getByRole('group', { name: 'Tags' })).getAllByRole('option')
const optionNames = () => optionRows().map((b) => b.textContent)
const searchBox = () => screen.getByRole('combobox', { name: 'Type a tag' })

describe('TagFilterPicker', () => {
  it('searches "Type a tag", All pressed by default showing every option', () => {
    renderPicker({ picks: [] })
    expect(searchBox()).toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'Tag type' })
    const types = within(group).getAllByRole('button')
    expect(types.map((b) => b.textContent)).toEqual([
      'All', 'Subspecialty', 'Procedure', 'Condition', 'Test', 'Service',
    ])
    expect(types[0]).toHaveAttribute('aria-pressed', 'true')
    for (const o of OPTIONS) expect(screen.getByRole('option', { name: new RegExp(o.value) })).toBeInTheDocument()
  })

  it('only the active type reads pressed (the outline follows it)', () => {
    renderPicker({ picks: [] })
    const group = screen.getByRole('group', { name: 'Tag type' })
    const pressed = () => within(group).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')
    expect(pressed().map((b) => b.textContent)).toEqual(['All'])
    fireEvent.click(within(group).getByRole('button', { name: 'Test' }))
    expect(pressed().map((b) => b.textContent)).toEqual(['Test'])
  })

  it('narrowing by Procedure keeps a chosen Test chosen', () => {
    const { onChange } = renderPicker()
    fireEvent.click(screen.getByRole('button', { name: 'Procedure' }))
    expect(optionNames().join('|')).toContain('Allergy Immunotherapy')
    expect(optionNames().join('|')).not.toContain('Echocardiography')
    // The chosen test stays chosen above the list and still counts.
    expect(screen.getByRole('button', { name: 'Remove Allergy Skin Testing' })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('picks an option with its type, an untyped one as any', () => {
    const { onChange } = renderPicker({ picks: [] })
    fireEvent.click(screen.getByRole('option', { name: /Allergy Immunotherapy/ }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'procedure', name: 'Allergy Immunotherapy' }])
    fireEvent.click(screen.getByRole('option', { name: /Heart Failure/ }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'any', name: 'Heart Failure' }])
  })

  it('× removes one pick, Clear removes all', () => {
    const { onChange } = renderPicker({
      picks: [
        { type: 'test', name: 'Allergy Skin Testing' },
        { type: 'procedure', name: 'Allergy Immunotherapy' },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Allergy Skin Testing' }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'procedure', name: 'Allergy Immunotherapy' }])
    fireEvent.click(screen.getByRole('button', { name: 'Clear Tags' }))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('shows 6 chosen chips and "+2 more" with 8 chosen', () => {
    const picks: TagPick[] = Array.from({ length: 8 }, (_, i) => ({ type: 'test', name: `Test ${i + 1}` }))
    const extra: SearchTagOption[] = picks.map((p) => ({ value: p.name, count: 1, type: 'test' }))
    renderPicker({ picks, options: [...OPTIONS, ...extra] })
    const chosen = screen.getByRole('group', { name: 'Chosen tags' })
    expect(within(chosen).getAllByRole('button', { name: /^Remove / })).toHaveLength(6)
    expect(chosen).toHaveTextContent('+2 more')
  })

  it('underlines the typed text in the option names', () => {
    renderPicker({ picks: [] })
    fireEvent.change(searchBox(), { target: { value: 'allerg' } })
    const option = screen.getByRole('option', { name: /Allergy Immunotherapy/ })
    const u = option.querySelector('u')
    expect(u).toHaveTextContent('Allerg')
  })

  it('caps the list at 50 rows with "Type to see N more."', async () => {
    const many: SearchTagOption[] = Array.from({ length: 60 }, (_, i) => ({
      value: `Tag ${i + 1}`, count: 1, type: 'test',
    }))
    renderPicker({ picks: [], options: many })
    expect(await screen.findByText(/Type to see/)).toHaveTextContent('Type to see 10 more.')
    expect(optionRows()).toHaveLength(50)
  })

  it('empty state words, the Try-All link and the other-type hint', async () => {
    renderPicker({ picks: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Procedure' }))
    fireEvent.change(searchBox(), { target: { value: 'echo' } })
    expect(await screen.findByText('No procedures match “echo”.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try All types.' })).toBeInTheDocument()
    expect(screen.getByText('Echocardiography is a test.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try All types.' }))
    expect(screen.getByRole('option', { name: /Echocardiography/ })).toBeInTheDocument()
  })

  it('announces the look-alike note through the focused input', async () => {
    suggestVocabulary.mockImplementation(() =>
      Promise.resolve([
        {
          key: 'test:allergy-skin-testing', canonical: 'Allergy Skin Testing', kind: 'test',
          rule: 'canonical', matched: 'Allergy Skin Testing', stands_for: [],
          note: 'Allergy shots are the procedure Allergy Immunotherapy.',
          look_alikes: [{ key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure' }],
          exact: false,
        },
      ]),
    )
    renderPicker({ picks: [] })
    const input = searchBox()
    input.focus()
    fireEvent.change(input, { target: { value: 'allerg' } })
    await waitFor(() => expect(suggestVocabulary).toHaveBeenCalledWith('tag', 'allerg', 8))
    // Focus never leaves the box; ArrowDown moves the cursor onto the noted row.
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    await waitFor(() => expect(input.getAttribute('aria-describedby')).toBeTruthy())
    expect(document.activeElement).toBe(input)
    const note = document.getElementById(input.getAttribute('aria-describedby')!)
    expect(note).toHaveTextContent('Allergy shots are the procedure Allergy Immunotherapy.')
    expect(note).toHaveAttribute('aria-hidden', 'true')
  })

  it('keyboard: the type row follows the search box in tab order, Enter picks the active row', () => {
    const { onChange } = renderPicker({ picks: [] })
    const tabbables = [...document.querySelectorAll('input, button')].filter(
      (el) => !el.hasAttribute('disabled') && (el as HTMLElement).tabIndex >= 0,
    )
    expect(tabbables[0]).toHaveAttribute('placeholder', 'Type a tag')
    expect(tabbables[1]).toHaveTextContent('All')
    // Options are not tab stops: the cursor travels via aria-activedescendant.
    expect(document.querySelectorAll('[role="option"][tabindex]').length).toBe(0)
    const input = searchBox()
    // Enter with no cursor movement picks the first row.
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith([{ type: 'procedure', name: 'Allergy Immunotherapy' }])
    // ArrowDown moves the cursor; Enter picks that row.
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-activedescendant')).toMatch(/-opt-1$/)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith([{ type: 'test', name: 'Allergy Skin Testing' }])
  })

  it('matches a typed abbreviation: PT finds Physical Therapy', () => {
    renderPicker({
      picks: [],
      options: [
        ...OPTIONS,
        { value: 'Physical Therapy', count: 61, type: 'procedure', abbreviation: 'PT' },
      ],
    })
    fireEvent.change(searchBox(), { target: { value: 'pt' } })
    expect(screen.getByRole('option', { name: /Physical Therapy/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Echocardiography/ })).toBeNull()
  })

  it('stops at 20 tags with a plain line; removing still works', async () => {
    const extra: SearchTagOption[] = Array.from({ length: 21 }, (_, i) => ({
      value: `Extra Tag ${i + 1}`, count: 1, type: 'test',
    }))
    const picks: TagPick[] = extra.slice(0, 20).map((o) => ({ type: 'test', name: o.value }))
    const { onChange } = renderPicker({ picks, options: [...OPTIONS, ...extra] })
    // The line sits in the fixed foot, never in the scrolling list, so it is
    // always in view; it replaces "Tags of every type count together."
    const line = screen.getByText('You can pick up to 20 tags.')
    expect(line.closest('[aria-label="Tags"]')).toBeNull()
    expect(screen.queryByText('Tags of every type count together.')).toBeNull()
    // The other options show as unavailable, never as live buttons that do
    // nothing; the picked ones stay removable.
    const last = await screen.findByRole('option', { name: /Extra Tag 21/ })
    expect(last).toHaveAttribute('aria-disabled', 'true')
    const picked = screen.getAllByRole('option', { selected: true })
    expect(picked.length).toBeGreaterThan(0)
    for (const o of picked) expect(o).not.toHaveAttribute('aria-disabled')
    // A 21st pick goes nowhere (click and Enter both; rows draw ten a frame).
    fireEvent.click(last)
    fireEvent.keyDown(searchBox(), { key: 'Enter' })
    expect(onChange).not.toHaveBeenCalled()
    // Removing one still works.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Extra Tag 1' }))
    expect(onChange).toHaveBeenCalledWith(picks.slice(1))
  })

  it('no cap line under 20, and the 20th pick still lands', async () => {
    const extra: SearchTagOption[] = Array.from({ length: 20 }, (_, i) => ({
      value: `Extra Tag ${i + 1}`, count: 1, type: 'test',
    }))
    const picks: TagPick[] = extra.slice(0, 19).map((o) => ({ type: 'test', name: o.value }))
    const { onChange } = renderPicker({ picks, options: [...OPTIONS, ...extra] })
    expect(screen.queryByText('You can pick up to 20 tags.')).toBeNull()
    expect(screen.getByText('Tags of every type count together.')).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: /Extra Tag 20/ })).not.toHaveAttribute('aria-disabled')
    fireEvent.click(await screen.findByRole('option', { name: /Extra Tag 20/ }))
    expect(onChange).toHaveBeenCalledWith([...picks, { type: 'test', name: 'Extra Tag 20' }])
  })

  it('shows a bare-note entry under its option with no Go-to-notes button', async () => {
    const ED = 'Name the specific eating disorder in the office’s notes, not as another condition.'
    suggestVocabulary.mockImplementation(() =>
      Promise.resolve([
        {
          key: 'condition:eating-disorders', canonical: 'Eating Disorders', kind: 'condition',
          rule: 'canonical', matched: 'Eating Disorders', stands_for: [], note: ED, look_alikes: [], exact: false,
        },
      ]),
    )
    renderPicker({
      picks: [],
      options: [...OPTIONS, { value: 'Eating Disorders', count: 4, type: 'condition' }],
    })
    const input = searchBox()
    fireEvent.change(input, { target: { value: 'eating' } })
    await waitFor(() => expect(suggestVocabulary).toHaveBeenCalledWith('tag', 'eating', 8))
    const option = await screen.findByRole('option', { name: /Eating Disorders/ })
    // The one-line note sits under the option (the active row), read through
    // the focused input; Search has no notes box, so no Go-to-notes button.
    await waitFor(() => expect(option.querySelector('.onote')).toHaveTextContent(ED))
    expect(input.getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Go to notes' })).toBeNull()
  })
})

describe('TagFilterPicker counts', () => {
  it('shows each tag’s count by default, and none with showCounts={false} (a search is on)', () => {
    renderPicker()
    expect(optionRows()[0]).toHaveTextContent('7')
    cleanup()
    renderPicker({ showCounts: false })
    for (const row of optionRows()) expect(row.textContent).not.toMatch(/\d/)
  })
})
