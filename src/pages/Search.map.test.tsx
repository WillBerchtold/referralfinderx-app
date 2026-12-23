import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { OfficeFilters } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { resetPrefQueueForTests } from '../lib/uiPrefs'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import type { FaxLineSay } from '../components/faxLine'
import { setZipsForTests } from '../map/placeIndex'
import type { MapPanelProps } from '../map/MapPanel'
import { fixtureApi } from '../dev/fixtureApi'
import { insurancePlans } from '../dev/fixtureData'

/**
 * The map on the real Search page, answered by the sample data (`src/dev/fixtureApi.ts`):
 *  - only a person whose organization has the map on (`/me` `map_view`) gets the map stage; everyone else
 *    gets the page without it, with no map code fetched and no extra request;
 *  - the list and the pins come from one filter state: each filter change sends both, with the same query
 *    (the list's page aside), and the older pins request is aborted;
 *  - the list's count is unchanged, and the pins' total is the same number;
 *  - with no tile address or no WebGL, the list works and one line stands where the map would be.
 */

const { api, profileRef, panel, gl, engine, header } = vi.hoisted(() => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 12 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve(insurancePlans)),
    listPlaces: vi.fn(() => Promise.resolve({ options: [], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices: vi.fn(),
    listOfficePoints: vi.fn(),
    // Where the map opens with no search (MapStage): none here, so the map opens on the country.
    officeHome: vi.fn(async () => null),
    directorySearch: vi.fn(() => Promise.reject(new Error('not in this test'))),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    getFilterCounts: vi.fn(() => Promise.reject(new Error('no counts here'))),
    updateMe: vi.fn(() => Promise.resolve({})),
    logEvent: vi.fn(() => Promise.resolve()),
  },
  profileRef: { current: {} as Record<string, unknown> },
  panel: { imported: 0 },
  gl: { ok: true },
  engine: { loads: 0 },
  /** What the page last said in the header line. */
  header: { say: null as FaxLineSay | null },
}))

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api')
  return {
    api,
    ApiError: actual.ApiError,
    NO_MAP: actual.NO_MAP,
    isNoMap: actual.isNoMap,
    directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
    warnLogFailure: vi.fn(),
  }
})
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: profileRef.current, refreshProfile: vi.fn() }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, theme: 'light', zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }) }
})
vi.mock('../components/faxLine', () => ({ useFaxLine: (say: FaxLineSay | null) => { header.say = say ?? header.say } }))
vi.mock('./OfficeDetailPanel', () => ({ default: () => null }))
vi.mock('./directory/DirectoryRecordPanel', () => ({ default: () => null }))
vi.mock('./directory/LayerResults', () => ({ default: () => null }))
vi.mock('./OfficeWizard', () => ({ default: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="Add an office" /> : null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({ default: () => null, SaveSearchButton: () => null }))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))
vi.mock('../map/webgl', () => ({ webglSupported: () => gl.ok }))
vi.mock('../map/engine', () => ({
  loadMapEngine: () => { engine.loads++; return Promise.resolve({ maplibregl: {} }) },
  resetMapEngineForTests: () => {},
}))
/** The stand-in panel, registered per test (`vi.doMock`, undone after each) so each test's `import()` runs
 *  this factory afresh and `panel.imported` counts that test's imports alone. */
function mockPanel() {
  vi.doMock('../map/MapPanel', () => {
    panel.imported++
    return { default: ({ scene }: MapPanelProps) => <><div data-testid="maplibre-canvas" />
      {scene && [['Move to Eugene', 44.05, -123.09], ['Move to the ocean', 0, -150]].map(([name, lat, lon]) =>
        <button key={name} onClick={() => scene.onMove({ lat: Number(lat), lon: Number(lon) }, false)}>{name}</button>)}</> }
  })
}

const PERSON = { id: 'acct-1', role: 'staff', map_view: true, ui_prefs: { search_group_by: 'none', search_layout: 'list' } }
/** The window's width and height in CSS pixels; every width and height query is answered from them. */
let screenSize = { width: 1366, height: 768 }

function answers(query: string): boolean {
  return query.split(/\s+and\s+/).every((part) => {
    const m = /^\((min|max)-(width|height):\s*([\d.]+)(rem|px)\)$/.exec(part.trim())
    if (!m) return false
    const px = Number(m[3]) * (m[4] === 'rem' ? 16 : 1)
    const have = m[2] === 'width' ? screenSize.width : screenSize.height
    return m[1] === 'min' ? have >= px : have <= px
  })
}

