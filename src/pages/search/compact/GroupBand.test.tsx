import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthState } from '../../../auth/authContext'
import type { BandCounts } from '../../../lib/compactResults'
import { websiteDomain as websiteDomainOf, type DirectoryEntry, type DirectoryLoaders } from '../../../lib/directory'
import type { CurrentUser } from '../../../lib/types'
import { compactDirectorySearch, setCompactFixtureState } from '../../../dev/compactResultsFixture'
import { clinicEntries } from '../../directory/clinicFixture'
import { TreeContext } from '../../directory/treeContext'
import { SuggestGate } from '../../SuggestNodeChange'
import { ToastProvider } from '../../../ui/Toast'
import GroupBand from './GroupBand'

// The group band. Data comes from the dev fixture (`cr-sample`, three
// groups), all fictional.

let sample: DirectoryEntry[] = []
beforeAll(() => {
  setCompactFixtureState('cr-sample')
  sample = compactDirectorySearch('Cardiology')
  setCompactFixtureState(null)
})
afterEach(cleanup)

const loaders = (): DirectoryLoaders => ({
  loadGroup: vi.fn(() => Promise.reject(new Error('the band never reads a group'))),
  loadPlace: vi.fn(() => Promise.reject(new Error('not on the band'))),
  loadPerson: vi.fn(() => Promise.reject(new Error('not on the band'))),
})

/** The counts the band should say, worked out from the entry by hand. */
const handCounts = (e: DirectoryEntry): BandCounts => {
  const offices = [...e.places.flatMap((p) => p.offices.filter((o) => !o.context)), ...(e.offices ?? [])]
  return { offices: offices.length, taking: offices.filter((o) => o.new_patients === 'accepted').length }
}

function renderBand(
  over: Partial<Parameters<typeof GroupBand>[0]> = {},
  l: DirectoryLoaders = loaders(),
  profile: CurrentUser = { role: 'staff' } as CurrentUser,
) {
  const onFold = vi.fn()
  const entry = over.entry === undefined ? sample[0] : over.entry
  const props = {
    entry,
    counts: entry ? handCounts(entry) : { offices: 23, taking: 23 },
    folded: false,
    onFold,
    headingId: 'g-h',
    bodyId: 'g-b',
    ...over,
  }
  type Props = typeof props
  const tree = (p: Props) => (
    <MemoryRouter>
      <ToastProvider>
        <AuthContext.Provider value={{ profile } as AuthState}>
          <TreeContext.Provider value={{ searched: 'Cardiology', facts: null, plans: [], loaders: l }}>
            <SuggestGate>
              <GroupBand {...p} />
            </SuggestGate>
          </TreeContext.Provider>
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>
  )
  const view = render(tree(props))
  const band = view.container.querySelector<HTMLElement>('.cr-gband')!
  const update = (over: Partial<Props>) => view.rerender(tree({ ...props, ...over }))
  return { ...view, band, onFold, props, update }
}

