import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * The Insurance tab over the standard list. Insurers grouped with their lines; one
 * picked from the list shows at once; hide and show keep everything; "Not on
 * the list?" sends a request and says so in one plain line. Every value here
 * is synthetic.
 */

const toast = vi.fn()
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

const mocks = vi.hoisted(() => ({
  listInsurancePlans: vi.fn(),
  listInsurancePlansAll: vi.fn(),
  listInsurers: vi.fn(),
  addInsurerLine: vi.fn(),
  setInsurancePlanHidden: vi.fn(),
  requestAddition: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api: mocks, ApiError: actual.ApiError }
})

import InsurancePlansTab from './InsurancePlansTab'

type Line = 'Commercial' | 'Medicaid' | 'Medicare' | 'Duals' | null
const plan = (id: number, insurer: string, line: Line, extra: Partial<{ hidden: boolean; from_list: boolean; ref_id: string | null }> = {}) => ({
  id,
  name: line ? `${insurer} — ${line}` : insurer,
  sort_order: id,
  insurer,
  line,
  ref_id: `${insurer.toLowerCase().replace(/\s+/g, '-')}.${(line ?? 'program').toLowerCase()}`,
  hidden: false,
  from_list: true,
  ...extra,
})
const ref = (insurer: string, line: Line, states: string[] = []) => ({
  ref_id: `${insurer.toLowerCase().replace(/\s+/g, '-')}.${(line ?? 'program').toLowerCase()}`,
  insurer,
  line,
  name: line ? `${insurer} — ${line}` : insurer,
  states,
})

const PLANS = [
  plan(1, 'Sample Health', 'Commercial'),
  plan(2, 'Sample Health', 'Medicaid'),
  plan(3, 'Example Care', 'Medicare', { hidden: true }),
  plan(4, 'Trial Program', null),
]
const INSURERS = [
  ref('Sample Health', 'Commercial', ['WI']),
  ref('Sample Health', 'Medicaid', ['WI']),
  ref('Sample Health', 'Medicare', ['WI']),
  ref('Example Care', 'Medicare'),
  ref('Blue Sample Blue Shield', 'Commercial'),
  ref('Trial Program', null),
]

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset()
  toast.mockReset()
  mocks.listInsurancePlansAll.mockResolvedValue(PLANS.map((p) => ({ ...p })))
  mocks.listInsurancePlans.mockResolvedValue(PLANS.filter((p) => !p.hidden).map((p) => ({ ...p })))
  mocks.listInsurers.mockResolvedValue(INSURERS.map((r) => ({ ...r })))
})
afterEach(() => cleanup())

const renderTab = () => render(<MemoryRouter><InsurancePlansTab /></MemoryRouter>)
const groups = () => screen.getAllByRole('listitem').filter((li) => li.hasAttribute('data-insurer'))

async function openPicker() {
  const picker = await screen.findByRole('combobox', { name: 'Add an insurer' })
  fireEvent.click(picker)
  return screen.findByRole('listbox', { name: 'Add an insurer' })
}

describe('InsurancePlansTab: grouped list', () => {
  it('shows each insurer once with its lines under it, a programme as one row', async () => {
    renderTab()
    await screen.findByText('Sample Health')
    const g = groups()
    expect(g.map((li) => li.getAttribute('data-insurer'))).toEqual(['Example Care', 'Sample Health', 'Trial Program'])
    const sample = g.find((li) => li.getAttribute('data-insurer') === 'Sample Health')!
    expect(within(sample).getByText('Commercial')).toBeInTheDocument()
    expect(within(sample).getByText('Medicaid')).toBeInTheDocument()
    // The insurer's name is said once, not on every line.
    expect(within(sample).getAllByText('Sample Health')).toHaveLength(1)
    expect(mocks.listInsurancePlansAll).toHaveBeenCalled()
  })

  it('a hidden line reads Hidden and offers Show; a shown one offers Hide', async () => {
    renderTab()
    await screen.findByText('Example Care')
    expect(screen.getByRole('button', { name: 'Show Example Care — Medicare' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide Sample Health — Commercial' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide Trial Program' })).toBeInTheDocument()
    const example = groups().find((li) => li.getAttribute('data-insurer') === 'Example Care')!
    expect(within(example).getByText('Hidden')).toBeInTheDocument()
  })

  it('never offers Rename or Remove (nothing is deleted)', async () => {
    renderTab()
    await screen.findByText('Sample Health')
    expect(screen.queryByRole('button', { name: /rename/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /remove|delete/i })).toBeNull()
    expect(screen.queryByLabelText('New insurance plan name')).toBeNull()
  })
})