function stubMatchMedia() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: answers(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }))
}

beforeEach(() => {
  vi.resetModules()
  mockPanel()
  screenSize = { width: 1366, height: 768 }
  gl.ok = true
  stubMatchMedia()
  vi.stubEnv('VITE_MAP_TILES_URL', 'https://tiles.example/sample.pmtiles')
  profileRef.current = { ...PERSON }
  panel.imported = 0
  engine.loads = 0
  api.listOffices.mockImplementation((f: OfficeFilters) => fixtureApi.listOffices!(f))
  api.listOfficePoints.mockImplementation((f: OfficeFilters) => fixtureApi.listOfficePoints!(f))
})

afterEach(() => {
  cleanup()
  vi.doUnmock('../map/MapPanel')
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  window.sessionStorage.clear()
  resetPrefQueueForTests()
})

function BrowserBack() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>Browser back</button>
}

function Address() {
  const { search, hash } = useLocation()
  return <p data-testid="address">{decodeURIComponent(search) + hash}</p>
}

/** What the page gave the command palette. */
let palette: MutableRefObject<PagePaletteHandlers>

function renderSearch(path = '/?specialty=Cardiology', full = false) {
  const paletteRef = palette = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={[path]}>
        <BrowserBack />
        <Address />
        <Routes><Route path="/" element={<Search full={full} />} /></Routes>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
}

const listCall = (n = -1) => api.listOffices.mock.calls.at(n)![0] as OfficeFilters
const pointsCall = (n = -1) => api.listOfficePoints.mock.calls.at(n) as [OfficeFilters, { signal: AbortSignal }]
const withoutPage = ({ limit: _l, offset: _o, ...rest }: OfficeFilters) => { void _l; void _o; return rest }
/** The list's query less its page and its order: the pins' query (the points route ignores the order). */
const withoutOrder = (f: OfficeFilters) => { const { sort: _s, direction: _d, ...rest } = withoutPage(f); void _s; void _d; return rest }
const countLine = () => document.querySelector('[data-tour="result-count"]')?.textContent ?? ''

