import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement, useState, type ComponentProps } from 'react'
import SpecialtyPicker from './SpecialtyPicker'
import SearchSelect, { type ComboOption } from './SearchSelect'
import OfficeDetailPanel from '../pages/OfficeDetailPanel'
import OfficeWizard from '../pages/OfficeWizard'
import BulkEditDrawer from '../pages/BulkEditDrawer'
import type { Office } from '../lib/types'

/**
 * The specialty field offers the standard list's names as the tag cell
 * does; the office panel, the wizard and bulk edit pass `standardList` on
 * every Release 1 picker; the "n of m" line and the clinic rows' own group.
 * Fictional data only.
 */

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const HEADING = 'More from the ReferralFinderX list'

type PickerProps = ComponentProps<typeof SpecialtyPicker>

// Every SpecialtyPicker a page draws is the real one; its props are kept by the field's label id.
const { seen } = vi.hoisted(() => ({ seen: new Map<string, unknown>() }))
vi.mock('./SpecialtyPicker', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./SpecialtyPicker')>()
  const Real = mod.default
  function Recorded(p: PickerProps) {
    seen.set(p.ariaLabelledBy ?? p.ariaLabel ?? '?', p)
    return createElement(Real, p)
  }
  return { ...mod, default: Recorded }
})

const authState = vi.hoisted(() => ({ release1: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner', ...(authState.release1 ? { release1: true } : {}) } }),
  hasRole: () => true,
}))

const PAGE_OFFICE: Office = {
  id: 1,
  provider_name: 'Sample Cardiology',
  specialty: 'Cardiology',
  subspecialty: '',
  location: 'Waukesha',
  region: 'Waukesha County',
  phone: '262-555-0100',
  fax: '',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: false,
  closure: null,
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
}

const { suggest, requestAddition, getOffice, similar } = vi.hoisted(() => ({
  suggest: vi.fn(),
  requestAddition: vi.fn(),
  getOffice: vi.fn(),
  similar: vi.fn(async () => []),
}))
vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    suggestVocabulary: suggest,
    requestAddition,
    getOffice,
    similarOffices: similar,
    getDirectoryOffice: vi.fn(async () => null),
    listOffices: vi.fn(async () => ({ rows: [] })),
    getNotes: vi.fn(async () => []),
    listInsurancePlans: vi.fn(async () => []),
    listSpecialties: vi.fn(async () => [{ value: 'Cardiology', count: 2 }, { value: 'Neurology', count: 1 }]),
    listSubspecialties: vi.fn(async () => [{ value: 'Cardiac Rehab', count: 1 }]),
    listPlaces: vi.fn(async () => ({ options: [], legacy: {} })),
    addNote: vi.fn(),
    submitChangeRequest: vi.fn(async () => ({})),
    proposeClosure: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const entry = (canonical: string, extra: Record<string, unknown> = {}) => ({
  key: `specialty:${canonical.toLowerCase().replace(/\W+/g, '-')}`,
  canonical,
  kind: 'specialty',
  rule: 'canonical',
  matched: canonical,
  stands_for: [],
  note: '',
  look_alikes: [],
  exact: false,
  ...extra,
})

const CARD_ROWS = [
  entry('Cardiology'),
  entry('Cardiothoracic Surgery'),
  entry('Pediatric Cardiology'),
  entry('Cardio/Pulm', {
    rule: 'joint',
    stands_for: [{ key: 'a', canonical: 'Cardiology' }, { key: 'b', canonical: 'Pulmonology' }],
  }),
]
const OBGYN = entry('Obstetrics and Gynecology', { rule: 'alias', matched: 'OBGYN', exact: true })

type Row = ReturnType<typeof entry>

function answer(q: string): Row[] {
  const probe = q.trim().toLowerCase()
  if (probe === 'card') return CARD_ROWS
  if (probe === 'obgyn') return [OBGYN]
  if (probe === 'many') return Array.from({ length: 12 }, (_, i) => entry(`Many Specialty ${i + 1}`, { matched: 'many' }))
  for (const r of [...CARD_ROWS, OBGYN]) {
    if (r.canonical.toLowerCase() === probe) return [{ ...r, rule: 'canonical', matched: r.canonical, exact: true }]
  }
  return []
}

beforeEach(() => {
  seen.clear()
  suggest.mockReset()
  suggest.mockImplementation(async (_kind: string, q: string) => answer(q))
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
  getOffice.mockResolvedValue({ ...PAGE_OFFICE, ages_text: '', age_ranges: [] })
  authState.release1 = false
})

const CLINIC = [{ value: 'Cardiology', count: 4 }, { value: 'Neurology', count: 2 }]

function Harness({
  initial = [] as string[],
  options = CLINIC as { value: string; count?: number }[],
  standardList = true,
}) {
  const [value, setValue] = useState(initial)
  return (
    <SpecialtyPicker mode="specialties" value={value} onChange={setValue} options={options} ariaLabel="Specialties" standardList={standardList} />
  )
}

const typeInto = (input: HTMLElement, text: string) => {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
}