describe('the list\'s insurers get a heading beside typed plans', () => {
  const MIXED = [
    plan(1, 'Sample Health', 'Commercial'),
    plan(10, 'Old Typed Plan', null, { from_list: false, ref_id: null }),
    plan(11, 'Another Typed Plan', null, { from_list: false, ref_id: null }),
  ]

  it('a lone list insurer sits under "From the list", above "Other plans"', async () => {
    mocks.listInsurancePlansAll.mockResolvedValue(MIXED.map((p) => ({ ...p })))
    renderTab()
    const list = await screen.findByRole('list', { name: 'From the list' })
    expect(within(list).getByText('Sample Health')).toBeInTheDocument()
    expect(within(list).queryByText('Old Typed Plan')).toBeNull()
    const other = screen.getByRole('list', { name: 'Other plans' })
    expect(within(other).getByText('Old Typed Plan')).toBeInTheDocument()
    const heading = screen.getByText('From the list')
    expect(heading.compareDocumentPosition(screen.getByText('Other plans')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // the same look as "Other plans": one heading style on the screen, no new pattern
    expect(heading.className).toBe(screen.getByText('Other plans').className)
    expect(groups().map((li) => li.getAttribute('data-insurer'))).toEqual(['Sample Health'])
    // under the heading the insurer name takes the "Other plans" row size, so it does not read as a second heading
    const name = within(list).getByText('Sample Health')
    expect(name.className).not.toContain('font-semibold')
    expect(name.className).toContain('--fs-14')
  })

  it('with only typed plans there is no "From the list" heading, and "Other plans" still shows', async () => {
    mocks.listInsurancePlansAll.mockResolvedValue(MIXED.slice(1).map((p) => ({ ...p })))
    renderTab()
    const other = await screen.findByRole('list', { name: 'Other plans' })
    expect(within(other).getByText('Old Typed Plan')).toBeInTheDocument()
    expect(screen.queryByText('From the list')).toBeNull()
    expect(screen.queryByRole('list', { name: 'From the list' })).toBeNull()
  })

  it('with only list insurers the screen is as before: no extra heading', async () => {
    renderTab()
    await screen.findByRole('list', { name: 'Your insurers' })
    await waitFor(() => expect(groups()).toHaveLength(3))
    expect(screen.queryByText('From the list')).toBeNull()
    expect(screen.queryByRole('list', { name: 'From the list' })).toBeNull()
  })
})

describe('InsurancePlansTab: add from the list', () => {
  it('the picker offers lines not yet shown, finds a short form, and the pick shows at once', async () => {
    let resolveReload: (v: unknown) => void = () => {}
    mocks.addInsurerLine.mockResolvedValue({ item: plan(9, 'Blue Sample Blue Shield', 'Commercial'), created: true })
    renderTab()
    await screen.findByText('Sample Health')
    // The reload after the add never answers: the row has to be there without it.
    mocks.listInsurancePlansAll.mockImplementation(() => new Promise((r) => { resolveReload = r }))
    const list = await openPicker()
    // The row's whole name is its hover text; a hidden one adds a second line.
    const names = within(list).getAllByRole('option').map((o) => o.getAttribute('title'))
    expect(names).toContain('Sample Health — Medicare')
    expect(names).toContain('Example Care — Medicare') // hidden: picking shows it again
    expect(names).not.toContain('Sample Health — Commercial') // already shown
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bsbs' } })
    const hit = within(list).getByRole('option', { name: /Blue Sample Blue Shield — Commercial/ })
    fireEvent.click(hit)
    await waitFor(() => expect(mocks.addInsurerLine).toHaveBeenCalledWith('blue-sample-blue-shield.commercial'))
    const g = await waitFor(() => {
      const found = groups().find((li) => li.getAttribute('data-insurer') === 'Blue Sample Blue Shield')
      expect(found).toBeTruthy()
      return found!
    })
    expect(within(g).getByText('Commercial')).toBeInTheDocument()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'positive', title: 'Blue Sample Blue Shield — Commercial added' }))
    resolveReload(PLANS)
  })

  it('an add the server already had reads "Already in your list", neutral', async () => {
    mocks.addInsurerLine.mockResolvedValue({ item: plan(5, 'Sample Health', 'Medicare'), created: false })
    renderTab()
    await screen.findByText('Sample Health')
    const list = await openPicker()
    fireEvent.click(within(list).getByRole('option', { name: /Sample Health — Medicare/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Already in your list', intent: 'neutral' })))
    expect(screen.getByRole('button', { name: 'Hide Sample Health — Medicare' })).toBeInTheDocument()
  })

  it('picking a hidden line shows it again rather than adding a second', async () => {
    mocks.setInsurancePlanHidden.mockResolvedValue({ ...PLANS[2], hidden: false })
    renderTab()
    await screen.findByText('Example Care')
    const list = await openPicker()
    fireEvent.click(within(list).getByRole('option', { name: /Example Care — Medicare/ }))
    await waitFor(() => expect(mocks.setInsurancePlanHidden).toHaveBeenCalledWith(3, false))
    expect(mocks.addInsurerLine).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Hide Example Care — Medicare' })).toBeInTheDocument()
  })

  it('works from the keyboard: arrow, type, Enter', async () => {
    mocks.addInsurerLine.mockResolvedValue({ item: plan(9, 'Sample Health', 'Medicare'), created: true })
    renderTab()
    const picker = await screen.findByRole('combobox', { name: 'Add an insurer' })
    await screen.findByText('Sample Health')
    fireEvent.keyDown(picker, { key: 'ArrowDown' })
    const search = await screen.findByRole('searchbox')
    fireEvent.change(search, { target: { value: 'Sample Health — Medicare' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(mocks.addInsurerLine).toHaveBeenCalledWith('sample-health.medicare'))
  })

  it('a refused add says why and leaves the list as it was', async () => {
    const { ApiError } = await import('../../lib/api')
    mocks.addInsurerLine.mockRejectedValue(new ApiError(403, 'Only stewards can change this.'))
    renderTab()
    await screen.findByText('Sample Health')
    const list = await openPicker()
    fireEvent.click(within(list).getByRole('option', { name: /Sample Health — Medicare/ }))
    expect(await screen.findByText('Only stewards can change this.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hide Sample Health — Medicare' })).toBeNull()
  })
})

describe('InsurancePlansTab: hide and show', () => {
  it('Hide marks the line Hidden at once and keeps it on the page', async () => {
    mocks.setInsurancePlanHidden.mockResolvedValue({ ...PLANS[0], hidden: true })
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Hide Sample Health — Commercial' }))
    await waitFor(() => expect(mocks.setInsurancePlanHidden).toHaveBeenCalledWith(1, true))
    expect(await screen.findByRole('button', { name: 'Show Sample Health — Commercial' })).toBeInTheDocument()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'positive', title: 'Sample Health — Commercial hidden' }))
  })

  it('Show brings it back', async () => {
    mocks.setInsurancePlanHidden.mockResolvedValue({ ...PLANS[2], hidden: false })
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Show Example Care — Medicare' }))
    await waitFor(() => expect(mocks.setInsurancePlanHidden).toHaveBeenCalledWith(3, false))
    expect(await screen.findByRole('button', { name: 'Hide Example Care — Medicare' })).toBeInTheDocument()
  })
})