describe('Search with the map', () => {
  it('a map organization sees the map beside the list, the list first in the page order', async () => {
    renderSearch()
    const region = await screen.findByRole('region', { name: /^Map showing/ })
    await screen.findByTestId('maplibre-canvas')
    const rail = document.querySelector('[data-tour="results"]')!
    expect(rail.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('moves focus to the name box of the page that opens, both ways, and Back returns to the map', async () => {
    renderSearch()
    await screen.findByTestId('maplibre-canvas')
    fireEvent.click(screen.getByRole('button', { name: 'Back to directory' }))
    const show = await screen.findByRole('button', { name: 'Show map' })
    await waitFor(() => expect(document.activeElement?.tagName).toBe('INPUT'))
    expect(document.activeElement?.closest('.mx')).toBeNull()
    fireEvent.click(show)
    await screen.findByTestId('maplibre-canvas')
    await waitFor(() => expect(document.activeElement?.closest('.mx')).not.toBeNull())
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('moves focus there also when the page being left changes before the other opens', async () => {
    renderSearch()
    await screen.findByTestId('maplibre-canvas')
    const back = screen.getByRole('button', { name: 'Back to directory' })
    const box = document.querySelector<HTMLInputElement>('.mx-search input')!
    act(() => {
      fireEvent.click(back)
      fireEvent.change(box, { target: { value: 'a' } })
    })
    await screen.findByRole('button', { name: 'Show map' })
    await waitFor(() => expect(document.activeElement?.tagName).toBe('INPUT'), { timeout: 1500 })
    expect(document.activeElement?.closest('.mx')).toBeNull()
  })

  it('restores the map query on browser Back after a plan is cleared in the directory', async () => {
    renderSearch('/?locations=town%3A5507953000&insurances=3#within=2')
    await waitFor(() => expect(countLine()).toBe('8 offices, 7 confirmed for Northfield Health Plan'))
    fireEvent.click(screen.getByRole('button', { name: 'Back to directory' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Clear Insurance' }))
    await waitFor(() => expect(listCall().insurances).toBeUndefined())
    fireEvent.click(screen.getByRole('button', { name: 'Browser back' }))
    await screen.findByRole('button', { name: 'Remove Northfield Health Plan' })
    await waitFor(() => expect(countLine()).toBe('8 offices, 7 confirmed for Northfield Health Plan'))
    expect(screen.getByRole('button', { name: 'Remove Within 2 mi' })).toBeVisible()
  })

  it('with a distance set, measures from the town and lists every town\'s offices within it', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology')
    await waitFor(() => expect(countLine()).toMatch(/^\d+ offices?$/))
    const inTown = document.querySelectorAll('[data-row]').length
    expect(listCall().locations).toEqual(['town:5507953000'])
    cleanup()
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=25')
    await waitFor(() => expect(document.querySelectorAll('[data-row]').length).toBeGreaterThan(inTown))
    // The list and the pins look in every town; the one other read finds the town's center.
    expect(listCall().locations).toBeUndefined()
    expect(pointsCall()[0].locations).toBeUndefined()
    expect(document.querySelector('.mx-distance')).toHaveTextContent(/^Straight-line miles from .* center$/)
    const miles = [...document.querySelectorAll('[data-row] .mx-dist:not(.mx-off)')].map(el => parseFloat(el.textContent!))
    expect(Math.max(...miles)).toBeLessThanOrEqual(25)
    // The town stays a chip; taking the distance away makes it a filter again.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Within 25 mi' }))
    await waitFor(() => expect(listCall().locations).toEqual(['town:5507953000']))
    await waitFor(() => expect(document.querySelectorAll('[data-row]')).toHaveLength(inTown))
  })

  it('exports the offices the page lists, in its order, with a distance and without', async () => {
    for (const hash of ['#within=5', '']) {
      const files: Blob[] = []
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { files.push(b); return 'blob:file' }, revokeObjectURL: () => {} }))
      renderSearch('/?locations=town%3A5507953000&specialty=Cardiology&insurances=3' + hash)
      await waitFor(() => expect(countLine()).toMatch(/^[1-9]\d* offices?/))
      await waitFor(() => expect(palette.current.actions).toHaveLength(1))
      const listed = [...document.querySelectorAll('[data-row] .mx-identity b')].map(el => el.textContent)
      const answers = [...document.querySelectorAll('[data-row] .mx-plans')].map(el => el.textContent!.split(': ')[1])
      palette.current.actions![0].run()
      await waitFor(() => expect(files).toHaveLength(1))
      const text = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(files[0]) })
      const lines = text.replace(/^\uFEFF/, '').split('\n').slice(1).map((line) => line.slice(1, -1).split('","'))
      expect(lines.map((l) => l[0])).toEqual(listed)
      expect(lines.map((l) => l[7])).toEqual(answers)
      cleanup()
    }
  })

  it('counts what the town alone lists for taking the distance away, and offers nothing when that is none', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=1')
    fireEvent.click(await screen.findByText('Move to the ocean'))
    const remove = await screen.findByRole('button', { name: /^Remove Within 1 mi · / })
    const offered = remove.textContent!.split(' · ')[1]
    fireEvent.click(remove)
    await waitFor(() => expect(listCall().locations).toEqual(['town:5507953000']))
    await waitFor(() => expect(countLine()).toBe(offered))
    expect(document.querySelectorAll('[data-row]')).toHaveLength(parseInt(offered))
    cleanup()
    // Another town has this specialty; the picked one has none, near or in it.
    api.listOffices.mockImplementation(async (f: OfficeFilters) => f.locations ? { rows: [], total: 0 } : fixtureApi.listOffices!(f))
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=1')
    fireEvent.click(await screen.findByText('Move to the ocean'))
    await waitFor(() => expect(countLine()).toBe('0 offices'))
    await waitFor(() => expect(api.listOffices.mock.calls.some(([f]) => f.limit === 1 && f.locations)).toBe(true))
    expect(screen.queryByRole('button', { name: /^Remove Within 1 mi · / })).toBeNull()
  })

  it('says the distance is from the point the person set, once it is moved', async () => {
    api.listPlaces.mockImplementationOnce((...a: unknown[]) => (fixtureApi.listPlaces as (...a: unknown[]) => Promise<never>)(...a))
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=25')
    await waitFor(() => expect(header.say?.words).toMatch(/^Cardiology within 25 miles of Milwaukee,/))
    fireEvent.click(await screen.findByText('Move to Eugene'))
    await waitFor(() => expect(header.say?.words).toMatch(/^Cardiology within 25 miles of the point you set,/))
    expect(header.say?.count?.n).toBe(document.querySelectorAll('[data-row]').length)
  })

  it('lists the town alone, and says so, when the offices’ points do not load', async () => {
    api.listPlaces.mockImplementationOnce((...a: unknown[]) => (fixtureApi.listPlaces as (...a: unknown[]) => Promise<never>)(...a))
    api.listOfficePoints.mockImplementation((f: OfficeFilters) => f.locations ? fixtureApi.listOfficePoints!(f) : Promise.reject(new Error('down')))
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=25')
    expect(await screen.findByText(/^Only offices in Milwaukee are listed, not every office within 25 mi\.$/)).toBeInTheDocument()
    expect(listCall().locations).toEqual(['town:5507953000'])
    expect(screen.queryByText(/^Not listed:/)).toBeNull()
  })

  it('keeps focus on a filter when removing the town takes the distance with it', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=25', true)
    await screen.findByRole('button', { name: 'Remove Within 25 mi' })
    const town = document.querySelectorAll<HTMLElement>('.mx-chip')[1]
    town.focus()
    fireEvent.click(town)
    await waitFor(() => expect(town).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Remove Within 25 mi' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Cardiology' })).toHaveFocus()
  })

  it('never shows a list the server cut short: only the town is listed then, and the page says so', async () => {
    api.listOffices.mockImplementation(async (f: OfficeFilters) => {
      const page = await fixtureApi.listOffices!(f)
      return f.locations ? page : { ...page, total: page.rows.length + 1 }
    })
    const seen: string[] = []
    const watch = new MutationObserver(() => seen.push(countLine()))
    watch.observe(document.body, { subtree: true, childList: true, characterData: true })
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=25')
    await screen.findByText(/^Too many offices match to list every town/)
    watch.disconnect()
    expect(listCall().locations).toEqual(['town:5507953000'])
    const towns = [...document.querySelectorAll('[data-row]')].length
    expect(countLine()).toBe(towns + ' offices')
    // The whole country's offices were never counted on the way.
    expect(seen.filter(s => /^\d/.test(s)).every(s => s === countLine())).toBe(true)
    expect(screen.getByRole('button', { name: 'Remove Within 25 mi' })).toBeVisible()
  })

  it.each([['with offices listed', '/?specialty=Cardiology'], ['with none', '/?specialty=Absent']])('offers to add an office under the map’s list, %s', async (_, path) => {
    renderSearch(path)
    await screen.findByTestId('maplibre-canvas')
    await waitFor(() => expect(countLine()).toMatch(path.includes('Absent') ? /^0 offices/ : /^[1-9]/))
    fireEvent.click(screen.getByRole('button', { name: 'Add an office' }))
    expect(screen.getByRole('dialog', { name: 'Add an office' })).toBeInTheDocument()
  })

  it('offers one counted removal when a combination has no results', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Absent')
    const remove = await screen.findByRole('button', { name: 'Remove Absent · 34 offices' })
    fireEvent.click(remove)
    await waitFor(() => expect(countLine()).toBe('34 offices'))
    expect(document.querySelectorAll('[data-row]')).toHaveLength(34)
  })

  it('offers the all-office removal count when intake is off', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Absent')
    fireEvent.click(await screen.findByRole('button', { name: /^Taking new patients/, pressed: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Absent · 40 offices' }))
    await waitFor(() => expect(countLine()).toBe('40 offices'))
    expect(document.querySelectorAll('[data-row]')).toHaveLength(40)
  })

  it('shares intake and its default with the directory and keeps identifiers only within the search', async () => {
    renderSearch('/?locations=town%3A5507953000&insurances=3')
    await waitFor(() => expect(countLine()).toBe('25 offices, 19 confirmed for Northfield Health Plan'))
    expect(listCall()).toMatchObject({ new_patients: true, show_unknown: true })
    const labels = () => Array.from(document.querySelectorAll('[data-row] .mx-letter'), el => el.textContent)
    await waitFor(() => expect(labels()[0]).toBe('A'))
    const first = document.querySelector('[data-row]')!.getAttribute('data-row')
    const taking = (pressed: boolean) => screen.getByRole('button', { name: /^Taking new patients/, pressed })
    expect(taking(true)).toHaveTextContent('or not recorded')
    fireEvent.click(taking(true))
    await waitFor(() => expect(countLine()).toBe('31 offices, 24 confirmed for Northfield Health Plan'))
    expect(document.querySelector('[data-row="' + first + '"] .mx-letter')).toHaveTextContent('A')
    // Past Z an office has no letter: never a numeral.
    expect(labels()).toContain('Z')
    expect(labels().some(l => /\d/.test(l ?? ''))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to directory' }))
    await screen.findByRole('button', { name: 'Show map' })
    expect(taking(false)).toBeVisible()
    expect(listCall().new_patients).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Show map' }))
    await waitFor(() => expect(countLine()).toBe('31 offices, 24 confirmed for Northfield Health Plan'))
    const remove = screen.getByRole('button', { name: 'Remove Northfield Health Plan' })
    expect(remove.querySelectorAll('svg')).toHaveLength(1)
    fireEvent.click(remove)
    await waitFor(() => expect(countLine()).toBe('40 offices'))
    await waitFor(() => expect(labels().slice(0, 3)).toEqual(['A', 'B', 'C']))
    expect(labels().slice(-1)).toEqual([''])
    expect(screen.getByRole('region', { name: 'Map showing 40 offices' })).toBeVisible()
  })

  it('uses the directory intake menu for confirmed offices only and restores it on Clear all', async () => {
    renderSearch('/?locations=town%3A5507953000&insurances=3')
    await waitFor(() => expect(countLine()).toBe('25 offices, 19 confirmed for Northfield Health Plan'))
    fireEvent.click(screen.getByRole('button', { name: 'Which offices count as taking' }))
    fireEvent.click(screen.getByRole('button', { name: /^Taking\s*Only offices recorded/ }))
    // Confirmed only also excludes offices where the selected plan is unrecorded.
    await waitFor(() => expect(countLine()).toBe('15 offices, all confirmed for Northfield Health Plan'))
    expect(pointsCall()[0]).toMatchObject({ new_patients: true, show_unknown: false })
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    await waitFor(() => expect(countLine()).toBe('Find an office'))
    fireEvent.click(screen.getByRole('button', { name: 'Show results' }))
    expect(screen.getByRole('button', { name: /^Taking new patients/, pressed: true })).toBeVisible()
  })

  it('sends the pins request with the list’s own filters, less the page', async () => {
    renderSearch()
    await waitFor(() => expect(api.listOfficePoints).toHaveBeenCalled())
    await waitFor(() => expect(api.listOffices).toHaveBeenCalled())
    expect(pointsCall()[0]).toEqual(withoutOrder(listCall()))
    expect(listCall().limit).toBeDefined()
  })

  it('a filter change sends both again with the same filters, and aborts the older pins request', async () => {
    renderSearch()
    await waitFor(() => expect(api.listOfficePoints).toHaveBeenCalledTimes(1))
    const older = pointsCall(0)[1].signal
    fireEvent.click(await screen.findByRole('button', { name: 'Filters' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Spanish spoken/, pressed: false }))
    await waitFor(() => expect(api.listOfficePoints).toHaveBeenCalledTimes(2))
    expect(older.aborted).toBe(true)
    expect(pointsCall()[0].spanish).toBe(true)
    await waitFor(() => expect(listCall().spanish).toBe(true))
    expect(pointsCall()[0]).toEqual(withoutOrder(listCall()))
  })

  it('keeps the list’s count, which equals the pins’ total; the unplaced offices are counted beside it', async () => {
    renderSearch()
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    const withMap = countLine()
    const answer = await api.listOfficePoints.mock.results[0].value as { total: number; points: unknown[]; unplaced: number }
    expect(withMap).toContain(`${answer.total} offices`)
    expect(answer.unplaced).toBeGreaterThan(0)
    expect(await screen.findByText(`, ${answer.unplaced} not on the map`)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: `Map showing ${answer.points.length} offices` })).toBeInTheDocument()
    cleanup()
    profileRef.current = { ...PERSON, map_view: false }
    renderSearch()
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    // The regular directory starts with its intake filter on.
    expect(countLine()).toMatch(/offices/)
  })
})