const libraryNames = (group: HTMLElement) => within(group).getAllByRole('option').map((o) => o.getAttribute('title'))
const chips = () => screen.queryAllByRole('button', { name: /^Remove / }).map((b) => b.getAttribute('aria-label')!.slice(7))

describe('the specialty field shows the library group exactly as tags do', () => {
  it('clinic names first, then the heading and the standard names, joint entries left out; suggest reads kind specialty', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('title', 'Cardiology')
    expect(libraryNames(group)).toEqual(['Cardiothoracic Surgery', 'Pediatric Cardiology'])
    expect(suggest).toHaveBeenCalledWith('specialty', 'card')
    expect(suggest).not.toHaveBeenCalledWith('tag', expect.anything())
  })

  it('library rows show no count; the clinic row keeps its count', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(screen.getByRole('option', { name: /^Cardiology/ }).querySelector('.num')?.textContent).toBe('4')
    for (const row of within(group).getAllByRole('option')) expect(row.querySelector('.num')).toBeNull()
  })

  it('at most 8 library rows', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'many')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(within(group).getAllByRole('option')).toHaveLength(8)
  })

  it('"OBGYN" finds Obstetrics and Gynecology, offered once, with no "New" row', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'OBGYN')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(libraryNames(group)).toEqual(['Obstetrics and Gynecology'])
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByText('New')).toBeNull()
  })

  it('a standard name typed in full gets no "New" row', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'obstetrics and gynecology')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(libraryNames(group)).toEqual(['Obstetrics and Gynecology'])
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByText('New')).toBeNull()
  })

  it('a clinic row a short form finds stays in view, with no library group', async () => {
    render(<Harness options={[...CLINIC, { value: 'Obstetrics and Gynecology', count: 3 }]} />)
    typeInto(screen.getByRole('combobox'), 'OBGYN')
    await waitFor(() => expect(screen.getByRole('option', { name: /Obstetrics and Gynecology/ })).toBeInTheDocument())
    expect(screen.queryByRole('group', { name: HEADING })).toBeNull()
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('a library pick as the first name is Main', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'OBGYN')
    fireEvent.click(within(await screen.findByRole('group', { name: HEADING })).getByRole('option', { name: 'Obstetrics and Gynecology' }))
    await waitFor(() => expect(chips()).toEqual(['Obstetrics and Gynecology']))
    expect(requestAddition).not.toHaveBeenCalled()
    typeInto(input, 'neuro')
    await waitFor(() => expect(screen.getByRole('option', { name: /Neurology/ })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('option', { name: /Neurology/ }))
    await waitFor(() => expect(chips()).toEqual(['Obstetrics and Gynecology', 'Neurology']))
    const first = screen.getByRole('button', { name: 'Remove Obstetrics and Gynecology' }).closest('.chip')!
    expect(first).toHaveTextContent('Main')
    expect(screen.getByRole('button', { name: 'Make Neurology the main specialty' })).toBeInTheDocument()
  })

  it('a row picked while a known spelling is typed keeps the "We use the name" line', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'OBGYN')
    fireEvent.click(within(await screen.findByRole('group', { name: HEADING })).getByRole('option', { name: 'Obstetrics and Gynecology' }))
    await waitFor(() => expect(chips()).toEqual(['Obstetrics and Gynecology']))
    expect(screen.getByRole('status')).toHaveTextContent('We use the name Obstetrics and Gynecology.')
  })

  it('a standard name picked as typed in full shows no "We use the name" line', async () => {
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'cardiothoracic')
    typeInto(screen.getByRole('combobox'), 'card')
    fireEvent.click(within(await screen.findByRole('group', { name: HEADING })).getByRole('option', { name: 'Cardiothoracic Surgery' }))
    await waitFor(() => expect(chips()).toEqual(['Cardiothoracic Surgery']))
    expect(screen.queryByText(/We use the name/)).toBeNull()
  })

  it('at 10 names a library pick adds nothing', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Held Specialty ${i + 1}`)
    render(<Harness initial={ten} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const group = await screen.findByRole('group', { name: HEADING })
    fireEvent.click(within(group).getByRole('option', { name: 'Cardiothoracic Surgery' }))
    await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 0))
    expect(chips()).toEqual(ten)
  })

  it('without the opt-in, specialties show no library group', async () => {
    render(<Harness standardList={false} />)
    typeInto(screen.getByRole('combobox'), 'card')
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('specialty', 'card'))
    await screen.findByRole('option', { name: /Cardiology/ })
    expect(screen.queryByText(HEADING)).toBeNull()
  })
})

describe('every Release 1 picker on the three pages passes standardList; the plain paths draw none', () => {
  const picker = (id: string) => seen.get(id) as PickerProps | undefined

  async function openPanel() {
    render(<OfficeDetailPanel officeId={1} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    await screen.findByLabelText('Notes')
  }
  async function openWizard() {
    render(<OfficeWizard open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Sample Cardiology' } })
    await waitFor(() => expect(similar).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.queryByLabelText('Office name')).toBeNull())
  }
  async function openBulk() {
    render(<BulkEditDrawer open onClose={vi.fn()} anchor={PAGE_OFFICE} onSubmitted={vi.fn()} />)
    await screen.findByLabelText('Notes')
  }

  const cases = [
    ['office panel', openPanel, 'ed-specialty', 'ed-subspecialty'],
    ['new-office wizard', openWizard, 'w-specialty', 'w-subspecialty'],
    ['bulk edit', openBulk, 'bulk-specialty', 'bulk-subspecialty'],
  ] as const

  for (const [page, open, specId, tagId] of cases) {
    it(`${page} (Release 1): specialties and tags both pass standardList`, async () => {
      authState.release1 = true
      await open()
      expect(picker(specId)?.mode).toBe('specialties')
      expect(picker(specId)?.standardList).toBe(true)
      expect(picker(tagId)?.mode).toBe('tags')
      expect(picker(tagId)?.standardList).toBe(true)
    })

    it(`${page} (plain path): no SpecialtyPicker is drawn`, async () => {
      await open()
      expect(seen.size).toBe(0)
    })
  }

  it('in the Release 1 office panel, "OBGYN" in Specialties shows the library group', async () => {
    authState.release1 = true
    await openPanel()
    typeInto(screen.getByLabelText('Specialties'), 'OBGYN')
    const group = await screen.findByRole('group', { name: HEADING })
    expect(libraryNames(group)).toEqual(['Obstetrics and Gynecology'])
    expect(suggest).toHaveBeenCalledWith('specialty', 'OBGYN')
  })
})

const MANY: ComboOption[] = Array.from({ length: 45 }, (_, i) => ({ value: `Card ${i + 1}` }))

function Plain({ options, more }: { options: ComboOption[]; more?: { title: string; options: ComboOption[] } }) {
  return (
    <SearchSelect placeholder="Search" ariaLabel="Specialties" options={options} value={[]} onChange={() => {}} allowCreate canCreate={() => false} more={more} />
  )
}

describe('the "n of m" line says it counts your names when the library group is drawn', () => {
  it('cut clinic list AND library group: "40 of 45 of your names shown — keep typing to narrow."', () => {
    render(<Plain options={MANY} more={{ title: HEADING, options: [{ value: 'Cardiology' }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.getByRole('status')).toHaveTextContent(/^40 of 45 of your names shown — keep typing to narrow\.$/)
  })

  it('cut clinic list, no library group: the plain "n of m" line', () => {
    render(<Plain options={MANY} />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.getByRole('status')).toHaveTextContent(/^40 of 45 shown — keep typing to narrow\.$/)
  })

  it('a `more` with no rows left (all already listed) keeps the plain line', () => {
    render(<Plain options={MANY} more={{ title: HEADING, options: [{ value: 'Card 1' }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    expect(screen.getByRole('status')).toHaveTextContent(/^40 of 45 shown — keep typing to narrow\.$/)
  })
})

describe('with the library group drawn, the clinic rows sit in their own group "Your list"', () => {
  const CLINIC_ROWS: ComboOption[] = [{ value: 'Cardiology', count: 4 }, { value: 'Cardiac Rehab', count: 2 }, { value: 'Neurology', count: 1 }]

  it('role="group" aria-label="Your list" inside the listbox holds every clinic row, before the library group', () => {
    render(<Plain options={CLINIC_ROWS} more={{ title: HEADING, options: [{ value: 'Cardiothoracic Surgery' }] }} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const listbox = screen.getByRole('listbox')
    const yours = within(listbox).getByRole('group', { name: 'Your list' })
    const lib = within(listbox).getByRole('group', { name: HEADING })
    expect(within(yours).getAllByRole('option').map((o) => o.getAttribute('title'))).toEqual(['Cardiology', 'Cardiac Rehab'])
    expect(yours.compareDocumentPosition(lib) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // No visible heading and no layout of its own.
    expect(yours.getAttribute('aria-labelledby')).toBeNull()
    expect(yours.className).toBe('')
    expect(yours.children).toHaveLength(2)
  })

  it('the arrows move through both groups in order and aria-activedescendant follows', () => {
    render(<Plain options={CLINIC_ROWS} more={{ title: HEADING, options: [{ value: 'Cardiothoracic Surgery' }] }} />)
    const input = screen.getByRole('combobox')
    typeInto(input, 'card')
    const active = () => document.getElementById(input.getAttribute('aria-activedescendant')!)?.getAttribute('title')
    expect(active()).toBe('Cardiology')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(active()).toBe('Cardiac Rehab')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(active()).toBe('Cardiothoracic Surgery')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(active()).toBe('Cardiology')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(active()).toBe('Cardiothoracic Surgery')
  })

  it('with no library group the rows sit straight in the listbox, with no group', () => {
    render(<Plain options={CLINIC_ROWS} />)
    typeInto(screen.getByRole('combobox'), 'card')
    const listbox = screen.getByRole('listbox')
    expect(within(listbox).queryByRole('group')).toBeNull()
    for (const o of within(listbox).getAllByRole('option')) expect(o.parentElement).toBe(listbox)
  })
})
