import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthState } from '../../../auth/authContext'
import { api } from '../../../lib/api'
import { whyListed, phoneText, type DirectoryEntry, type DirectoryLoaders } from '../../../lib/directory'
import type { CurrentUser, Office, OfficeFilters } from '../../../lib/types'
import type { SearchLayout } from '../../../lib/uiPrefs'
import { ToastProvider } from '../../../ui/Toast'
import {
  compactDirectorySearch, compactGetDirectoryOffice, compactListOffices, compactLoadPlace, setCompactFixtureState, type CompactFixtureState,
} from '../../../dev/compactResultsFixture'
import { clinicEntries } from '../../directory/clinicFixture'
import { ageSectionOf } from '../sections'
import CompactGroups, { type CompactGroupsProps } from './CompactGroups'
import type { RecordLoaders } from './listState'

// Render counters: each face and each open block, wrapped in
// a memo that counts only renders its parent hands new props -- the real
// component draws the same.
const renders = vi.hoisted(() => ({ face: new Map<number, number>(), details: new Map<number, number>() }))
vi.mock('./OfficeCard', async (importOriginal) => {
  const real = (await importOriginal<typeof import('./OfficeCard')>()).default
  const { createElement, memo } = await import('react')
  return {
    default: memo((props: Parameters<typeof real>[0]) => {
      renders.face.set(props.office.id, (renders.face.get(props.office.id) ?? 0) + 1)
      return createElement(real, props)
    }),
  }
})
vi.mock('./OfficeDetails', async (importOriginal) => {
  const real = (await importOriginal<typeof import('./OfficeDetails')>()).default
  const { createElement, memo } = await import('react')
  return {
    default: memo((props: Parameters<typeof real>[0]) => {
      renders.details.set(props.office.id, (renders.details.get(props.office.id) ?? 0) + 1)
      return createElement(real, props)
    }),
  }
})

// By group's compact list. Every name, phone and site comes from the dev fixture (fictional).

const FILTERS: OfficeFilters = { specialty: 'Cardiology' }

let loaders: { loadGroup: ReturnType<typeof vi.fn>; loadPlace: ReturnType<typeof vi.fn>; loadPerson: ReturnType<typeof vi.fn> }
let records: { loadPlace: ReturnType<typeof vi.fn>; loadOffice: ReturnType<typeof vi.fn>; loadPerson: ReturnType<typeof vi.fn> }
let listOffices: ReturnType<typeof vi.spyOn>
let apiRecordReads: ReturnType<typeof vi.spyOn>[]
let fetchSpy: ReturnType<typeof vi.spyOn>

const entriesOf = (state: CompactFixtureState): DirectoryEntry[] => {
  setCompactFixtureState(state)
  return compactDirectorySearch('Cardiology')
}

beforeEach(() => {
  loaders = {
    loadGroup: vi.fn(() => Promise.reject(new Error('the results never read a group'))),
    loadPlace: vi.fn((id: number) => compactLoadPlace(id)),
    loadPerson: vi.fn(() => Promise.reject(new Error('not in this test'))),
  }
  records = {
    loadPlace: vi.fn((id: number) => compactLoadPlace(id)),
    loadOffice: vi.fn((id: number) => compactGetDirectoryOffice(id)),
    loadPerson: vi.fn(() => Promise.reject(new Error('not in this test'))),
  }
  listOffices = vi.spyOn(api, 'listOffices').mockImplementation((f?: OfficeFilters) => compactListOffices(f))
  const refuse = () => Promise.reject(new Error('no read on load'))
  apiRecordReads = [
    vi.spyOn(api, 'getDirectoryGroup').mockImplementation(refuse),
    vi.spyOn(api, 'getDirectoryPlace').mockImplementation(refuse),
    vi.spyOn(api, 'getDirectoryPerson').mockImplementation(refuse),
    vi.spyOn(api, 'getDirectoryOffice').mockImplementation(refuse),
    vi.spyOn(api, 'directorySearch').mockImplementation(refuse),
  ]
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('no network in tests')))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setCompactFixtureState(null)
})

function renderGroups(props: Partial<CompactGroupsProps> & { entries: DirectoryEntry[] }) {
  const tree = (p: Partial<CompactGroupsProps>) => (
    <MemoryRouter>
      <ToastProvider>
        <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
          <CompactGroups
            searched="Cardiology"
            layout="cards"
            filters={FILTERS}
            loaders={loaders as unknown as DirectoryLoaders}
            recordLoaders={records as unknown as RecordLoaders}
            {...props}
            {...p}
          />
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>
  )
  const view = render(tree({}))
  return { ...view, update: (p: Partial<CompactGroupsProps>) => view.rerender(tree(p)) }
}

