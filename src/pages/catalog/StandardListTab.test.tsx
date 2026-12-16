import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * The Standard list tab in Lists. Names are real standard names
 * (the API's standard vocabulary, non-reserved); nothing here is clinic text.
 */

const toast = vi.fn()
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

const mocks = vi.hoisted(() => ({
  listStandardList: vi.fn(),
  addStandardNames: vi.fn(),
  listSnapshots: vi.fn(),
  restoreSnapshot: vi.fn(),
  listInsurancePlans: vi.fn(),
  listInsurancePlansAll: vi.fn(),
  listInsurers: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return {
    ...actual,
    api: new Proxy(mocks as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : vi.fn(() => new Promise(() => {}))),
    }),
    ApiError: actual.ApiError,
  }
})

const account = vi.hoisted(() => ({
  current: { id: 'u1', role: 'steward', ui_prefs: {}, release1: true } as {
    id: string
    role: 'lite' | 'staff' | 'steward' | 'owner'
    ui_prefs: Record<string, unknown>
    release1?: boolean
  },
}))
vi.mock('../../auth/AuthProvider', async () => {
  const access = await vi.importActual<typeof import('../../auth/authAccess')>('../../auth/authAccess')
  return { ...access, useAuth: () => ({ profile: account.current, refreshProfile: vi.fn() }) }
})
vi.mock('../../auth/authAccess', async () => {
  const actual = await vi.importActual<typeof import('../../auth/authAccess')>('../../auth/authAccess')
  return { ...actual, useAuth: () => ({ profile: account.current, refreshProfile: vi.fn() }) }
})
// The two Advanced aids the Lists screen names for this tab, so its "How do I…?" link shows.
const DOCS = vi.hoisted(() => {
  const aid = (id: string, title: string) =>
    ({ id, kind: 'jobaid', title, answers: '', minLevel: 'advanced', updated: false, checked: true, to: `/docs/${id}` })
  return {
    bundleVersion: 1, edition: 'fixture', whatsNew: { lines: [], link: null },
    entries: [aid('insurance-and-columns', 'Insurance and custom fields'), aid('specialty-catalog', 'Specialties and subspecialties')],
  }
})
vi.mock('../../lib/docsSource', () => ({ DOCS_MANIFEST: DOCS }))

import { ApiError } from '../../lib/api'
import StandardListTab from './StandardListTab'
import HistoryUndoTab from './HistoryUndoTab'
import CatalogAdmin from './CatalogAdmin'

const entry = (key: string, name: string, abbreviation = '', on_list = false, also: string[] = []) => ({
  key, name, kind: key.split(':')[0], abbreviation, on_list, also,
})

const LIBRARY = [
  entry('specialty:cardiology', 'Cardiology', '', true),
  entry('specialty:gastroenterology', 'Gastroenterology', '', false, ['GI', 'Gastro']),
  entry('specialty:general-surgery', 'General Surgery'),
  entry('specialty:obstetrics-and-gynecology', 'Obstetrics and Gynecology', 'OB/GYN', false,
    ['Gynecology & Obstetrics', 'OB / GYN', 'OB-GYN', 'OB/GYN', 'OBGYN', 'Obstetrics & Gynecology']),
  entry('subspecialty:consultative-cardiology', 'Consultative Cardiology', '', true),
  entry('subspecialty:electrophysiology', 'Electrophysiology'),
  entry('service:early-intervention', 'Early Intervention', 'EI'),
  entry('condition:congestive-heart-failure', 'Congestive Heart Failure', 'CHF'),
  entry('procedure:botulinum-toxin-injections', 'Botulinum Toxin Injections', 'Botox', false, ['Botox Injections']),
  entry('test:echocardiography', 'Echocardiography', 'Echo'),
]

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset()
  toast.mockReset()
  mocks.listStandardList.mockResolvedValue(LIBRARY.map((e) => ({ ...e })))
  mocks.listInsurancePlansAll.mockResolvedValue([])
  mocks.listInsurancePlans.mockResolvedValue([])
  mocks.listInsurers.mockResolvedValue([])
  account.current = { id: 'u1', role: 'steward', ui_prefs: {}, release1: true }
})
afterEach(cleanup)

