import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { OfficeDirectoryData, PersonRecordData, PersonRef, PlaceOffice, PlaceRecordData } from '../../../lib/directory'
import type { Office } from '../../../lib/types'
import { ToastProvider } from '../../../ui/Toast'
import type { OfficeSelection } from '../EveryOfficeList'
import { ageSectionOf, type AgeSection } from '../sections'
import CompactOffices, { type CompactOfficesProps } from './CompactOffices'
import type { RecordLoaders } from './listState'

// Every office, compact. Uses officeOfRow and the shared faces. Every name,
// number and site is invented.

afterEach(cleanup)

const office = (id: number, provider_name: string, extra: Partial<Office> = {}): Office => ({
  id, provider_name, specialty: 'Cardiology', subspecialty: '', location: 'Northtown', region: '',
  phone: '2625550100', fax: '2625550101', new_patients: 'accepted', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '', notes: '', website: '', is_closed: false, closure: null, updated_at: null, verified_at: null,
  verified_by: null, insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00', ages_text: 'Ages not recorded',
  group_name: 'Sample Health', ...extra,
})

const rows: Office[] = [
  office(1, 'Sample Health Cardiology'),
  office(2, 'Hartlemere Heart Associates', { group_name: null, location: 'Twin Lakes' }),
  office(3, 'Sample Health Heart Failure Clinic', { location: 'Southtown' }),
]

function store(initial: number | null) {
  let current = initial
  const listeners = new Set<() => void>()
  const selection: OfficeSelection = {
    get: () => current,
    subscribe: (l) => { listeners.add(l); return () => { listeners.delete(l) } },
  }
  const set = (id: number | null) => { current = id; for (const l of listeners) l() }
  return { selection, set }
}

const ana: PersonRef = { id: 11, display: 'Ana Alpha, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false }

function loaders() {
  return {
    loadPlace: vi.fn<(id: number) => Promise<PlaceRecordData>>(() => Promise.reject(new Error('not in this test'))),
    loadOffice: vi.fn((id: number): Promise<OfficeDirectoryData> => Promise.resolve({
      office_id: id, group: null, practice: null, place: null, people: [ana], people_count: 1, contact_lines: [], tags: [],
    })),
    loadPerson: vi.fn<(id: number) => Promise<PersonRecordData>>(() => Promise.reject(new Error('not in this test'))),
  } satisfies RecordLoaders
}

function show(props: Partial<CompactOfficesProps> = {}) {
  const all: CompactOfficesProps = {
    offices: rows, layout: 'list', selectedColumns: ['provider_name', 'location', 'phone', 'fax', 'new_patients'],
    activeInsurances: [], searched: 'Cardiology', selection: store(null).selection, recordLoaders: loaders(), ...props,
  }
  const ui = (p: Partial<CompactOfficesProps>) => (
    <MemoryRouter>
      <ToastProvider>
        <CompactOffices {...all} {...p} />
      </ToastProvider>
    </MemoryRouter>
  )
  const view = render(ui({}))
  return { ...view, update: (p: Partial<CompactOfficesProps>) => view.rerender(ui(p)) }
}

const placeOffice = (id: number, name: string, people: PersonRef[], specialty: string): PlaceOffice => ({
  id, name, practice: { id: id + 1000, name }, specialty, phone: '', fax: '', website: '', new_patients: 'accepted',
  is_closed: false, verified_at: null, contact_lines: [], people, people_count: people.length, tags: [],
})
const dee: PersonRef = { id: 12, display: 'Dee Delta, DMD', credentials: 'DMD', specialty: 'Dentistry', carries_match: false }
/** Office 1 sits in Harbor Tower (place 9) with a dental office that is not a match. */
const tower: PlaceRecordData = {
  id: 9, name: 'Harbor Tower', kind: 'building', address_line: '1 Sample Way', town: 'Northtown', state: 'WI',
  postal_code: '53100', website: '', verified_at: null, group: { id: 3, name: 'Sample Health' }, tags: [],
  offices: [placeOffice(1, 'Sample Health Cardiology', [ana], 'Cardiology'), placeOffice(50, 'Hartlemere Dental', [dee], 'Dentistry')],
}
const face = (id: number) => document.querySelector<HTMLElement>(`[data-office-card="${id}"]`)!
const openFace = (id: number) => fireEvent.click(face(id).querySelector(`button[aria-controls="cr-o${id}-d"]`)!)

const settle = () => act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve() })