describe('GroupBand', () => {
  it('names the group in an h2 whose button folds it (aria-expanded, aria-controls)', () => {
    const { band, onFold, update } = renderBand()
    const h2 = within(band).getByRole('heading', { level: 2 })
    expect(h2).toHaveAttribute('id', 'g-h')
    expect(h2).toHaveClass('cr-g-nm')
    const button = within(h2).getByRole('button', { name: sample[0].group!.name })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveAttribute('aria-controls', 'g-b')
    expect(button).toHaveAttribute('data-tour', 'group-toggle')
    expect(button).toHaveClass('focus-inset', 'max-w-full', 'truncate', 'text-left')
    fireEvent.click(button)
    expect(onFold).toHaveBeenCalledTimes(1)
    update({ folded: true })
    expect(screen.getByRole('button', { name: sample[0].group!.name })).toHaveAttribute('aria-expanded', 'false')
    // The folder tab (design standard "Folder tab"): the
    // band opens with the tab; on it the fold chevron and the name are the
    // h2's button, and the office count sits beside them, never in the
    // heading's name. No glyph tile: the brand shows once, on the tab.
    expect(band).toHaveAttribute('data-group-summary')
    const tab = band.firstElementChild!
    expect(tab).toHaveClass('cr-ftab')
    expect(tab.firstElementChild).toBe(h2)
    expect(button.firstElementChild).toHaveClass('ico', 'cr-tw')
    const n = tab.querySelector('.cr-ftab-n')
    expect(n).toHaveAttribute('aria-hidden', 'true')
    expect(n).toHaveTextContent(`${handCounts(sample[0]).offices}`)
    expect(band.querySelector('.cr-g-ico')).toBeNull()
  })

  it('Last checked on a group row: the oldest site with the neutral mark, never a seal or "most recent"', () => {
    // Every matched site of the first sample group, stamped with a check; one
    // older than the rest. The band names the oldest.
    const stamp = (e: DirectoryEntry, at: (i: number) => string | null): DirectoryEntry => {
      let i = 0
      return {
        ...e,
        places: e.places.map((p) => ({ ...p, offices: p.offices.map((o) => (o.context ? o : { ...o, verified_at: at(i++) })) })),
        offices: (e.offices ?? []).map((o) => ({ ...o, verified_at: at(i++) })),
      }
    }
    const dated = stamp(sample[0], (i) => (i === 1 ? '2026-09-18T10:00:00Z' : '2026-10-02T10:00:00Z'))
    const { band, update } = renderBand({ entry: dated })
    const checked = band.querySelector('[data-group-checked]')!
    expect(checked).toHaveTextContent(/^Oldest site checked 18 Sep 2026$/)
    expect(checked.querySelector('svg[data-seal]')).toHaveAttribute('data-seal', 'off')
    expect(band.querySelector('svg[data-seal="engine"], svg[data-seal="team"]')).toBeNull()
    expect(band).not.toHaveTextContent(/most recent/i)
    // One site never verified: the group is as fresh as that one.
    update({ entry: stamp(sample[0], (i) => (i === 0 ? null : '2026-10-02T10:00:00Z')) })
    expect(band.querySelector('[data-group-checked]')).toHaveTextContent(/^Oldest site not yet verified$/)
  })

  it('shows "{kind}, formerly {alias} · site" (sr "(opens in a new tab)"), counts, Group details, Suggest a change', () => {
    const entry = sample[0]
    const group = entry.group!
    expect(group.matched_alias).toBeTruthy()
    const { band } = renderBand({ entry })
    // The design's words, one muted line, no chips
    // and no marks: "Health system, formerly … · nantlemerehealth.example".
    expect(within(band).getByText('Health system')).toHaveClass('cr-g-kind')
    const formerly = within(band).getByText(`, formerly ${group.matched_alias}`)
    expect(formerly).toHaveClass('cr-fm-t')
    expect(band.querySelector('.cr-g-meta svg')).toBeNull()
    expect(band.querySelector('.cr-g-meta')).toHaveAttribute('title', `Health system, formerly ${group.matched_alias} · ${websiteDomainOf(group.website)}`)
    const site = within(band).getByRole('link', { name: /nantlemerehealth\.example/ })
    expect(site).toHaveClass('cr-g-site')
    expect(site).toHaveAttribute('href', group.website)
    expect(site).toHaveAttribute('target', '_blank')
    expect(site).toHaveAttribute('rel', 'noopener')
    expect(within(site).getByText('(opens in a new tab)')).toHaveClass('sr-only')
    const right = band.querySelector('.cr-g-right')!
    const { offices, taking } = handCounts(entry)
    expect(right.firstElementChild).toHaveTextContent(`${offices} offices, ${taking} taking new patients`)
    expect([...right.firstElementChild!.querySelectorAll('b')].map((b) => b.textContent)).toEqual([`${offices}`, `${taking}`])
    // The link's name says which group; the visible words stay "Group details".
    const details = within(band).getByRole('link', { name: `Group details for ${group.name}` })
    expect(details).toHaveClass('cr-g-link')
    expect(details).toHaveAttribute('href', `/directory/group/${group.id}`)
    expect(within(details).getByText(`for ${group.name}`)).toHaveClass('sr-only')
    // The arrow trails the words ("Group details →", drawn by
    // compact.css `.cr-g-arrow::after`); no leading panel mark.
    expect(details).toHaveClass('cr-g-arrow')
    expect(details.querySelector('svg')).toBeNull()
    // An icon-only pencil right
    // after "Group details", so the band stays one line. The name is
    // unchanged; a title carries the same words for a mouse user.
    const suggest = within(band).getByRole('button', { name: `Suggest a change for these ${offices} offices` })
    expect(suggest).toHaveClass('cr-g-link', 'focus-inset', 'min-h-6', 'min-w-6')
    expect(suggest).toHaveAttribute('title', `Suggest a change for these ${offices} offices`)
    expect(within(suggest).getByText(`Suggest a change for these ${offices} offices`)).toHaveClass('sr-only')
    expect(details.nextElementSibling).toBe(suggest)
  })

  it('a group with 0 matched offices shows no counts line; Group details stays', () => {
    const { band } = renderBand({ counts: { offices: 0, taking: 0 } })
    expect(band.querySelector('[data-band-counts]')).toBeNull()
    expect(band).not.toHaveTextContent(/0 offices|taking new patients/)
    expect(within(band).getByRole('link', { name: /^Group details for / })).toBeInTheDocument()
  })

  it('writes its own height to --cr-band-h on its group box, and again when it changes', () => {
    const observers: { cb: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] = []
    const orig = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      cb: ResizeObserverCallback
      disconnect = vi.fn()
      constructor(cb: ResizeObserverCallback) { this.cb = cb; observers.push(this) }
      observe() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver
    const report = (blockSize: number) => observers[0].cb(
      [{ borderBoxSize: [{ blockSize, inlineSize: 10 }], contentRect: { height: blockSize } } as unknown as ResizeObserverEntry],
      observers[0] as unknown as ResizeObserver,
    )
    try {
      const view = render(
        <MemoryRouter>
          <TreeContext.Provider value={{ searched: 'Cardiology', facts: null, plans: [], loaders: loaders() }}>
            <div className="cr-grp" data-testid="box">
              <GroupBand entry={null} counts={{ offices: 3, taking: 2 }} folded={false} onFold={vi.fn()} headingId="h" bodyId="b" />
            </div>
          </TreeContext.Provider>
        </MemoryRouter>,
      )
      const box = view.getByTestId('box')
      // The observer's first call (a ResizeObserver always reports once on observe).
      expect(observers).toHaveLength(1)
      report(92)
      expect(box.style.getPropertyValue('--cr-band-h')).toBe('92px')
      report(46.4)
      expect(box.style.getPropertyValue('--cr-band-h')).toBe('46px')
      view.unmount()
      expect(observers[0].disconnect).toHaveBeenCalled()
    } finally {
      globalThis.ResizeObserver = orig
    }
  })

  it('says "1 office" for one and "{n} offices, {t} taking new patients"', () => {
    const { band, update } = renderBand({ counts: { offices: 1, taking: 0 } })
    const counts = () => band.querySelector('.cr-g-right > span')!
    expect(counts()).toHaveTextContent(/^1 office, 0 taking new patients$/)
    update({ counts: { offices: 7, taking: 5 } })
    expect(counts()).toHaveTextContent(/^7 offices, 5 taking new patients$/)
    // No group and no site without a group website; the kind chip only with a kind.
    const bare: DirectoryEntry = { ...sample[1], group: { ...sample[1].group!, kind: '', website: 'javascript:alert(1)', matched_alias: null } }
    update({ entry: bare })
    expect(band.querySelector('.cr-g-kind')).toBeNull()
    expect(band.querySelector('.cr-g-site')).toBeNull()
  })

  it('"On their own" band: no data-group, no Group details, no site; "{n} offices on this page" when paged', () => {
    const lone = clinicEntries(23)
    const { band, update } = renderBand({ entry: null, counts: { offices: 23, taking: 23 } })
    expect(within(band).getByRole('heading', { level: 2, name: 'On their own' })).toBeInTheDocument()
    const button = within(band).getByRole('button', { name: 'On their own' })
    expect(button).not.toHaveAttribute('data-tour')
    expect(band.closest('[data-group]')).toBeNull()
    expect(band.querySelector('[data-group], [data-tour]')).toBeNull()
    expect(within(band).queryByRole('link')).toBeNull()
    expect(within(band).queryByText('Group details')).toBeNull()
    expect(within(band).queryByRole('button', { name: /Suggest a change/ })).toBeNull()
    expect(band.querySelector('.cr-g-kind')).toBeNull()
    expect(band.querySelector('.cr-ftab .cr-tw')).not.toBeNull()
    expect(band.querySelector('[data-group-checked]')).toBeNull()
    expect(band.querySelector('.cr-g-right > span')).toHaveTextContent(/^23 offices, 23 taking new patients$/)
    expect(lone).toHaveLength(23)
    update({ counts: { offices: 25, taking: 20 }, paged: true })
    expect(band.querySelector('.cr-g-right > span')).toHaveTextContent(/^25 offices on this page, 20 taking new patients$/)
    // `paged` never changes a group's own count (the entry carries all its offices).
    update({ entry: sample[0], counts: handCounts(sample[0]), paged: true })
    expect(band.querySelector('.cr-g-right > span')).toHaveTextContent(/offices, /)
  })

  it('a click on the band folds; a click on its links does not', () => {
    const { band, onFold } = renderBand()
    fireEvent.click(band)
    expect(onFold).toHaveBeenCalledTimes(1)
    fireEvent.click(band.querySelector('.cr-g-right')!)
    expect(onFold).toHaveBeenCalledTimes(2)
    fireEvent.click(within(band).getByRole('link', { name: /^Group details for / }))
    fireEvent.click(band.querySelector('.cr-g-site')!)
    fireEvent.click(within(band).getByRole('button', { name: /Suggest a change/ }))
    expect(onFold).toHaveBeenCalledTimes(2)
    // A modified click (new tab) is not a fold either.
    fireEvent.click(band, { ctrlKey: true })
    expect(onFold).toHaveBeenCalledTimes(2)
  })

  it('a click that ends a text selection does not fold; the band adds no role or tab stop of its own', () => {
    const { band, onFold } = renderBand()
    expect(band).not.toHaveAttribute('role')
    expect(band).not.toHaveAttribute('tabindex')
    expect(band.querySelectorAll('[role="button"]')).toHaveLength(0)
    const sel = vi.spyOn(window, 'getSelection').mockReturnValue(
      { isCollapsed: false, toString: () => 'some words' } as unknown as Selection,
    )
    try {
      fireEvent.click(band)
    } finally {
      sel.mockRestore()
    }
    expect(onFold).not.toHaveBeenCalled()
  })

  // Moved from the retired group card (DirectoryResults.test).
  it('never links a website that is not http(s)', () => {
    const entry = { ...sample[0], group: { ...sample[0].group!, website: 'javascript:alert(1)' } }
    const { band } = renderBand({ entry })
    expect(band.querySelector('.cr-g-site')).toBeNull()
    expect(within(band).queryByRole('link', { name: /alert/ })).toBeNull()
  })

  it('never reads the group record (no loadGroup)', () => {
    const l = loaders()
    const { band, update } = renderBand({}, l)
    fireEvent.click(within(band).getByRole('button', { name: sample[0].group!.name }))
    update({ folded: true })
    fireEvent.click(band)
    expect(l.loadGroup).not.toHaveBeenCalled()
    expect(l.loadPlace).not.toHaveBeenCalled()
    expect(l.loadPerson).not.toHaveBeenCalled()
    // "Formerly" is the search's matched alias, read from the entry alone.
    expect(band).toHaveTextContent(`formerly ${sample[0].group!.matched_alias}`)
  })
})