const renderTab = async () => {
  render(<StandardListTab />)
  return screen.findByRole('group', { name: /standard list/i })
}
const box = (name: string) => screen.getByRole('checkbox', { name })
const addButton = () => screen.getByRole('button', { name: /to our list$/ })

describe('the tab in Lists', () => {
  const renderAdmin = (entry = '/catalog') =>
    render(<MemoryRouter initialEntries={[entry]}><CatalogAdmin /></MemoryRouter>)

  it('sits right after Insurance for Advanced and Master on a Release 1 clinic', () => {
    for (const role of ['steward', 'owner'] as const) {
      account.current = { id: 'u1', role, ui_prefs: {}, release1: true }
      renderAdmin()
      const names = screen.getAllByRole('tab').map((t) => t.textContent)
      expect(names.slice(0, 2)).toEqual(['Insurance', 'Specialties & Tags'])
      cleanup()
    }
  })

  it('is absent for Basic, Lite and a held clinic; ?tab=standard falls back to Insurance', () => {
    for (const p of [
      { role: 'staff' as const, release1: true },
      { role: 'lite' as const, release1: true },
      { role: 'steward' as const, release1: undefined },
      { role: 'owner' as const, release1: false },
    ]) {
      account.current = { id: 'u1', ui_prefs: {}, ...p }
      renderAdmin('/catalog?tab=standard')
      expect(screen.queryByRole('tab', { name: 'Specialties & Tags' })).toBeNull()
      expect(screen.getByRole('tab', { name: 'Insurance', selected: true })).toBeInTheDocument()
      cleanup()
    }
  })

  it('?tab=standard opens the tab for an Advanced user', async () => {
    renderAdmin('/catalog?tab=standard')
    expect(screen.getByRole('tab', { name: 'Specialties & Tags', selected: true })).toBeInTheDocument()
    expect(await screen.findByRole('group', { name: /standard list/i })).toBeInTheDocument()
  })
})

describe('intro, kind filter, search', () => {
  it('says what the list is and that ticked names join the clinic list', async () => {
    await renderTab()
    expect(screen.getByText(/ReferralFinderX standard list/)).toBeInTheDocument()
    expect(screen.getByText(/you tick are added to your own list/)).toBeInTheDocument()
  })

  it('the kind filter is the segmented control with the seven choices', async () => {
    await renderTab()
    const filter = screen.getByRole('radiogroup', { name: 'Show' })
    expect(within(filter).getAllByRole('radio').map((r) => r.textContent)).toEqual(
      ['All', 'Specialties', 'Subspecialties', 'Services', 'Conditions', 'Procedures', 'Tests'],
    )
    fireEvent.click(within(filter).getByRole('radio', { name: 'Conditions' }))
    const group = screen.getByRole('group', { name: /standard list/i })
    expect(within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label') ?? (c.closest('label')?.textContent))).toEqual(
      ['Congestive Heart Failure'],
    )
  })

  it('search filters by name or by short form', async () => {
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'botox' } })
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(box('Botulinum Toxin Injections')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'cardio' } })
    expect(screen.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(
      ['Cardiology', 'Consultative Cardiology', 'Echocardiography'],
    )
    fireEvent.change(search, { target: { value: 'zzzz' } })
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByText(/No names match/)).toBeInTheDocument()
  })

  it('the list scrolls inside the panel', async () => {
    const group = await renderTab()
    expect(group.className).toMatch(/overflow-y-auto/)
  })
})