const boxes = () => [...document.querySelectorAll<HTMLElement>('.cr-grp')]
const officeIds = (el: ParentNode) => [...el.querySelectorAll('[data-office-card]')].map((e) => Number(e.getAttribute('data-office-card')))
/** A group's matched offices in tree order, worked out by hand: places' non-context offices, then direct ones. */
const handIds = (e: DirectoryEntry): number[] =>
  e.kind === 'office' ? [e.office!.id] : [...e.places.flatMap((p) => p.offices.filter((o) => !o.context)), ...(e.offices ?? [])].map((o) => o.id)
const bandName = (box: HTMLElement) => within(box.querySelector<HTMLElement>('.cr-gband')!).getByRole('heading', { level: 2 })
const focusables = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('a[href], button')].filter((x) => !x.closest('[hidden]'))

describe('CompactGroups', () => {
  it('keeps the Insurance column on narrower screens while a plan is searched', () => {
    renderGroups({ entries: clinicEntries(1), layout: 'list', filters: { ...FILTERS, insurances: ['Medicaid'] } })
    expect(document.querySelector('.cr-tbl')).toHaveAttribute('data-plans')
    cleanup()
    renderGroups({ entries: clinicEntries(1), layout: 'list', filters: { ...FILTERS, insurances: [] } })
    expect(document.querySelector('.cr-tbl')).not.toHaveAttribute('data-plans')
  })

  it('draws one band per group and one per run of lone offices, each the first child of its own box', async () => {
    const sample = entriesOf('cr-sample')
    const lone = clinicEntries(3)
    // group, run of two, group, run of one
    const entries = [sample[0], lone[0], lone[1], sample[1], lone[2]]
    for (const layout of ['cards', 'list'] as SearchLayout[]) {
      const { unmount } = renderGroups({ entries, layout })
      await waitFor(() => expect(listOffices).toHaveBeenCalled())
      const all = boxes()
      expect(all).toHaveLength(4)
      expect(document.querySelectorAll('.cr-gband')).toHaveLength(4)
      const container = layout === 'cards'
        ? document.querySelector('.cr-b.cr-res')!
        : document.querySelector('.panel.cr-a.cr-res > .cr-tbl')!
      // Boxes are adjacent siblings with nothing between them (List: after the column header).
      const kids = [...container.children]
      if (layout === 'list') {
        expect(kids[0]).toHaveClass('cr-colh')
        expect(kids[0]).toHaveAttribute('aria-hidden', 'true')
        // No People column: Last checked ends the heads.
        expect(kids[0]).toHaveTextContent(/Last checked$/)
        expect(kids[0]).not.toHaveTextContent('People')
        kids.shift()
      }
      expect(kids).toEqual(all)
      for (const box of all) {
        expect(box.firstElementChild).toHaveClass('cr-gband')
        expect(box.children).toHaveLength(2)
        expect(box.classList.contains('cr-grpb')).toBe(layout === 'cards')
      }
      // Each box holds only its own offices.
      expect(officeIds(all[0])).toEqual(handIds(sample[0]))
      expect(officeIds(all[1])).toEqual([lone[0].office!.id, lone[1].office!.id])
      expect(officeIds(all[2])).toEqual(handIds(sample[1]))
      expect(officeIds(all[3])).toEqual([lone[2].office!.id])
      expect(bandName(all[0])).toHaveTextContent(sample[0].group!.name)
      expect(bandName(all[1])).toHaveTextContent('On their own')
      expect(all[1].querySelector('.cr-g-right > span')).toHaveTextContent(/^2 offices, 2 taking new patients$/)
      expect(all[3].querySelector('.cr-g-right > span')).toHaveTextContent(/^1 office, 1 taking new patients$/)
      // Group attributes on groups only.
      expect(all.map((b) => b.getAttribute('data-group'))).toEqual([`${sample[0].group!.id}`, null, `${sample[1].group!.id}`, null])
      expect(all.map((b) => b.getAttribute('data-tour'))).toEqual(['group-card', null, 'group-card', null])
      // The faces: cards or rows, inside a role=list labelled by the band's h2.
      const face = layout === 'cards' ? '.cr-ocard' : '.cr-orow'
      for (const box of all) {
        const list = box.querySelector('[role="list"]')!
        expect(list).toHaveClass(layout === 'cards' ? 'cr-cgrid' : 'cr-rows')
        expect(list.getAttribute('aria-labelledby')).toBe(bandName(box).id)
        expect(within(box).getByRole('list', { name: bandName(box).textContent! })).toBe(list)
        expect(list.querySelectorAll(face).length).toBe(officeIds(box).length)
      }
      // Keyboard order: fold button, site, Group details, Suggest, then the first office.
      const order = focusables(all[0])
      expect(order[0]).toBe(within(bandName(all[0])).getByRole('button'))
      expect(order[1]).toHaveClass('cr-g-site')
      expect(order[2]).toHaveTextContent('Group details')
      expect(order[3]).toHaveTextContent(/^Suggest a change for/)
      // The office's name link comes first in both layouts. List (the
      // Referral desk row): the fax copies on its own press,
      // and the row's Details chevron is its last control.
      expect(order[4]).toHaveAttribute('data-tour', 'office-open')
      if (layout === 'list') {
        expect(order[5]).toHaveClass('cr-v-copy')
        const row = order[4].closest('.cr-oline')!
        const inRow = order.filter((el) => row.contains(el))
        expect(inRow[inRow.length - 1]).toHaveClass('cr-c-tw')
      }
      unmount()
    }
  })

  it('groups start open; folding sets data-group-body="shut" and hides the body', async () => {
    const entries = entriesOf('cr-sample')
    renderGroups({ entries })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const all = boxes()
    expect(all).toHaveLength(3)
    for (const box of all) {
      expect(box).toHaveAttribute('data-open')
      const body = box.children[1] as HTMLElement
      expect(body).toHaveAttribute('data-group-body', 'open')
      expect(body).not.toHaveAttribute('hidden')
      // The tour's cut-out: the band (data-group-summary) is the body's preceding sibling.
      expect(body.previousElementSibling).toHaveAttribute('data-group-summary')
      const fold = within(bandName(box)).getByRole('button')
      expect(fold).toHaveAttribute('aria-expanded', 'true')
      expect(fold.getAttribute('aria-controls')).toBe(body.id)
    }
    const [first, second] = all
    const fold = within(bandName(first)).getByRole('button')
    fireEvent.click(fold)
    const body = first.children[1] as HTMLElement
    expect(body).toHaveAttribute('data-group-body', 'shut')
    expect(body).toHaveAttribute('hidden')
    expect(first).not.toHaveAttribute('data-open')
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    // Its offices are out of reach; the band stays.
    expect(within(first).queryAllByRole('link', { name: /Cardiovascular Institute/ })).toHaveLength(0)
    expect(first.querySelector('.cr-gband')).toBeVisible()
    // The others are untouched.
    expect(second).toHaveAttribute('data-open')
    expect(second.children[1]).toHaveAttribute('data-group-body', 'open')
    // A click on the band's surface unfolds it again.
    fireEvent.click(first.querySelector('.cr-gband')!)
    expect(body).toHaveAttribute('data-group-body', 'open')
    expect(body).not.toHaveAttribute('hidden')
    expect(first).toHaveAttribute('data-open')
  })

  it('switching layout keeps open offices and folded groups', async () => {
    const entries = entriesOf('cr-sample')
    const { update } = renderGroups({ entries, layout: 'cards' })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const [first, second] = boxes()
    const officeId = officeIds(first)[0]
    // Open an office with a click on its card, and fold the second group.
    fireEvent.click(document.querySelector(`[data-office-card="${officeId}"] .cr-k-where`)!)
    expect(document.querySelector(`[data-office-card="${officeId}"]`)).toHaveAttribute('data-open')
    await waitFor(() => expect(records.loadPlace).toHaveBeenCalledTimes(1))
    fireEvent.click(within(bandName(second)).getByRole('button'))
    expect(second).not.toHaveAttribute('data-open')

    update({ layout: 'list' })
    const row = document.querySelector(`[data-office-card="${officeId}"]`)!
    expect(row).toHaveClass('cr-orow')
    expect(row).toHaveAttribute('data-open')
    expect(row.querySelector('.cr-odet')).not.toHaveAttribute('hidden')
    expect(document.querySelectorAll('[data-office-card][data-open]')).toHaveLength(1)
    const [, secondAgain, third] = boxes()
    expect(secondAgain).not.toHaveAttribute('data-open')
    expect(secondAgain.children[1]).toHaveAttribute('data-group-body', 'shut')
    expect(third).toHaveAttribute('data-open')
    // The records read for the page are kept too: the same office's details, drawn again, read nothing.
    await act(async () => { await new Promise((r) => setTimeout(r, 120)) })
    expect(records.loadPlace).toHaveBeenCalledTimes(1)
    expect(records.loadOffice).not.toHaveBeenCalled()
    expect(listOffices).toHaveBeenCalledTimes(1)

    update({ layout: 'cards' })
    expect(document.querySelector(`[data-office-card="${officeId}"]`)).toHaveClass('cr-ocard')
    expect(document.querySelector(`[data-office-card="${officeId}"]`)).toHaveAttribute('data-open')
    expect(boxes()[1]).not.toHaveAttribute('data-open')
    expect(records.loadPlace).toHaveBeenCalledTimes(1)
  })

  it('age sections keep their headings and each section its own container', async () => {
    const entries = entriesOf('cr-sample')
    const child = { from: 0, under: 216, label: 'Child (under 18)' }
    const sectionOf = (o: Office) => ageSectionOf(o, child)
    // The first group's offices are confirmed for the age; the others partly.
    const confirmed = new Set(handIds(entries[0]))
    listOffices.mockImplementation(async (f?: OfficeFilters) => {
      const page = await compactListOffices(f)
      return {
        ...page,
        rows: page.rows.map((o) => ({ ...o, age_match: confirmed.has(o.id) ? 'match' : 'partial' } as Office)),
      }
    })
    for (const layout of ['cards', 'list'] as SearchLayout[]) {
      const { unmount } = renderGroups({ entries, layout, sectionOf, filters: { ...FILTERS, age_from_months: 0, age_under_months: 216 } })
      const headings = () => [...document.querySelectorAll('[data-age-tier] h2')].map((h) => h.textContent)
      await waitFor(() => expect(headings()).toEqual(['Confirmed for this age', 'Sees part of this age group']))
      const sections = [...document.querySelectorAll<HTMLElement>('section[aria-labelledby]')]
      expect(sections).toHaveLength(2)
      const containerOf = (s: HTMLElement) =>
        s.querySelectorAll(layout === 'cards' ? '.cr-b.cr-res' : '.panel.cr-a.cr-res')
      for (const s of sections) {
        expect(containerOf(s)).toHaveLength(1)
        expect(s.firstElementChild).toHaveAttribute('data-age-tier')
        if (layout === 'list') expect(s.querySelectorAll('.cr-colh')).toHaveLength(1)
      }
      expect(within(sections[0]).getByRole('heading', { level: 2, name: entries[0].group!.name })).toBeInTheDocument()
      expect(sections[0].querySelectorAll('.cr-grp')).toHaveLength(1)
      expect(sections[1].querySelectorAll('.cr-grp')).toHaveLength(2)
      expect(sections[0].querySelector('[data-age-tier]')).toHaveTextContent('· 1 result')
      unmount()
    }
  })

  it('layer-only places read as one muted line with their phones; practice matches as a muted list at the group\'s end', async () => {
    const entries = entriesOf('cr-big')
    const label = entries.find((e) => e.group?.name === 'Rivenmoor Health Partners')!
    const practices = entries.find((e) => e.group?.name === 'Eastwyn Heart Partners')!
    renderGroups({ entries: [label, practices], layout: 'list' })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const [labelBox, practiceBox] = boxes()

    // The label-matched place: no office of its own, so no row; one muted line.
    const place = label.places[0]
    expect(officeIds(labelBox)).toEqual([])
    const lines = labelBox.querySelectorAll('[data-label-place]')
    expect(lines).toHaveLength(1)
    const line = lines[0] as HTMLElement
    expect(line.closest('ul')).toHaveClass('text-[var(--muted)]')
    expect(line).toHaveTextContent(place.town)
    expect(line).toHaveTextContent(whyListed(place.match, 'Cardiology'))
    const context = place.offices.filter((o) => o.context)
    expect(context.length).toBeGreaterThan(0)
    for (const o of context) {
      expect(line).toHaveTextContent(o.practice?.name || o.name)
      expect(line).toHaveTextContent(phoneText(o.phone))
      // Each number is one unbreakable run (no break at its hyphens).
      expect(within(line).getByText(phoneText(o.phone))).toHaveClass('whitespace-nowrap')
      if (o.fax) expect(within(line).getByText(phoneText(o.fax))).toHaveClass('whitespace-nowrap')
      // A phone-only context office is muted text, never a link (moved from the retired group card).
      expect(within(line).queryByRole('link', { name: o.practice?.name || o.name })).toBeNull()
    }
    expect(within(line).getByRole('link', { name: `Show all ${place.context_total}` }))
      .toHaveAttribute('href', `/directory/place/${place.id}`)

    // Practice matches: a muted list, the last thing in the group's body.
    const body = practiceBox.children[1] as HTMLElement
    const list = body.lastElementChild as HTMLElement
    expect(list).toHaveAttribute('data-practice-matches')
    expect(list).toHaveClass('text-[var(--muted)]')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(practices.practice_matches.length)
    expect(items[0]).toHaveTextContent(practices.practice_matches[0].name)
    expect(items[0]).toHaveTextContent(whyListed(practices.practice_matches[0].match, 'Cardiology'))
    // The group's own offices come first, as rows.
    expect(body.querySelector('.cr-rows')!.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(officeIds(practiceBox)).toEqual(handIds(practices))
  })

  // Moved from the retired group card (GroupCard.click.test, DirectoryResults.test).
  it('a click inside an open group\'s body never folds it', async () => {
    const entries = entriesOf('cr-sample')
    renderGroups({ entries })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const [first] = boxes()
    const fold = within(bandName(first)).getByRole('button')
    const body = first.children[1] as HTMLElement
    fireEvent.click(body)
    fireEvent.click(body.querySelector('.cr-k-where, .cr-c-town') ?? body)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(first).toHaveAttribute('data-open')
  })

  it('a group-level label match reads as one muted sentence with its Show all link', async () => {
    const entries = entriesOf('cr-big')
    const base = entries.find((e) => e.kind === 'group')!
    const match = { tier: 3, reason: 'group_label', label: 'Cardiology', people: [], people_count: 0 }
    const entry = { ...base, group: { ...base.group!, match, context_total: 4 } } as DirectoryEntry
    renderGroups({ entries: [entry] })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const body = boxes()[0].children[1] as HTMLElement
    expect(body).toHaveTextContent(whyListed(match as never, 'Cardiology'))
    expect(within(body).getByRole('link', { name: 'Show all 4' })).toHaveAttribute('href', `/directory/group/${base.group!.id}`)
  })

  it('stands without the facts join when that read fails: every office still drawn, no ages chip, one read', async () => {
    const entries = entriesOf('cr-big')
    listOffices.mockImplementation(() => Promise.reject(new Error('down')))
    renderGroups({ entries })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    await act(async () => { await new Promise((r) => setTimeout(r, 100)) })
    expect(listOffices).toHaveBeenCalledTimes(1)
    expect(boxes()).toHaveLength(entries.length)
    expect(document.querySelectorAll('[data-office-card]').length).toBeGreaterThan(0)
    expect(document.querySelector('.cr-age')).toBeNull()
  })

  it('the only reads on load are the tree and the facts join', async () => {
    const entries = entriesOf('cr-big')
    for (const layout of ['cards', 'list'] as SearchLayout[]) {
      listOffices.mockClear()
      const { unmount } = renderGroups({ entries, layout })
      await waitFor(() => expect(document.querySelector('.cr-age')).not.toBeNull())
      await act(async () => { await new Promise((r) => setTimeout(r, 150)) })
      // Every group is open and still nothing but the one facts join was read.
      expect(boxes().length).toBe(entries.length)
      expect(boxes().every((b) => b.hasAttribute('data-open'))).toBe(true)
      expect(listOffices).toHaveBeenCalledTimes(1)
      expect(loaders.loadGroup).not.toHaveBeenCalled()
      expect(loaders.loadPlace).not.toHaveBeenCalled()
      expect(loaders.loadPerson).not.toHaveBeenCalled()
      expect(records.loadPlace).not.toHaveBeenCalled()
      expect(records.loadOffice).not.toHaveBeenCalled()
      for (const spy of apiRecordReads) expect(spy).not.toHaveBeenCalled()
      // The Insurance fact asks once for the plan list (kept per account), to read
      // "Not yet checked" for a plan from the standard list; nothing else.
      expect(fetchSpy.mock.calls.every(([url]: unknown[]) => String(url).endsWith('/catalog/insurance-plans'))).toBe(true)
      // No details are built before an office is opened: each face has only
      // its empty, hidden shell.
      expect(document.querySelectorAll('.cr-odet').length).toBeGreaterThan(0)
      expect([...document.querySelectorAll<HTMLElement>('.cr-odet')].filter((d) => !d.hidden || d.childNodes.length > 0)).toHaveLength(0)
      unmount()
    }
  })

  it('clinic: 23 offices on their own, data-office-card 23, no data-group', async () => {
    const entries = clinicEntries(23)
    const { update } = renderGroups({ entries })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    expect(boxes()).toHaveLength(1)
    const box = boxes()[0]
    expect(bandName(box)).toHaveTextContent('On their own')
    expect(box.querySelector('.cr-g-right > span')).toHaveTextContent(/^23 offices, 23 taking new patients$/)
    expect(document.querySelectorAll('[data-office-card]')).toHaveLength(23)
    expect(document.querySelectorAll('[data-group]')).toHaveLength(0)
    expect(document.querySelectorAll('[data-tour="group-card"], [data-tour="group-toggle"]')).toHaveLength(0)
    expect(within(box).queryByRole('link', { name: /^Group details/ })).toBeNull()
    // One page of several: the band counts this page only.
    update({ paged: true })
    expect(box.querySelector('.cr-g-right > span')).toHaveTextContent(/^23 offices on this page, 23 taking new patients$/)
    update({ paged: true, layout: 'list' })
    expect(document.querySelectorAll('.cr-orow[data-office-card]')).toHaveLength(23)
    expect(document.querySelectorAll('[data-group]')).toHaveLength(0)
  })

  it('opening or closing one office, or folding a group, re-renders no other face and no other open block', async () => {
    const entries = entriesOf('cr-sample')
    renderGroups({ entries, layout: 'cards' })
    await waitFor(() => expect(document.querySelector('.cr-age')).not.toBeNull())
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    const [first, second, third] = boxes()
    const a = officeIds(first)[0]
    const b = officeIds(second)[0]
    const open = (id: number) => fireEvent.click(document.querySelector(`[data-office-card="${id}"] .cr-k-where`)!)
    open(a)
    await waitFor(() => expect(records.loadPlace).toHaveBeenCalled())
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    const faces = new Map(renders.face)
    const blocks = new Map(renders.details)
    expect(blocks.get(a)).toBeGreaterThan(0)

    open(b)
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    open(b)
    fireEvent.click(within(bandName(third)).getByRole('button'))
    expect(third).not.toHaveAttribute('data-open')
    for (const [id, n] of faces) if (id !== b) expect([id, renders.face.get(id)]).toEqual([id, n])
    expect(renders.face.get(b)).toBeGreaterThan(faces.get(b)!)
    // The open block of the first office is never drawn again.
    expect(renders.details.get(a)).toBe(blocks.get(a))
  })

  it('new entries (a new page) empty open, folds and records; a read landing late shows nowhere', async () => {
    const entries = entriesOf('cr-sample')
    let land: () => void = () => {}
    records.loadPlace.mockImplementationOnce((id: number) => new Promise((resolve) => { land = () => resolve(compactLoadPlace(id)) }))
    const { update } = renderGroups({ entries })
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    const [first, second] = boxes()
    const id = officeIds(first)[0]
    const card = () => document.querySelector(`[data-office-card="${id}"]`)!
    fireEvent.click(card().querySelector('.cr-k-where')!)
    expect(card()).toHaveAttribute('data-open')
    expect(records.loadPlace).toHaveBeenCalledTimes(1)
    fireEvent.click(within(bandName(second)).getByRole('button'))
    expect(second).not.toHaveAttribute('data-open')

    // The same groups as a new page (a new array).
    update({ entries: [...entries] })
    expect(card()).not.toHaveAttribute('data-open')
    expect([...document.querySelectorAll<HTMLElement>('.cr-odet')].filter((d) => !d.hidden || d.childNodes.length > 0)).toHaveLength(0)
    expect(boxes().every((b) => b.hasAttribute('data-open'))).toBe(true)
    await act(async () => { land(); await new Promise((r) => setTimeout(r, 20)) })
    expect([...document.querySelectorAll<HTMLElement>('.cr-odet')].filter((d) => !d.hidden || d.childNodes.length > 0)).toHaveLength(0)
    expect(document.querySelector('.cr-d-people')).toBeNull()
    // Opened on the new page, the building is read again.
    fireEvent.click(card().querySelector('.cr-k-where')!)
    await waitFor(() => expect(records.loadPlace).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(card().querySelector('ul.cr-ptab')).not.toBeNull())
  })
})