describe('CompactOffices', () => {
  it('keeps the Insurance column on narrower screens while a plan is searched', () => {
    const { update } = show({ layout: 'list', activeInsurances: ['Medicaid'] })
    const table = document.querySelector('.cr-tbl')!
    expect(table).toHaveAttribute('data-plans')
    update({ activeInsurances: [] })
    expect(table).not.toHaveAttribute('data-plans')
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toMatch(/\(min-width: 56\.25rem\) and \(max-width: 66\.1875rem\) \{[^@]*\.cr-tbl\[data-plans\] \.cr-c-in \{\s*display: flex;/)
  })

  it('one face per row, no bands, town then group in grey', () => {
    show({ layout: 'list' })
    const res = document.querySelector('.panel.cr-a.cr-res')!
    const list = res.querySelector(':scope > .cr-tbl > .cr-rows[role="list"]')!
    expect(list).toHaveAttribute('aria-label', 'Offices matching the search')
    expect(res.querySelector(':scope > .cr-tbl > .cr-colh[aria-hidden="true"]')).not.toBeNull()
    expect(list.querySelectorAll(':scope > .cr-orow[data-office-card]')).toHaveLength(3)
    expect(document.querySelector('.cr-gband, .cr-grp, [data-group]')).toBeNull()
    const towns = [...list.querySelectorAll('.cr-c-town')].map((t) => t.textContent)
    // The town (and its county where it says more), then
    // the group, after the specialty on the row's one line.
    expect(towns).toEqual(['Northtown · Sample Health', 'Twin Lakes', 'Southtown · Sample Health'])
    // The label drops the group's name only when a real name is left; a bare
    // service ("Cardiology") keeps the full name.
    expect(screen.getByRole('link', { name: 'Sample Health Cardiology, Northtown' })).toHaveAttribute('href', '/offices/1')
    cleanup()

    show({ layout: 'cards' })
    const grid = document.querySelector('.cr-b.cr-res > .cr-cgrid[role="list"]')!
    expect(grid).toHaveAttribute('aria-label', 'Offices matching the search')
    expect(grid.querySelectorAll(':scope > .cr-ocard[data-office-card]')).toHaveLength(3)
    expect([...grid.querySelectorAll('.cr-k-where')].map((t) => t.textContent))
      .toEqual(['Northtown, Sample Health', 'Twin Lakes', 'Southtown, Sample Health'])
    expect(document.querySelector('.cr-gband')).toBeNull()
  })

  it('age sections keep their headers', () => {
    const confirmed: AgeSection = { key: 'Confirmed for this age', label: 'Confirmed for this age', tone: 'ok', rank: 0 }
    const unsure: AgeSection = { key: 'Ages not recorded', label: 'Ages not recorded', tone: 'unknown', rank: 5 }
    const sectionOf = (o: Office) => (o.id === 3 ? unsure : confirmed)
    show({ layout: 'list', sectionOf })
    const sections = document.querySelectorAll('section[aria-labelledby]')
    expect(sections).toHaveLength(2)
    expect(within(sections[0] as HTMLElement).getByRole('heading', { level: 2, name: 'Confirmed for this age' })).toBeInTheDocument()
    expect(within(sections[1] as HTMLElement).getByRole('heading', { level: 2, name: 'Ages not recorded' })).toBeInTheDocument()
    // Each section its own container, its own rows.
    expect(sections[0].querySelectorAll('.cr-res .cr-orow')).toHaveLength(2)
    expect(sections[1].querySelectorAll('.cr-res .cr-orow')).toHaveLength(1)
    expect(document.querySelectorAll('.cr-res')).toHaveLength(2)
  })

  // Moved from the retired Every office cards (EveryOfficeList.test).
  it('draws no section at all without an age: one plain list', () => {
    for (const layout of ['list', 'cards'] as const) {
      show({ layout })
      expect(document.querySelector('[data-age-tier]')).toBeNull()
      expect(document.querySelectorAll('section[aria-labelledby]')).toHaveLength(0)
      expect(document.querySelectorAll('[data-office-card]')).toHaveLength(3)
      cleanup()
    }
  })

  it('leaves out an ages chip that only repeats its section heading, and keeps one naming a range', () => {
    const child = { from: 0, under: 216, label: 'Child (under 18)' }
    const ofRows: Office[] = [
      office(1, 'Sample Health Cardiology', { age_match: 'partial', ages_text: 'Ages 12 to 17' }),
      office(2, 'Hartlemere Heart Associates', { age_match: 'likely', ages_text: 'Sees children · ages not confirmed', age_match_text: 'Sees children · ages not confirmed' }),
      office(3, 'Sample Health Heart Failure Clinic', { age_match: 'not_recorded', ages_text: '' }),
    ]
    for (const layout of ['list', 'cards'] as const) {
      show({ layout, offices: ofRows, sectionOf: (o: Office) => ageSectionOf(o, child) })
      const chip = (id: number) => document.querySelector(`[data-office-card="${id}"] .cr-age`)
      expect(chip(1)).not.toBeNull()
      expect(chip(2)).toBeNull()
      expect(chip(3)).toBeNull()
      cleanup()
      // Without an age the same rows keep every chip.
      show({ layout, offices: ofRows })
      expect(chip(1)).not.toBeNull()
      expect(chip(2)).not.toBeNull()
      cleanup()
    }
  })

  it('renders without a DOM nesting warning (no block inside a paragraph)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const child = { from: 0, under: 216, label: 'Child (under 18)' }
    for (const layout of ['list', 'cards'] as const) {
      show({
        layout,
        offices: [office(1, 'Sample Health Cardiology', {
          age_match: 'likely', age_match_text: 'Sees children · ages not confirmed',
          specialty_match: { tier: 2, reason: 'office_label', label: 'Electrophysiology', people: [], people_count: 0 },
        })],
        sectionOf: (o: Office) => ageSectionOf(o, child),
      })
      cleanup()
    }
    const nesting = errors.mock.calls.filter((c) => /cannot (be a descendant|contain)|validateDOMNesting|In HTML/.test(String(c[0])))
    errors.mockRestore()
    expect(nesting).toEqual([])
  })

  it('leaves Sort and Columns out of the list itself: they sit in the result line', () => {
    show({ layout: 'list' })
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Sorted by/ })).toBeNull()
  })

  it('the docked record\'s office is marked selected', () => {
    const s = store(2)
    show({ selection: s.selection })
    const face = (id: number) => document.querySelector(`[data-office-card="${id}"]`)!
    expect(face(2)).toHaveAttribute('data-selected')
    expect(face(1)).not.toHaveAttribute('data-selected')
    act(() => s.set(1))
    expect(face(1)).toHaveAttribute('data-selected')
    expect(face(2)).not.toHaveAttribute('data-selected')
  })

  it('opening a row reads its office record, not the page', async () => {
    const l = loaders()
    show({ recordLoaders: l })
    await settle()
    expect(l.loadOffice).not.toHaveBeenCalled()
    const face = document.querySelector<HTMLElement>('[data-office-card="2"]')!
    fireEvent.click(face.querySelector('button[aria-controls="cr-o2-d"]')!)
    await settle()
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
    expect(l.loadOffice).toHaveBeenCalledWith(2)
    expect(l.loadPlace).not.toHaveBeenCalled()
    const region = within(face).getByRole('region')
    expect(region).toHaveAttribute('id', 'cr-o2-d')
    expect(region.querySelector('ul.cr-ptab')).toHaveTextContent('Ana Alpha')
    // Closing and opening again reads nothing more.
    fireEvent.click(face.querySelector('button[aria-controls="cr-o2-d"]')!)
    fireEvent.click(face.querySelector('button[aria-controls="cr-o2-d"]')!)
    await settle()
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
  })

  it('a Cards/List switch keeps the "others" fold open, and a person read once is not read again', async () => {
    const l = loaders()
    l.loadOffice.mockImplementation((id: number) => Promise.resolve({
      office_id: id, group: null, practice: null, place: id === 1 ? { id: 9, name: 'Harbor Tower', town: 'Northtown' } : null,
      people: [ana], people_count: 1, contact_lines: [], tags: [],
    }))
    l.loadPlace.mockImplementation(() => Promise.resolve(tower))
    l.loadPerson.mockImplementation((id: number) => Promise.resolve({
      id, full_name: 'Ana Alpha', first_name: 'Ana', last_name: 'Alpha', credentials: 'MD', display: 'Ana Alpha, MD',
      specialty: 'Cardiology', bio_url: '', npi: '9000000011', npi_citation: null, verified_at: null, licenses: [],
      affiliations: [], works_at: [], tags: [],
    } satisfies PersonRecordData))
    const { update } = show({ recordLoaders: l, layout: 'list' })
    openFace(1)
    await settle()
    const fold = () => within(face(1)).getByRole('button', { name: /1 other in this building|others in this building/ })
    fireEvent.click(fold())
    expect(fold()).toHaveAttribute('aria-expanded', 'true')
    const personButton = () => within(face(1)).getByRole('button', { name: 'Ana Alpha, MD' })
    fireEvent.click(personButton())
    await settle()
    expect(l.loadPerson).toHaveBeenCalledTimes(1)

    update({ layout: 'cards' })
    await settle()
    expect(face(1)).toHaveClass('cr-ocard')
    expect(fold()).toHaveAttribute('aria-expanded', 'true')
    expect(face(1).querySelector('.cr-others')).toHaveAttribute('data-open')
    // The person's sheet is drawn again closed; opened again, it reads nothing.
    fireEvent.click(personButton())
    await settle()
    expect(personButton()).toHaveAttribute('aria-expanded', 'true')
    expect(within(face(1)).getByText('NPI 9000000011')).toBeInTheDocument()
    expect(l.loadPerson).toHaveBeenCalledTimes(1)
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
  })

  it('new offices (a new page) empty open, fold and records; a read landing late shows nowhere', async () => {
    let land: (d: OfficeDirectoryData) => void = () => {}
    const l = loaders()
    l.loadOffice.mockImplementationOnce((id: number) => new Promise<OfficeDirectoryData>((resolve) => {
      land = () => resolve({
        office_id: id, group: null, practice: null, place: null, people: [ana], people_count: 1, contact_lines: [], tags: [],
      })
    }))
    const { update } = show({ recordLoaders: l })
    openFace(2)
    expect(face(2)).toHaveAttribute('data-open')
    expect(l.loadOffice).toHaveBeenCalledTimes(1)

    // The same offices as a new page (a new array): nothing open, nothing built.
    update({ offices: [...rows] })
    expect(face(2)).not.toHaveAttribute('data-open')
    expect([...document.querySelectorAll<HTMLElement>('.cr-odet')].filter((d) => !d.hidden || d.childNodes.length > 0)).toHaveLength(0)
    await act(async () => { land({} as OfficeDirectoryData); await Promise.resolve() })
    await settle()
    expect([...document.querySelectorAll<HTMLElement>('.cr-odet')].filter((d) => !d.hidden || d.childNodes.length > 0)).toHaveLength(0)
    expect(document.body).not.toHaveTextContent('Ana Alpha')
    // Opened on the new page, it is read again (the old page's record is not kept).
    openFace(2)
    await settle()
    expect(l.loadOffice).toHaveBeenCalledTimes(2)
    expect(within(face(2)).getByRole('region').querySelector('ul.cr-ptab')).toHaveTextContent('Ana Alpha')
  })

  it('no rail and no indent: Every office has no group above it', () => {
    show({ layout: 'list' })
    expect(document.querySelector('.cr-rows')).toHaveClass('shadow-none')
    cleanup()
    show({ layout: 'cards' })
    expect(document.querySelector('.cr-cgrid')).toHaveClass('ml-0', 'border-l-0', 'pl-0')
  })

  it('opening one office re-renders no other face', async () => {
    const l = loaders()
    show({ recordLoaders: l })
    const before = face(3).innerHTML
    const spy = vi.fn()
    const observer = new MutationObserver(spy)
    observer.observe(face(3), { subtree: true, childList: true, attributes: true, characterData: true })
    openFace(1)
    openFace(2)
    await settle()
    observer.disconnect()
    expect(spy).not.toHaveBeenCalled()
    expect(face(3).innerHTML).toBe(before)
  })
})

/* With no age sections the office names (h3) would come straight after the
   page's h1, skipping a level (axe heading-order). A heading for the list,
   read but not drawn, sits between. */
describe('CompactOffices, heading levels', () => {
  it('puts a level-2 heading over the offices when no section heads them', () => {
    show()
    const h2 = screen.getByRole('heading', { level: 2, name: 'Offices matching the search' })
    expect(h2).toHaveClass('sr-only')
    const first = screen.getAllByRole('heading', { level: 3 })[0]
    expect(h2.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