describe('rows', () => {
  it('shows name, short form and kind; an on-list name shows "On your list" and cannot be ticked', async () => {
    await renderTab()
    const row = box('Congestive Heart Failure').closest('li') as HTMLElement
    expect(within(row).getByText('CHF')).toBeInTheDocument()
    expect(within(row).getByText('Condition')).toBeInTheDocument()
    const onList = box('Cardiology')
    expect(onList).toBeDisabled()
    expect(within(onList.closest('li') as HTMLElement).getByText('On your list')).toBeInTheDocument()
    // jsdom flips a disabled box's DOM state on a synthetic click; what counts is that nothing is ticked.
    fireEvent.click(onList)
    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveTextContent('Add to our list')
    expect(screen.queryByText(/ticked$/)).toBeNull()
  })
})

describe('Add to our list', () => {
  it('the button is disabled until something is ticked, then counts the ticks', async () => {
    await renderTab()
    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveTextContent('Add to our list')
    fireEvent.click(box('General Surgery'))
    fireEvent.click(box('Early Intervention'))
    fireEvent.click(box('Congestive Heart Failure'))
    expect(addButton()).toBeEnabled()
    expect(addButton()).toHaveTextContent('Add 3 to our list')
  })

  it('one call for the batch; positive toast; rows turn "On your list"; ticks clear', async () => {
    mocks.addStandardNames.mockResolvedValue({
      added: ['General Surgery', 'Early Intervention', 'Congestive Heart Failure'], already: [], change_id: 'snap-9',
    })
    await renderTab()
    fireEvent.click(box('General Surgery'))
    fireEvent.click(box('Early Intervention'))
    fireEvent.click(box('Congestive Heart Failure'))
    await act(async () => { fireEvent.click(addButton()) })
    expect(mocks.addStandardNames).toHaveBeenCalledTimes(1)
    expect(mocks.addStandardNames).toHaveBeenCalledWith([
      'specialty:general-surgery', 'service:early-intervention', 'condition:congestive-heart-failure',
    ])
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'positive', title: 'Added 3 names to your list' })))
    for (const n of ['General Surgery', 'Early Intervention', 'Congestive Heart Failure']) {
      expect(box(n)).toBeDisabled()
      expect(box(n)).not.toBeChecked()
      expect(within(box(n).closest('li') as HTMLElement).getByText('On your list')).toBeInTheDocument()
    }
    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveTextContent('Add to our list')
  })

  it('a refusal changes nothing: error toast in plain words, ticks kept', async () => {
    mocks.addStandardNames.mockRejectedValue(new ApiError(400, 'Request failed (400)', 'not_on_standard_list'))
    await renderTab()
    fireEvent.click(box('General Surgery'))
    fireEvent.click(box('Electrophysiology'))
    await act(async () => { fireEvent.click(addButton()) })
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'negative' })))
    const shown = toast.mock.calls[0][0] as { title: string; body?: string }
    expect(`${shown.title} ${shown.body ?? ''}`).toMatch(/Nothing was added/)
    expect(`${shown.title} ${shown.body ?? ''}`).not.toMatch(/400|not_on|key|vocabulary|catalog|canonical/i)
    expect(box('General Surgery')).toBeChecked()
    expect(box('Electrophysiology')).toBeChecked()
    expect(box('General Surgery')).toBeEnabled()
    expect(addButton()).toHaveTextContent('Add 2 to our list')
  })

  it('a network error changes nothing either', async () => {
    mocks.addStandardNames.mockRejectedValue(new TypeError('Failed to fetch'))
    await renderTab()
    fireEvent.click(box('General Surgery'))
    await act(async () => { fireEvent.click(addButton()) })
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'negative' })))
    expect(box('General Surgery')).toBeChecked()
    expect(screen.queryByText('On your list', { selector: '[data-row="specialty:general-surgery"] *' })).toBeNull()
  })
})