// Every preview office has new patients unknown, so a preview session (`/me`'s
// org purpose `demo`) drops "· 0 taking new patients"; any other organization's
// band keeps the line unchanged.
describe('GroupBand: a zero new-patient count in a preview session', () => {
  const demoOrg = { role: 'lite', org: { code: null, name: null, purpose: 'demo' } } as CurrentUser
  const clinicOrg = { role: 'staff', org: { code: 'ABC', name: 'Sample Clinic', purpose: 'clinic' } } as CurrentUser
  const line = (band: HTMLElement) => band.querySelector<HTMLElement>('[data-band-counts]')!
  // One form for every organization, "9 offices, 0 taking new patients".
  const OLD_ZERO = '<b>9</b> offices, <b>0</b> taking new patients'

  it('a preview invite (purpose demo) drops the zero, on "On their own" and paged runs as well', () => {
    const { band, update } = renderBand({ counts: { offices: 9, taking: 0 } }, loaders(), demoOrg)
    expect(line(band)).toHaveTextContent(/^9 offices$/)
    expect(line(band).innerHTML).toBe('<b>9</b> offices')
    expect(band).not.toHaveTextContent(/taking new patients|·/)
    update({ entry: null, counts: { offices: 1, taking: 0 } })
    expect(line(band).innerHTML).toBe('<b>1</b> office')
    update({ entry: null, counts: { offices: 25, taking: 0 }, paged: true })
    expect(line(band).innerHTML).toBe('<b>25</b> offices on this page')
  })

  it('a preview session still shows the count when it is above 0', () => {
    const { band, update } = renderBand({ counts: { offices: 9, taking: 2 } }, loaders(), demoOrg)
    expect(line(band).innerHTML).toBe('<b>9</b> offices, <b>2</b> taking new patients')
    update({ counts: { offices: 1, taking: 1 } })
    expect(line(band)).toHaveTextContent(/^1 office, 1 taking new patients$/)
  })

  it('a clinic session (purpose clinic) still shows the 0, byte for byte as before', () => {
    const { band } = renderBand({ counts: { offices: 9, taking: 0 } }, loaders(), clinicOrg)
    expect(line(band).innerHTML).toBe(OLD_ZERO)
    expect(line(band)).toHaveTextContent(/^9 offices, 0 taking new patients$/)
  })

  it('a profile with no org (older server) and a band with no auth provider keep the 0', () => {
    const { band } = renderBand({ counts: { offices: 9, taking: 0 } })
    expect(line(band).innerHTML).toBe(OLD_ZERO)
    const bare = render(
      <MemoryRouter>
        <TreeContext.Provider value={{ searched: 'Cardiology', facts: null, plans: [], loaders: loaders() }}>
          <GroupBand entry={null} counts={{ offices: 9, taking: 0 }} folded={false} onFold={vi.fn()} headingId="h" bodyId="b" />
        </TreeContext.Provider>
      </MemoryRouter>,
    )
    expect(bare.container.querySelector('[data-band-counts]')!.innerHTML).toBe(OLD_ZERO)
  })
})