describe('everyone else keeps the page without the map: no map code, no extra request', () => {
  async function expectNoMap() {
    renderSearch()
    await waitFor(() => expect(api.listOffices).toHaveBeenCalled())
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    expect(screen.queryByRole('region', { name: /^Map showing/ })).toBeNull()
    expect(document.querySelector('[data-map-stage]')).toBeNull()
    expect(api.listOfficePoints).not.toHaveBeenCalled()
    expect(panel.imported).toBe(0)
    expect(engine.loads).toBe(0)
  }

  it('an organization with the map off', async () => {
    profileRef.current = { ...PERSON, map_view: false }
    await expectNoMap()
  })

  it('an API that sends no map switch', async () => {
    const { map_view: _dropped, ...older } = PERSON
    void _dropped
    profileRef.current = older
    await expectNoMap()
  })
})

describe('the pins answer the same query as the list', () => {
  const box = () => screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })

  it('when no office is named so and the list falls back to the doctors, the pins ask the doctors too', { timeout: 15000 }, async () => {
    // No office or practice is named "Fendravet"; the people linked to offices are (a stand-in answer).
    api.listOffices.mockImplementation((f: OfficeFilters) =>
      f.name && f.search_field === 'provider_name'
        ? Promise.resolve({ rows: [], total: 0 })
        : fixtureApi.listOffices!({ ...f, name: undefined, search_field: undefined }))
    api.listOfficePoints.mockImplementation((f: OfficeFilters) =>
      f.name && f.search_field === 'provider_name'
        ? Promise.resolve({ points: [], total: 0, unplaced: 0 })
        : fixtureApi.listOfficePoints!({ ...f, name: undefined, search_field: undefined }))
    renderSearch('/?specialty=Cardiology')
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    fireEvent.change(box(), { target: { value: 'Fendravet' } })
    expect(await screen.findByText(/No office or practice is named “Fendravet”/)).toBeInTheDocument()
    // The list answered with search_field=person; the pins must ask the same.
    expect(listCall()).toMatchObject({ name: 'Fendravet', search_field: 'person' })
    await waitFor(() => expect(pointsCall()[0]).toEqual(withoutOrder(listCall())))
    const answer = await api.listOfficePoints.mock.results.at(-1)!.value as { total: number; points: unknown[] }
    expect(answer.total).toBeGreaterThan(0)
    expect(countLine()).toContain(`${answer.total} offices`)
    expect(await screen.findByRole('region', { name: `Map showing ${answer.points.length} offices` })).toBeInTheDocument()
  })
})