describe('Undo history', () => {
  it('shows the batch as one plain entry with its names', async () => {
    mocks.listSnapshots.mockResolvedValue([{
      id: 's1', action: 'add_standard_names', description: 'General Surgery, Early Intervention',
      created_by: null, created_at: '2026-11-12T12:00:00Z',
    }])
    render(<HistoryUndoTab />)
    expect(await screen.findByText('Added from the standard list')).toBeInTheDocument()
    expect(screen.getByText('General Surgery, Early Intervention')).toBeInTheDocument()
  })
})

describe('keyboard and screen reader', () => {
  it('order: filter, search, rows, button; the list is a labeled group; the count is polite', async () => {
    const group = await renderTab()
    const filterRadio = screen.getByRole('radio', { name: 'All' })
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    const firstRow = box('General Surgery')
    const button = addButton()
    const pos = (a: Element, b: Element) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(pos(filterRadio, search)).toBeTruthy()
    expect(pos(search, firstRow)).toBeTruthy()
    expect(pos(firstRow, button)).toBeTruthy()
    expect(group).toHaveAttribute('aria-labelledby')
    fireEvent.click(box('General Surgery'))
    const live = screen.getByText('1 name ticked')
    expect(live.closest('[aria-live="polite"]')).not.toBeNull()
  })
})

describe('words', () => {
  it('no internal word on screen', async () => {
    const { container } = render(<StandardListTab />)
    await screen.findByRole('group', { name: /standard list/i })
    expect(container.textContent).not.toMatch(/\bRFX\b|vocabulary|catalog|canonical|\bkeys?\b/i)
  })
})

/* ─── Matching, refusals and help ──────────────────────────────────────────── */

const labels = () => screen.queryAllByRole('checkbox').map((c) => c.closest('label')?.textContent)