describe('InsurancePlansTab: not on the list', () => {
  it('sends a request with the name and lines, then says so in one plain line', async () => {
    mocks.requestAddition.mockResolvedValue({})
    renderTab()
    await screen.findByText('Sample Health')
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    fireEvent.change(screen.getByLabelText('Insurer name'), { target: { value: 'Made Up Mutual' } })
    fireEvent.click(screen.getByLabelText('Medicaid'))
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    // The request also carries the technical details note.
    await waitFor(() => expect(mocks.requestAddition).toHaveBeenCalledWith({ kind: 'insurer', text: 'Made Up Mutual', lines: ['Medicaid'], tech_details: expect.any(Object) }))
    const sent = await screen.findByRole('status')
    expect(sent).toHaveTextContent('Sent to your clinic’s Masters.')
    expect(screen.queryByLabelText('Insurer name')).toBeNull()
  })

  it('after sending, focus rests on the confirmation without scrolling, not on the page body', async () => {
    mocks.requestAddition.mockResolvedValue({})
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    renderTab()
    await screen.findByText('Sample Health')
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    fireEvent.change(screen.getByLabelText('Insurer name'), { target: { value: 'Made Up Mutual' } })
    fireEvent.click(screen.getByLabelText('Commercial'))
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    const sent = await screen.findByRole('status')
    await waitFor(() => expect(document.activeElement).toBe(sent))
    expect(focus.mock.contexts.at(-1)).toBe(sent)
    expect(focus.mock.calls.at(-1)?.[0]).toEqual({ preventScroll: true })
    focus.mockRestore()
  })

  it('sends no lines key when none is ticked, and refuses a blank or over-long name', async () => {
    mocks.requestAddition.mockResolvedValue({})
    renderTab()
    await screen.findByText('Sample Health')
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled()
    const box = screen.getByLabelText('Insurer name') as HTMLInputElement
    expect(box.maxLength).toBe(120)
    fireEvent.change(box, { target: { value: '  Made Up Mutual  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    // The request also carries the technical details note.
    await waitFor(() => expect(mocks.requestAddition).toHaveBeenCalledWith({ kind: 'insurer', text: 'Made Up Mutual', tech_details: expect.any(Object) }))
  })

  it('a refused request keeps the typed name and says why', async () => {
    const { ApiError } = await import('../../lib/api')
    mocks.requestAddition.mockRejectedValue(new ApiError(403, 'Only stewards can send this.'))
    renderTab()
    await screen.findByText('Sample Health')
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    fireEvent.change(screen.getByLabelText('Insurer name'), { target: { value: 'Made Up Mutual' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText('Only stewards can send this.')).toBeInTheDocument()
    expect((screen.getByLabelText('Insurer name') as HTMLInputElement).value).toBe('Made Up Mutual')
  })
})

describe('InsurancePlansTab: the insurer request carries its technical details', () => {
  it('shows the technical details in the form and sends exactly those values', async () => {
    mocks.requestAddition.mockResolvedValue({})
    renderTab()
    await screen.findByText('Sample Health')
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Technical details sent with this request' }))
    const shownWindow = `${window.innerWidth} × ${window.innerHeight}`
    expect(screen.getByText('Window').nextElementSibling?.textContent).toBe(shownWindow)
    fireEvent.change(screen.getByLabelText('Insurer name'), { target: { value: 'Made Up Mutual' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(mocks.requestAddition).toHaveBeenCalledTimes(1))
    const sent = mocks.requestAddition.mock.calls[0][0].tech_details
    expect(`${sent.window_w} × ${sent.window_h}`).toBe(shownWindow)
    expect(sent.page).toBe(window.location.pathname)
    expect(Object.keys(sent).every((k) => ['browser', 'os', 'screen_w', 'screen_h', 'window_w', 'window_h',
      'pixel_ratio', 'appearance', 'navigation', 'page', 'app_version'].includes(k))).toBe(true)
  })
})

describe('InsurancePlansTab: words', () => {
  it('never says insurer list, mapping, reference, or who verified', async () => {
    mocks.requestAddition.mockResolvedValue({})
    const { container } = renderTab()
    await screen.findByText('Sample Health')
    await openPicker()
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it' }))
    const attrs = [...container.ownerDocument.querySelectorAll('[aria-label],[title],[placeholder]')]
      .map((el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''} ${el.getAttribute('placeholder') ?? ''}`)
    const words = `${container.ownerDocument.body.textContent} ${attrs.join(' ')}`
    expect(words).not.toMatch(/insurer list|mapping|mapped|reference|verified|verify/i)
  })
})

describe('InsurancePlansTab: a failed read shows only the error', () => {
  it('the list read fails: the error with Try again, never "No insurers yet"', async () => {
    mocks.listInsurancePlansAll.mockRejectedValue(new Error('down'))
    renderTab()
    expect(await screen.findByText("Couldn't load the insurers. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('No insurers yet')).toBeNull()
  })

  it('Try again that succeeds shows the list and no error', async () => {
    mocks.listInsurancePlansAll.mockRejectedValueOnce(new Error('down'))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('list', { name: 'Your insurers' })).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load the insurers. Try again.")).toBeNull()
  })

  it('an empty list read without error still says No insurers yet', async () => {
    mocks.listInsurancePlansAll.mockResolvedValue([])
    renderTab()
    expect(await screen.findByText('No insurers yet')).toBeInTheDocument()
  })
})