describe('where no map can be drawn, the ordinary directory opens', () => {
  it('with no tile address: the directory, with no map page, no map button and no map request', async () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    renderSearch()
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    expect(document.querySelector('[data-map-stage]')).toBeNull()
    expect(screen.queryByText('The map isn’t available right now.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show map' })).toBeNull()
    expect(api.listOfficePoints).not.toHaveBeenCalled()
    expect(panel.imported).toBe(0)
    expect(engine.loads).toBe(0)
  })

  it('without WebGL: the directory, with no map page, no map button and no map request', async () => {
    gl.ok = false
    renderSearch()
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    expect(document.querySelector('[data-map-stage]')).toBeNull()
    expect(screen.queryByText('This browser can’t draw the map.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show map' })).toBeNull()
    expect(api.listOfficePoints).not.toHaveBeenCalled()
    expect(engine.loads).toBe(0)
  })
})

describe('the full map page', () => {
  const box = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Search by specialty, place or plan' })
  const address = () => screen.getByTestId('address').textContent
  beforeEach(() => {
    api.listPlaces.mockImplementation((...a: unknown[]) => (fixtureApi.listPlaces as (...a: unknown[]) => Promise<never>)(...a))
    api.listSpecialties.mockImplementation(() => fixtureApi.listSpecialties!() as Promise<never>)
  })

  it('keeps the town, its distance and every plan picked when a specialty is typed', async () => {
    renderSearch('/?locations=town%3A5507953000&insurances=3,5#within=10', true)
    const plan = insurancePlans.find((p) => p.id === 3)!.name
    await waitFor(() => expect(box().value).toBe(`within 10 miles of Milwaukee who takes ${plan}`))
    fireEvent.change(box(), { target: { value: `cardiologist who takes ${plan}` } })
    await waitFor(() => expect(address()).toBe('?specialty=Cardiology&locations=town:5507953000&insurances=3,5#within=10'))
    expect(screen.getByText('Still within 10 miles of Milwaukee.')).toBeVisible()
    fireEvent.change(box(), { target: { value: '' } })
    await waitFor(() => expect(address()).toBe(''))
  })

  it('sets the children and Spanish filters from words, and lets them go again', async () => {
    renderSearch('/?locations=town%3A5507953000', true)
    await waitFor(() => expect(box().value).toBe('in Milwaukee'))
    fireEvent.change(box(), { target: { value: 'pediatric cardiologist who speaks Spanish' } })
    await waitFor(() => expect(listCall()).toMatchObject({ specialty: 'Cardiology', spanish: true, age_from_months: 0, age_under_months: 216 }))
    fireEvent.change(box(), { target: { value: 'cardiologist' } })
    await waitFor(() => expect(listCall().spanish).toBeUndefined())
    expect(listCall().age_under_months).toBeUndefined()
  })

  it('opens an office picked by name on its own town, which its text alone names', async () => {
    const all = await fixtureApi.listOffices!({ limit: 1000 })
    const office = all.rows.find((o) => !o.town && o.location === 'Milwaukee, WI')!
    renderSearch('/', true)
    await waitFor(() => expect(api.listPlaces).toHaveBeenCalled())
    fireEvent.focus(box())
    fireEvent.change(box(), { target: { value: office.provider_name } })
    fireEvent.click(await screen.findByRole('option', { name: new RegExp('^' + office.provider_name) }))
    await waitFor(() => expect(address()).toBe('?locations=town:5507953000#card=' + office.id))
    expect(box().value).toBe('in Milwaukee')
  })

  it('counts only the offices taking new patients for a removal when only those are listed', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Absent#taking=1', true)
    const remove = await screen.findByRole('button', { name: /^Remove Absent · / })
    const offered = parseInt(remove.textContent!.split(' · ')[1])
    fireEvent.click(remove)
    await waitFor(() => expect(document.querySelectorAll('[data-row]')).toHaveLength(offered))
  })

  it('says no office matches in a place, not that it has none, when anything else is asked for', async () => {
    setZipsForTests('5', { 53202: [43.04, -87.9] })
    renderSearch('/?locations=zip%3A53202&specialty=Absent', true)
    expect(await screen.findByText(/^No sample offices match in /)).toBeInTheDocument()
  })

  it('says under the box that the distance is from the point the person set, once it is moved', async () => {
    renderSearch('/?locations=town%3A5507953000&specialty=Cardiology#within=10', true)
    fireEvent.click(await screen.findByText('Move to Eugene'))
    fireEvent.change(box(), { target: { value: 'neurologist' } })
    expect(await screen.findByText('Still within 10 miles of the point you set.')).toBeVisible()
  })

  it('opens an office picked by name whose town the place names do not hold', async () => {
    renderSearch('/?locations=town%3A5507953000', true)
    await waitFor(() => expect(box().value).toBe('in Milwaukee'))
    fireEvent.focus(box())
    fireEvent.change(box(), { target: { value: 'Kestrow Regional Breast Health' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    const card = await screen.findByRole('region', { name: 'Office details' })
    await waitFor(() => expect(card).toHaveTextContent('Kestrow Regional Breast Health'))
  })
})

describe.each([['the directory', false], ['the map', true]])('everyday words in the name box, on %s', (_view, map_view) => {
  const nameBox = () => document.querySelector<HTMLInputElement>('.ff-name-in')!
  const line = () => document.querySelector('.ff-offer')!
  const type = (value: string) => fireEvent.change(nameBox(), { target: { value } })
  const enter = () => fireEvent.keyDown(nameBox(), { key: 'Enter' })
  /** Offices by the name typed: none for these words, unless `named` says how many the first one finds. */
  const names = (named = 0) => api.listOffices.mockImplementation(async (f: OfficeFilters) => {
    const page = await fixtureApi.listOffices!({ ...f, name: undefined, search_field: undefined, specialty: 'Cardiology' })
    return !f.name ? page : f.search_field === 'person' || !named ? { rows: [], total: 0 } : { rows: page.rows.slice(0, named), total: named }
  })
  beforeEach(() => {
    profileRef.current = { ...PERSON, map_view }
    api.listSpecialties.mockResolvedValue([{ value: 'Cardiology', count: 12 }, { value: 'Nephrology', count: 3 }])
    names()
  })
  afterEach(() => { api.listSpecialties.mockResolvedValue([{ value: 'Cardiology', count: 12 }]) })

  it('offers the filters under the box and where nothing matched, and a press fills them', async () => {
    renderSearch('/?insurances=3')
    await waitFor(() => expect(countLine()).toMatch(/^[1-9]/))
    type('kidney doctor')
    await waitFor(() => expect(line()).toHaveTextContent('Show Nephrology offices'))
    expect(line()).toHaveAttribute('role', 'status')
    expect(nameBox()).toHaveAccessibleDescription('Show Nephrology offices')
    // The names are searched as typed, and the message that finds none has the same offer.
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Show Nephrology offices' })).toHaveLength(2))
    expect(api.listOffices.mock.calls.some(([f]) => f.name === 'kidney doctor' && !f.specialty)).toBe(true)
    const [, inMessage] = screen.getAllByRole('button', { name: 'Show Nephrology offices' })
    expect(inMessage.closest('.cr-empty, .mx-empty')).not.toBeNull()
    api.listOffices.mockClear()
    fireEvent.click(inMessage)
    await waitFor(() => expect(countLine()).toMatch(/^[1-9]/))
    expect(nameBox()).toHaveValue('')
    expect(nameBox()).toHaveFocus()
    expect(line()).toBeEmptyDOMElement()
    // The page's own filters hold it, beside the plan already picked; the old words are never searched with it.
    expect(api.listOffices.mock.calls.some(([f]) => f.name)).toBe(false)
    expect(listCall()).toMatchObject({ specialty: 'Nephrology', insurances: ['Northfield Health Plan'] })
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent('specialty=Nephrology&insurances=3'))
  })

  it('keeps the offices a name finds: the line is only an offer, and Enter changes nothing', async () => {
    names(2)
    renderSearch('/')
    type('kidney')
    await waitFor(() => expect(countLine()).toMatch(/^2 offices/))
    expect(line()).toHaveTextContent('Show Nephrology offices')
    expect(screen.getAllByRole('button', { name: 'Show Nephrology offices' })).toHaveLength(1)
    enter()
    await act(() => new Promise((r) => setTimeout(r, 400)))
    expect(nameBox()).toHaveValue('kidney')
    expect(countLine()).toMatch(/^2 offices/)
    expect(listCall().specialty).toBeUndefined()
  })

  it('Enter fills the filters where no office has the name, also when it is pressed before the answer', async () => {
    renderSearch('/')
    type('kidney doctor')
    enter()
    expect(nameBox()).toHaveValue('kidney doctor')
    await waitFor(() => expect(nameBox()).toHaveValue(''))
    await waitFor(() => expect(listCall()).toMatchObject({ specialty: 'Nephrology', name: undefined }))
    type('heart doctor')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Show Cardiology offices' })).toHaveLength(2))
    enter()
    await waitFor(() => expect(listCall()).toMatchObject({ specialty: 'Cardiology', name: undefined }))
  })

  it('forgets an Enter once the typing goes on', async () => {
    renderSearch('/')
    type('kidney')
    enter()
    type('kidney doctor')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Show Nephrology offices' })).toHaveLength(2))
    await act(() => new Promise((r) => setTimeout(r, 100)))
    expect(nameBox()).toHaveValue('kidney doctor')
  })

  it('reads only names: not the shared notes, and never a patient’s details', async () => {
    renderSearch('/')
    type('kidney doctor')
    await waitFor(() => expect(line()).toHaveTextContent('Show Nephrology offices'))
    type('kidney doctor DOB 01/02/1980')
    await waitFor(() => expect(line()).toBeEmptyDOMElement())
    type('kidney doctor')
    await waitFor(() => expect(line()).toHaveTextContent('Show Nephrology offices'))
    fireEvent.click(screen.getByRole('button', { name: 'Search by: Name' }))
    fireEvent.click(screen.getByRole('button', { name: 'Shared notes' }))
    expect(line()).toBeEmptyDOMElement()
  })

  it('offers “taking new patients” alone only where that lists offices', async () => {
    renderSearch('/')
    type('taking new patients')
    await waitFor(() => expect(listCall().name).toBe('taking new patients'))
    await waitFor(() => expect(countLine()).toMatch(/^0 offices/))
    if (!map_view) return expect(line()).toBeEmptyDOMElement()
    enter()
    await waitFor(() => expect(countLine()).toMatch(/^[1-9]/))
    expect(listCall()).toMatchObject({ name: undefined, new_patients: true, show_unknown: false })
  })
})

describe('the map’s code loads beside the first list request', () => {
  it('asks for the panel and the map engine together while the list request is still out', async () => {
    api.listOffices.mockImplementation(() => new Promise(() => {}))
    renderSearch()
    await waitFor(() => expect(api.listOffices).toHaveBeenCalled())
    await waitFor(() => expect(panel.imported).toBe(1))
    await waitFor(() => expect(engine.loads).toBe(1))
    // The list has not answered: nothing waited on it.
    expect(countLine()).not.toMatch(/\d/)
  })

  it('loads nothing of the map for an organization with the map off', async () => {
    profileRef.current = { ...PERSON, map_view: false }
    renderSearch()
    await waitFor(() => expect(countLine()).toMatch(/\d/))
    expect(panel.imported).toBe(0)
    expect(engine.loads).toBe(0)
  })
})