describe('search finds the other spellings', () => {
  it('"GI" and "gastro" find Gastroenterology by its other spellings', async () => {
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'GI' } })
    expect(labels()).toEqual(['Gastroenterology'])
    fireEvent.change(search, { target: { value: 'gastro' } })
    expect(labels()).toEqual(['Gastroenterology'])
  })

  it('compares without case, spaces or punctuation: "OBGYN", "ob gyn" and "ob-gyn" find OB/GYN', async () => {
    mocks.listStandardList.mockResolvedValue(LIBRARY.map((e) => ({ ...e, also: [] })))
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    for (const q of ['OBGYN', 'ob gyn', 'ob-gyn', 'Ob/Gyn']) {
      fireEvent.change(search, { target: { value: q } })
      expect(labels()).toEqual(['Obstetrics and Gynecology'])
    }
  })

  it('a row with no other spellings (an older server) still searches by name and short form', async () => {
    mocks.listStandardList.mockResolvedValue(LIBRARY.map(({ also: _also, ...e }) => e))
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'chf' } })
    expect(labels()).toEqual(['Congestive Heart Failure'])
    fireEvent.change(search, { target: { value: 'GI' } })
    expect(labels()).toEqual([])
  })

  it('the dev stand-in rows carry the standard other spellings', async () => {
    const { fixtureApi } = await vi.importActual<typeof import('../../dev/fixtureApi')>('../../dev/fixtureApi')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const rows = await fixtureApi.listStandardList!()
      const gi = rows.find((r) => r.name === 'Gastroenterology')
      expect(gi?.also).toEqual(expect.arrayContaining(['GI', 'Gastro']))
      const obgyn = rows.find((r) => r.name === 'Obstetrics and Gynecology')
      expect(obgyn?.also).toEqual(expect.arrayContaining(['OBGYN', 'OB-GYN']))
      expect(rows.every((r) => Array.isArray(r.also))).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('ticks hidden by the filter or search', () => {
  it('a muted line beside the button counts ticked names out of sight; the button keeps the total', async () => {
    await renderTab()
    fireEvent.click(box('General Surgery'))
    expect(screen.queryByText(/under other filters/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Conditions' }))
    expect(screen.getByText('1 ticked under other filters')).toBeInTheDocument()
    fireEvent.click(box('Congestive Heart Failure'))
    expect(screen.getByText('1 ticked under other filters')).toBeInTheDocument()
    expect(addButton()).toHaveTextContent('Add 2 to our list')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a name' }), { target: { value: 'zzzz' } })
    const line = screen.getByText('2 ticked under other filters')
    expect(line.className).toMatch(/muted/)
    expect(addButton()).toHaveTextContent('Add 2 to our list')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a name' }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    expect(screen.queryByText(/under other filters/)).toBeNull()
  })
})

describe('errors, focus, words, fit, help link', () => {
  const failWith = async (err: unknown) => {
    mocks.addStandardNames.mockRejectedValue(err)
    await renderTab()
    fireEvent.click(box('General Surgery'))
    await act(async () => { fireEvent.click(addButton()) })
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'negative' })))
    const shown = toast.mock.calls[0][0] as { title: string; body?: string }
    return `${shown.title} ${shown.body ?? ''}`
  }

  it('a 409 with another code shows the server sentence, not the connection line', async () => {
    const text = await failWith(new ApiError(409, 'Someone else changed your list just now. Try again.', 'list_changed'))
    expect(text).toMatch(/Someone else changed your list just now\. Try again\./)
    expect(text).toMatch(/Nothing was added/)
    expect(text).not.toMatch(/connection/i)
    expect(box('General Surgery')).toBeChecked()
  })

  it('any 4xx with a server sentence shows it', async () => {
    const text = await failWith(new ApiError(422, 'Pick up to 50 names at a time.'))
    expect(text).toMatch(/Pick up to 50 names at a time\./)
    expect(text).not.toMatch(/connection/i)
  })

  it('a 4xx with no sentence says nothing was added, without blaming the connection', async () => {
    const text = await failWith(new ApiError(409, 'Request failed (409)'))
    expect(text).toMatch(/Nothing was added/)
    expect(text).not.toMatch(/connection|409|Request failed/i)
  })

  it('a network error still says to check the connection', async () => {
    expect(await failWith(new TypeError('Failed to fetch'))).toMatch(/Check your connection/)
  })

  it('after a successful add focus moves to the search box', async () => {
    mocks.addStandardNames.mockResolvedValue({ added: ['General Surgery'], already: [], change_id: 'snap-1' })
    await renderTab()
    fireEvent.click(box('General Surgery'))
    addButton().focus()
    await act(async () => { fireEvent.click(addButton()) })
    await waitFor(() => expect(box('General Surgery')).toBeDisabled())
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Find a name' }))
  })

  it('the intro says "Every name on the ReferralFinderX standard list" and never "tag"', async () => {
    const { container } = render(<StandardListTab />)
    await screen.findByRole('group', { name: /standard list/i })
    expect(screen.getByText(/^Every name on the ReferralFinderX standard list/)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\btags?\b/i)
  })

  it('"How do I…?" on the Specialties & Tags tab opens the specialties aid', async () => {
    render(<MemoryRouter initialEntries={['/catalog?tab=standard']}><CatalogAdmin /></MemoryRouter>)
    await screen.findByRole('group', { name: /standard list/i })
    const links = screen.getAllByRole('link', { name: 'How do I…?' })
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/docs/specialty-catalog'])
  })

  /* The page must not scroll at 1366x768 or 1024x768: the list's height is what
     the scrolling column leaves once everything below the list (the button row,
     the panel's and the column's bottom padding) is measured, not guessed. The
     geometry stands in for the browser's: the column starts under a 56px header,
     the list's top is at 300px, and 140px of the page sit below the list. */
  it.each([[1366, 768], [1024, 768]])('at %ix%i the list leaves room for everything below it', async (w, h) => {
    const restore = { w: window.innerWidth, h: window.innerHeight }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h })
    const HEADER = 56
    const TOP = 300
    const TAIL = 140
    const NATURAL = 2000 // the full list, far taller than the window
    const proto = HTMLElement.prototype
    const rect = vi.spyOn(proto, 'getBoundingClientRect')
    const listHeight = (el: HTMLElement) => {
      const fixed = parseFloat(el.style.height)
      const cap = parseFloat(el.style.maxHeight)
      return Number.isFinite(fixed) ? fixed : Number.isFinite(cap) ? Math.min(cap, NATURAL) : NATURAL
    }
    const listOf = () => document.querySelector('[role="group"][aria-labelledby]') as HTMLElement | null
    rect.mockImplementation(function (this: HTMLElement) {
      const list = listOf()
      if (this === list) {
        const hgt = listHeight(this)
        return { top: TOP, bottom: TOP + hgt, height: hgt, left: 0, right: w, width: w, x: 0, y: TOP, toJSON: () => ({}) } as DOMRect
      }
      if (this.id === 'main') {
        return { top: HEADER, bottom: h, height: h - HEADER, left: 0, right: w, width: w, x: 0, y: HEADER, toJSON: () => ({}) } as DOMRect
      }
      return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    const sh = Object.getOwnPropertyDescriptor(proto, 'scrollHeight')
    const ch = Object.getOwnPropertyDescriptor(proto, 'clientHeight')
    Object.defineProperty(proto, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        const list = listOf()
        if (this.id === 'main' && list) return Math.max(h - HEADER, TOP - HEADER + listHeight(list) + TAIL)
        return 0
      },
    })
    Object.defineProperty(proto, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) { return this.id === 'main' ? h - HEADER : 0 },
    })
    try {
      render(<main id="main"><StandardListTab /></main>)
      const group = await screen.findByRole('group', { name: /standard list/i })
      await act(async () => { window.dispatchEvent(new Event('resize')) })
      const room = parseFloat(group.style.maxHeight)
      // Everything fits: the column's content ends at or above its visible bottom.
      expect(TOP + room + TAIL).toBeLessThanOrEqual(h)
      // And the list uses the room it has (within a pixel or two), never a guessed few rows.
      expect(TOP + room + TAIL).toBeGreaterThanOrEqual(h - 2)
      expect(group.style.height).toBe('')
    } finally {
      rect.mockRestore()
      if (sh) Object.defineProperty(proto, 'scrollHeight', sh)
      if (ch) Object.defineProperty(proto, 'clientHeight', ch)
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: restore.w })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: restore.h })
    }
  })
})

describe('a short search matches word starts and other spellings only', () => {
  const MORE = [
    ...LIBRARY,
    entry('subspecialty:surgical-oncology', 'Surgical Oncology'),
    entry('service:anti-aging', 'Anti-Aging'),
    entry('condition:fibromyalgia', 'Fibromyalgia'),
  ]

  it('"GI" shows Gastroenterology only, never Surgical…, Anti-Aging or Fibromyalgia', async () => {
    mocks.listStandardList.mockResolvedValue(MORE.map((e) => ({ ...e })))
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'GI' } })
    expect(labels()).toEqual(['Gastroenterology'])
  })

  it('three letters match the start of a word: "ech" finds Echocardiography, "ard" finds nothing', async () => {
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'ech' } })
    expect(labels()).toEqual(['Echocardiography'])
    fireEvent.change(search, { target: { value: 'ard' } })
    expect(labels()).toEqual([])
    fireEvent.change(search, { target: { value: 'gyn' } })
    expect(labels()).toEqual(['Obstetrics and Gynecology'])
  })

  it('short forms still match in full ("chf", "ob", "pmr"-style folding)', async () => {
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'chf' } })
    expect(labels()).toEqual(['Congestive Heart Failure'])
    fireEvent.change(search, { target: { value: 'ob' } })
    expect(labels()).toEqual(['Obstetrics and Gynecology'])
  })

  it('four letters or more still match inside words ("ardi" finds the Cardiology names and Echocardiography)', async () => {
    await renderTab()
    const search = screen.getByRole('searchbox', { name: 'Find a name' })
    fireEvent.change(search, { target: { value: 'ardi' } })
    expect(labels()).toEqual(['Cardiology', 'Consultative Cardiology', 'Echocardiography'])
  })
})

describe('the list re-fits when something above it changes height', () => {
  /* At 1024x768 the Lists tabs wrap to a second row after the list was first fitted, so the page scrolled 46px.
     The geometry stands in for the browser's (as F8's fit test): the list's top moves down 46px after the first
     fit; the column's content resizes, and the list must give that room back. */
  it('at 1024x768 a 46px taller tab row above the list still leaves no page scroll', async () => {
    const w = 1024
    const h = 768
    const restore = { w: window.innerWidth, h: window.innerHeight, ro: (globalThis as { ResizeObserver?: unknown }).ResizeObserver }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h })
    const observers: { cb: ResizeObserverCallback; targets: Element[] }[] = []
    class FakeResizeObserver {
      cb: ResizeObserverCallback
      targets: Element[] = []
      constructor(cb: ResizeObserverCallback) { this.cb = cb; observers.push(this) }
      observe(el: Element) { this.targets.push(el) }
      unobserve() {}
      disconnect() { this.targets = [] }
    }
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver
    const HEADER = 56
    const geo = { top: 300 }
    const TAIL = 140
    const NATURAL = 2000
    const proto = HTMLElement.prototype
    const rect = vi.spyOn(proto, 'getBoundingClientRect')
    const listHeight = (el: HTMLElement) => {
      const fixed = parseFloat(el.style.height)
      const cap = parseFloat(el.style.maxHeight)
      return Number.isFinite(fixed) ? fixed : Number.isFinite(cap) ? Math.min(cap, NATURAL) : NATURAL
    }
    const listOf = () => document.querySelector('[role="group"][aria-labelledby]') as HTMLElement | null
    rect.mockImplementation(function (this: HTMLElement) {
      if (this === listOf()) {
        const hgt = listHeight(this)
        return { top: geo.top, bottom: geo.top + hgt, height: hgt, left: 0, right: w, width: w, x: 0, y: geo.top, toJSON: () => ({}) } as DOMRect
      }
      if (this.id === 'main') {
        return { top: HEADER, bottom: h, height: h - HEADER, left: 0, right: w, width: w, x: 0, y: HEADER, toJSON: () => ({}) } as DOMRect
      }
      return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    const sh = Object.getOwnPropertyDescriptor(proto, 'scrollHeight')
    const ch = Object.getOwnPropertyDescriptor(proto, 'clientHeight')
    Object.defineProperty(proto, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        const list = listOf()
        if (this.id === 'main' && list) return Math.max(h - HEADER, geo.top - HEADER + listHeight(list) + TAIL)
        return 0
      },
    })
    Object.defineProperty(proto, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) { return this.id === 'main' ? h - HEADER : 0 },
    })
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 0 })
    try {
      render(<main id="main"><div data-testid="page"><StandardListTab /></div></main>)
      const group = await screen.findByRole('group', { name: /standard list/i })
      const first = parseFloat(group.style.maxHeight)
      expect(geo.top + first + TAIL).toBeLessThanOrEqual(h)
      // The tabs wrap: everything above the list is 46px taller. The column's content is watched for size changes.
      geo.top += 46
      const watching = observers.filter((o) => o.targets.length > 0)
      expect(watching.length).toBeGreaterThan(0)
      await act(async () => {
        for (const o of watching) o.cb([], o as unknown as ResizeObserver)
      })
      const room = parseFloat(group.style.maxHeight)
      expect(geo.top + room + TAIL).toBeLessThanOrEqual(h)
      expect(geo.top + room + TAIL).toBeGreaterThanOrEqual(h - 2)
    } finally {
      raf.mockRestore()
      rect.mockRestore()
      if (sh) Object.defineProperty(proto, 'scrollHeight', sh)
      if (ch) Object.defineProperty(proto, 'clientHeight', ch)
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: restore.w })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: restore.h })
      ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = restore.ro
    }
  })
})
