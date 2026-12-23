import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { offices } from '../dev/fixtureData'
import type { Office } from '../lib/types'
import type { MapPanelProps } from './MapPanel'
import Page from './MapDirectory'
import { useListing } from './useListing'
import { CAPPED_RINGS, MIDDLE_NOTE, WIDE_NOTE, cappedLine } from './words'
import { candidates } from './directory'
import { boundsOf, frame } from './view'

vi.mock('./webgl', () => ({ webglSupported: () => true }))
vi.mock('../lib/SettingsProvider', () => ({ useSettings: () => ({ theme: 'light', update: vi.fn() }) }))
vi.mock('./engine', () => ({ loadMapEngine: async () => ({}) }))
vi.mock('./MapPanel', () => ({
  default: ({ scene }: MapPanelProps) => scene && <>
    <button onClick={() => scene.onRadius(1)}>Within 1 mi</button>
    <button onClick={() => scene.onArea([[-1, -.01], [1, .01]])}>Map area</button>
    <button onPointerMove={() => scene.onMove({ lat: .04, lon: 0 }, true)}
      onPointerUp={() => scene.onMove({ lat: .04, lon: 0 }, false)}>Origin</button>
    <button onClick={e => scene.onOpen(scene.rows.slice(0, 2), e.currentTarget)}>Two suites</button>
    <button onClick={() => scene.onBadged?.(new Set([scene.rows[0].office.id]))}>Badge only the first</button>
    <output data-testid="hot">{String(scene.hot)}</output>
  </>,
}))

const center = { lat: 0, lon: 0 }
const list = offices.slice(0, 3).map((office, i) => ({
  ...office, location: 'Town', provider_name: ['C', 'B', 'A'][i] + ' ' + office.provider_name,
}))
const points = list.map((office, i) => ({
  id: office.id, lon: 0, lat: [.005, .0146, .04][i], townCenter: center,
  address: i === 2 ? 'Other building' : 'One building, Suite ' + (i + 1),
}))
const model = {
  theme: 'light' as const, onExit: vi.fn(), onClear: vi.fn(), onBrowse: vi.fn(), intakeToggle: null, summary: null,
  chips: [], filters: null, search: null, notice: null, pagination: null, town: 'Town',
  session: 'one', active: true, pending: false,
  offices: list, total: 3, pins: { points, unplaced: 0, total: 3, key: 'one', status: 'ready' as const },
}

/** The map page with its list, joined as the results page joins them. */
function MapDirectory(props: Omit<Parameters<typeof Page>[0], 'listing'>) {
  return <Page {...props} listing={useListing({ ...props, on: true })} />
}

beforeEach(() => vi.stubEnv('VITE_MAP_TILES_URL', '/map/sample.pmtiles'))
afterEach(() => { cleanup(); vi.unstubAllEnvs() })

async function mount() {
  render(<MemoryRouter><MapDirectory {...model} /></MemoryRouter>)
  await screen.findByText('Origin')
}

function Back() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>Browser back</button>
}

const rows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-row]'))
const ids = () => rows().map(row => Number(row.dataset.row))
const letters = () => Object.fromEntries(rows().map(row => [row.dataset.row, row.querySelector('.mx-letter')!.textContent]))

function Where() {
  const location = useLocation()
  return <output data-testid="where">{location.hash}</output>
}

describe('the open card', () => {
  const card = () => screen.getByRole('region', { name: 'Office details' })
  async function openCard(change: Partial<typeof list[0]>, props = {}) {
    const office = { ...list[0], ...change }
    render(<MemoryRouter><MapDirectory {...model} {...props} offices={[office]} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(office.provider_name) }))
  }

  it('adds the ages and Spanish the directory knows, and a way to suggest a change', async () => {
    await openCard({ ages_text: 'Adults 18 and over', spanish: 'accepted' }, { maySuggest: true })
    expect(within(card()).getByText('Ages').parentElement).toHaveTextContent('AgesAdults 18 and over')
    expect(within(card()).getByText('Spanish').parentElement).toHaveTextContent('SpanishSpoken')
    expect(within(card()).getByRole('link', { name: 'Suggest a change' })).toHaveAttribute('href', '/offices/' + list[0].id + '#change')
  })

  it('gives an answer it does not have no line, and a reader no link', async () => {
    await openCard({ ages_text: 'Ages not recorded', spanish: 'unknown' })
    expect(within(card()).queryByText('Ages')).toBeNull()
    expect(within(card()).queryByText('Spanish')).toBeNull()
    expect(within(card()).queryByRole('link', { name: 'Suggest a change' })).toBeNull()
  })

  it('copies the fax number as it is shown', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await openCard({ fax: '(414) 555-0106' })
    expect(card()).toHaveTextContent('414-555-0106')
    fireEvent.click(within(card()).getByRole('button', { name: 'Copy fax' }))
    expect(writeText).toHaveBeenCalledWith('414-555-0106')
    await screen.findByText('Copied')
    vi.unstubAllGlobals()
  })
})

describe('the keyboard (rule 17)', () => {
  it('reaches the results in one stop; arrows move through the rows, light the marker, and Enter opens the card', async () => {
    await mount()
    const buttons = () => rows().map(row => row.querySelector<HTMLButtonElement>('.mx-name button')!)
    // One tab stop for the list: the first row's name. Nothing else in a row is reached by Tab.
    expect(buttons().map(b => b.tabIndex)).toEqual([0, -1, -1])
    for (const link of document.querySelectorAll('.mx-rows a')) expect((link as HTMLElement).tabIndex).toBe(-1)
    buttons()[0].focus()
    fireEvent.keyDown(buttons()[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(buttons()[1])
    expect(buttons().map(b => b.tabIndex)).toEqual([-1, 0, -1])
    expect(rows()[1]).toHaveClass('mx-hot')
    expect(screen.getByTestId('hot')).toHaveTextContent(String(list[1].id))
    fireEvent.keyDown(buttons()[1], { key: 'End' })
    expect(document.activeElement).toBe(buttons()[2])
    fireEvent.keyDown(buttons()[2], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(buttons()[2])
    fireEvent.keyDown(buttons()[2], { key: 'Home' })
    expect(document.activeElement).toBe(buttons()[0])
    // Enter on a focused button is a click: it opens the card.
    fireEvent.click(document.activeElement!)
    expect(screen.getByRole('heading', { name: list[0].provider_name })).toBeVisible()
  })

  it('reads an office out whole, and says how the list is moved through', async () => {
    const office = { ...list[0], specialty: 'Cardiology', new_patients: 'accepted' as const, insurance: { Medicaid: 'unknown' as const } }
    render(<MemoryRouter><MapDirectory {...model} offices={[office, list[1]]} plans={['Medicaid']} /></MemoryRouter>)
    await screen.findByText('Origin')
    expect(rows()[0].querySelector('.mx-name button')).toHaveAccessibleName(
      `A, ${office.provider_name}, Cardiology, 0.3 miles, Taking new patients, Medicaid: Not sure`)
    expect(screen.getByRole('group', { name: 'Offices' })).toHaveAccessibleDescription('Up and down arrows move through the list.')
  })

  it('keeps focus when a filter is removed: on the next one, else in the search box', async () => {
    function Page() {
      const [keys, setKeys] = useState(['specialty:Cardiology', 'location:town', 'insurance:Medicaid'])
      return <MapDirectory {...model} search={<input aria-label="Search" />}
        chips={keys.map(key => ({ key, label: key, onRemove: () => setKeys(keys.filter(k => k !== key)) }))} />
    }
    render(<MemoryRouter><Page /></MemoryRouter>)
    await screen.findByText('Origin')
    const remove = (name: string) => { const chip = screen.getByRole('button', { name: 'Remove ' + name }); chip.focus(); fireEvent.click(chip) }
    remove('location:town')
    expect(screen.getByRole('button', { name: 'Remove insurance:Medicaid' })).toHaveFocus()
    remove('insurance:Medicaid')
    expect(screen.getByRole('button', { name: 'Remove specialty:Cardiology' })).toHaveFocus()
    remove('specialty:Cardiology')
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus()
  })

  it('puts the map\'s controls next after the results, with the skip button kept', async () => {
    await mount()
    const tabbable = [...document.querySelectorAll<HTMLElement>('.mx button, .mx a, .mx select, .mx input')]
      .filter(el => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled)
    const list = tabbable.indexOf(rows()[0].querySelector('.mx-name button')!)
    expect(tabbable[list + 1].closest('.mapx-map')).not.toBeNull()
    expect(screen.getByText('Skip to map controls')).toBeInTheDocument()
  })
})

describe('directory interactions', () => {
  it('opening a card is a step Back undoes; the ring and the card are in the address', async () => {
    render(<MemoryRouter initialEntries={['/?specialty=X']}><MapDirectory {...model} /><Where /><Back /></MemoryRouter>)
    await screen.findByText('Origin')
    fireEvent.click(screen.getByText('Within 1 mi'))
    expect(screen.getByTestId('where')).toHaveTextContent('#within=1')
    fireEvent.click(within(rows()[0]).getByRole('button'))
    expect(screen.getByTestId('where')).toHaveTextContent('#within=1&card=' + list[0].id)
    expect(screen.getByRole('heading', { name: list[0].provider_name })).toBeVisible()
    fireEvent.click(screen.getByText('Browser back'))
    await waitFor(() => expect(screen.queryByRole('heading', { name: list[0].provider_name })).toBeNull())
    expect(screen.getByTestId('where')).toHaveTextContent(/^#within=1$/)
    expect(rows()).toHaveLength(1)
  })

  it('the browser\'s Back closes a card and returns focus to what opened it', async () => {
    render(<MemoryRouter initialEntries={['/?specialty=X']}><MapDirectory {...model} /><Back /></MemoryRouter>)
    await screen.findByText('Origin')
    const opener = within(rows()[1]).getByRole('button')
    opener.focus()
    fireEvent.click(opener)
    expect(screen.getByText('Results')).toHaveFocus()
    // Back from the keyboard: focus is still in the card when it closes.
    fireEvent.click(screen.getByText('Browser back'))
    await waitFor(() => expect(screen.queryByRole('heading', { name: list[1].provider_name })).toBeNull())
    expect(within(rows()[1]).getByRole('button')).toHaveFocus()
  })

  it('a reload with a card in the address opens it once its office arrives', async () => {
    render(<MemoryRouter initialEntries={['/#card=' + list[1].id]}><MapDirectory {...model} /></MemoryRouter>)
    await screen.findByText('Origin')
    expect(screen.getByRole('heading', { name: list[1].provider_name })).toBeVisible()
    // Closed from the card itself, with no entry of ours beneath, the address simply loses the card.
    fireEvent.click(screen.getByText('Results'))
    expect(screen.queryByRole('heading', { name: list[1].provider_name })).toBeNull()
  })

  it('a new answer keeps the card of an office it holds, and closes one it does not', async () => {
    const at = (key: string, held: typeof list) => <MemoryRouter initialEntries={['/#card=' + list[1].id]}>
      <MapDirectory {...model} offices={held} pins={{ ...model.pins, key }} /><Where /></MemoryRouter>
    const { rerender } = render(at('one', list))
    await screen.findByText('Origin')
    rerender(at('two', list.slice(1)))
    expect(screen.getByRole('heading', { name: list[1].provider_name })).toBeVisible()
    rerender(at('three', list.slice(0, 1)))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^$/))
  })

  it('keeps letters through a sort, area filter and removal', async () => {
    await mount()
    const initial = letters()
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name' } })
    expect(ids()).toEqual(list.map(o => o.id).reverse())
    expect(letters()).toEqual(initial)
    fireEvent.click(screen.getByText('Map area'))
    expect(ids()).toEqual([list[0].id])
    fireEvent.click(screen.getByLabelText('Remove Map area'))
    expect(letters()).toEqual(initial)
  })

  it('starts a new search at A only when the matching list and points arrive', async () => {
    const page = (session: string, pending: boolean, visible: typeof list) => (
      <MemoryRouter><MapDirectory {...model} session={session} pending={pending} offices={visible} /></MemoryRouter>
    )
    const { rerender } = render(page('one', false, list))
    await screen.findByText('Origin')
    expect(letters()[list[1].id]).toBe('B')
    rerender(page('two', true, list))
    rerender(page('two', false, list.slice(1)))
    expect(letters()[list[1].id]).toBe('A')
    expect(letters()[list[2].id]).toBe('B')
  })

  it('leaves navigation and notices available and skips past results to map controls', async () => {
    render(<MemoryRouter>
      <nav><button>Tickets</button></nav>
      <main>
        <div data-notice-holder><button>Dismiss</button></div>
        <MapDirectory {...model} />
      </main>
    </MemoryRouter>)
    const panel = await screen.findByText('Within 1 mi')
    expect(screen.getByRole('navigation').closest('[inert]')).toBeNull()
    expect(screen.getByText('Dismiss').closest('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Back to directory' })).toHaveTextContent('Back to directory')
    const skip = screen.getByText('Skip to map controls')
    expect(skip.compareDocumentPosition(rows()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(skip)
    expect(panel).toHaveFocus()
  })

  it('pairs each full name and specialty with its fax and phone, including missing numbers', async () => {
    const records = [...list.slice(0, 2), { ...list[2], fax: '', phone: '' }]
    render(<MemoryRouter><MapDirectory {...model} offices={records} /></MemoryRouter>)
    await screen.findByText('Origin')
    rows().forEach((row, i) => {
      const office = records[i]
      expect(row.querySelector('.mx-name button')).toHaveTextContent(office.provider_name)
      expect(row.querySelector('.mx-specialty')).toHaveTextContent(office.specialty)
      const fax = row.querySelector('.mx-fax strong')!.textContent!
      if (office.fax) expect(fax.replace(/\D/g, '')).toBe(office.fax.replace(/\D/g, ''))
      else expect(fax).toBe('Unknown')
      if (office.phone) expect(row.querySelector('.mx-phone a')?.getAttribute('href')).toContain(office.phone.replace(/\D/g, ''))
      else expect(row.querySelector('.mx-phone')).toHaveTextContent('Unknown')
    })
  })

  it('names the town center, the moved point and a midpoint without a town filter', async () => {
    const { rerender } = render(<MemoryRouter><MapDirectory {...model} /></MemoryRouter>)
    const dot = await screen.findByText('Origin')
    expect(document.querySelector('.mx-distance')).toHaveTextContent('Town center')
    fireEvent.pointerUp(dot)
    expect(document.querySelector('.mx-distance')).toHaveTextContent('Custom point')
    rerender(<MemoryRouter><MapDirectory {...model} town="" /></MemoryRouter>)
    expect(document.querySelector('.mx-distance')).toHaveTextContent('Middle of results')
    expect(rows()[0].querySelector('.mx-dist')).toHaveTextContent('0.4 mi')
  })

  it('uses unrounded miles on a ring and restores every office on removal', async () => {
    await mount()
    expect(rows()[1].querySelector('.mx-dist')).toHaveTextContent('1.0 mi')
    fireEvent.click(screen.getByText('Within 1 mi'))
    expect(ids()).toEqual([list[0].id])
    fireEvent.click(screen.getByLabelText('Remove Within 1 mi'))
    expect(rows()).toHaveLength(3)
  })

  it('previews distance while dragging, then reorders and re-deals the letters on release', async () => {
    await mount()
    const initial = ids()
    const origin = screen.getByText('Origin')
    fireEvent.pointerMove(origin)
    expect(rows()[2].querySelector('.mx-dist')).toHaveTextContent('0.0 mi')
    expect(ids()).toEqual(initial)
    fireEvent.pointerUp(origin)
    expect(ids()).toEqual(initial.reverse())
    expect(rows().map(row => row.querySelector('.mx-letter')!.textContent)).toEqual(['A', 'B', 'C'])
  })

  it('shows a row\'s letter only while the map shows it; the rest get a plain dot', async () => {
    await mount()
    fireEvent.click(screen.getByText('Badge only the first'))
    const shown = rows().map(row => row.querySelector('.mx-letter')!)
    expect(shown.map(l => l.textContent)).toEqual(['A', '', ''])
    expect(shown.slice(1).every(l => l.classList.contains('mx-dot'))).toBe(true)
  })

  it('pairs suite numbers with distinct phone and fax details and opens the chosen record', async () => {
    await mount()
    fireEvent.click(screen.getByText('Two suites'))
    const suites = document.querySelectorAll('.mx-sibling')
    expect(suites).toHaveLength(2)
    suites.forEach((suite, i) => {
      expect(suite).toHaveTextContent('Suite ' + (i + 1))
      expect(suite.textContent?.replace(/\D/g, '')).toContain(list[i].fax.replace(/\D/g, ''))
      expect(suite.querySelector('a')?.href).toContain(list[i].phone.replace(/\D/g, ''))
    })
    fireEvent.click(suites[1].querySelector('button')!)
    expect(screen.getByRole('heading', { name: list[1].provider_name })).toBeVisible()
  })

  it('steps in list order and returns focus and scroll on Escape in the fallback', async () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    render(<MemoryRouter><MapDirectory {...model} /></MemoryRouter>)
    const scroller = document.querySelector('.mx-rows')!
    scroller.scrollTop = 110
    const opener = within(rows()[0]).getByRole('button')
    opener.focus()
    fireEvent.click(opener)
    const back = screen.getByText('Results')
    expect(back).toHaveFocus()
    fireEvent.keyDown(back, { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: list[1].provider_name })).toBeVisible()
    fireEvent.keyDown(back, { key: 'Escape' })
    await waitFor(() => expect(opener).toHaveFocus())
    expect(scroller.scrollTop).toBe(110)
  })
})

it('starts distances from the middle of the answer when the points carry no town center', async () => {
  const bare = points.map(({ id, lat, lon, address }) => ({ id, lat, lon, address }))
  render(<MemoryRouter><MapDirectory {...model} town="" pins={{ ...model.pins, points: bare }} /></MemoryRouter>)
  await screen.findByText('Origin')
  expect(document.querySelector('.mx-distance')).toHaveTextContent('Straight-line miles from Middle of results')
  // The middle of 0.005, 0.0146 and 0.04 degrees north is about 0.0199: the nearest office is 0.4 mi off.
  expect(rows()[0].querySelector('.mx-name')).toHaveTextContent('0.4 mi')
  // The first letters follow distance from that point: the nearest office is A.
  expect(rows().map(row => row.querySelector('.mx-letter')!.textContent)).toEqual(['A', 'B', 'C'])
})

it('fits actual results and keeps the last camera for an empty answer even with an origin', () => {
  const { rows } = candidates(list, points, center, new Map())
  const { map, jumpTo } = camera()
  frame(map, { rows, street: false, origin: center })
  expect(jumpTo).toHaveBeenCalledOnce()
  frame(map, { rows: [], street: false, origin: center })
  frame(map, { rows: [], street: false, origin: null }, true)
  expect(jumpTo).toHaveBeenCalledOnce()
})

/** A map that answers the fitted camera, at a zoom between two steps. */
function camera(container: Partial<HTMLElement> = {}) {
  const cameraForBounds = vi.fn(() => ({ center: { lng: 0, lat: 0 }, zoom: 12.37 }))
  const jumpTo = vi.fn(), easeTo = vi.fn()
  const map = { getContainer: () => ({ clientHeight: 500, clientWidth: 750, ...container }), cameraForBounds, jumpTo, easeTo, getZoom: () => 10 } as unknown as Parameters<typeof frame>[0]
  return { map, cameraForBounds, jumpTo, easeTo }
}

it('fits at the true zoom that holds the offices, never rounded out (the map places its own markers)', () => {
  const { rows } = candidates(list, points, center, new Map())
  const { map, jumpTo } = camera()
  frame(map, { rows, street: false, origin: center })
  expect(jumpTo.mock.lastCall![0]).toMatchObject({ zoom: 12.37 })
})

it('keeps the fitted offices clear of the map\'s own controls', () => {
  const { rows } = candidates(list, points, center, new Map())
  const holder = document.createElement('div')
  const box = (left: number, top: number, width: number, height: number) =>
    () => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect
  const container = document.createElement('div')
  container.getBoundingClientRect = box(0, 0, 750, 500)
  holder.append(container)
  for (const [name, b] of [['mx-from', box(14, 14, 217, 40)], ['mx-tools', box(694, 14, 42, 182)], ['mapx-credit', box(580, 470, 160, 20)]] as const) {
    const el = document.createElement('div'); el.className = name; el.getBoundingClientRect = b; holder.append(el)
  }
  const { map, cameraForBounds } = camera({ parentElement: holder, getBoundingClientRect: container.getBoundingClientRect })
  frame(map, { rows, street: false, origin: center })
  const { padding } = (cameraForBounds.mock.lastCall as unknown[])[1] as { padding: { right: number; top: number; bottom: number } }
  // The tools column is 56 px in from the right: a badge's half and a gap more.
  expect(padding.right).toBe(56 + 21)
  expect(padding.top).toBeGreaterThanOrEqual(54 + 21)
  expect(padding.bottom).toBeGreaterThanOrEqual(30 + 21)
})

it('on a short map, gives the offices most of the visible height however much room the controls ask', () => {
  const { rows } = candidates(list, points, center, new Map())
  const holder = document.createElement('div')
  const box = (left: number, top: number, width: number, height: number) =>
    () => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect
  const container = document.createElement('div')
  container.getBoundingClientRect = box(0, 0, 390, 240)
  holder.append(container)
  // The starting point at the top, the switch at the foot: together more than half of 240 px.
  for (const [name, b] of [['mx-from', box(12, 12, 197, 44)], ['mx-scope', box(12, 140, 274, 52)], ['mx-tools', box(334, 12, 44, 96)]] as const) {
    const el = document.createElement('div'); el.className = name; el.getBoundingClientRect = b; holder.append(el)
  }
  const { map, cameraForBounds } = camera({ clientHeight: 240, clientWidth: 390, parentElement: holder, getBoundingClientRect: container.getBoundingClientRect })
  frame(map, { rows, street: false, origin: center })
  const { padding } = (cameraForBounds.mock.lastCall as unknown[])[1] as { padding: { top: number; bottom: number; left: number; right: number } }
  expect(padding.top + padding.bottom).toBeLessThanOrEqual(240 * .45)
  expect(padding.top).toBeGreaterThan(0)
  expect(padding.bottom).toBeGreaterThan(padding.top)
  expect(padding.left + padding.right).toBeLessThanOrEqual(390 * .45)
})

it('frames the offices, and shows a searched town\'s whole border only when it is close to their size (rule 9)', () => {
  const spread = points.map((p, i) => ({ ...p, lon: [0, .01, .02][i] }))
  const { rows } = candidates(list, spread, center, new Map())
  const { map, cameraForBounds } = camera()
  const fitted = () => (cameraForBounds.mock.lastCall as unknown[])[0] as [[number, number], [number, number]]
  // The offices and the starting point (0, 0) fill 0 to 0.02 east and 0 to 0.04 north.
  const offices = boundsOf([...spread, { id: 0, ...center }])
  // A border many times their area runs off the edge: the offices are framed.
  frame(map, { rows, street: false, origin: center }, false, [[-1, -1], [1, 1]])
  expect(fitted()).toEqual(offices)
  // A border under 1.4 times their area is shown whole.
  const near: [[number, number], [number, number]] = [[-.001, -.001], [.021, .042]]
  frame(map, { rows, street: false, origin: center }, false, near)
  expect(fitted()).toEqual(near)
  // Never while a card has the map on one office.
  frame(map, { rows, street: false, origin: center, selected: rows[0] }, false, near)
  expect(fitted()[1][1]).toBeLessThan(.042)
})

describe('what distances start from, when it is only the middle of the results', () => {
  const note = () => document.querySelector('.mx-note')!
  const bare = points.map(({ id, lat, lon, address }) => ({ id, lat, lon, address }))
  const townSeg = vi.fn()
  const filters = <button data-seg aria-label="Town or county, Any" onClick={townSeg}>Town or county</button>

  it('says so in the list header and on the From control, with one click to the town filter', async () => {
    render(<MemoryRouter><MapDirectory {...model} town="" filters={filters} pins={{ ...model.pins, points: bare }} /></MemoryRouter>)
    await screen.findByText('Origin')
    expect(note()).toHaveTextContent(MIDDLE_NOTE)
    expect(note()).toHaveAttribute('role', 'status')
    fireEvent.click(within(note() as HTMLElement).getByRole('button', { name: 'Choose a town' }))
    expect(screen.getByRole('region', { name: 'Search filters' })).toBeInTheDocument()
    await waitFor(() => expect(townSeg).toHaveBeenCalledTimes(1))
  })

  it('says the middle means little when the offices spread past ' + 100 + ' miles', async () => {
    // Two degrees of latitude apart: about 69 miles each way from the middle, then one farther.
    const far = bare.map((p, i) => ({ ...p, lat: [0, 1, 3.5][i] }))
    render(<MemoryRouter><MapDirectory {...model} town="" pins={{ ...model.pins, points: far }} /></MemoryRouter>)
    await screen.findByText('Origin')
    expect(note()).toHaveTextContent(WIDE_NOTE)
  })

  it('is absent with a town filter, and once the person sets the point', async () => {
    const { rerender } = render(<MemoryRouter><MapDirectory {...model} /></MemoryRouter>)
    const dot = await screen.findByText('Origin')
    expect(note()).toBeEmptyDOMElement()
    rerender(<MemoryRouter><MapDirectory {...model} town="" pins={{ ...model.pins, points: bare }} /></MemoryRouter>)
    expect(note()).toHaveTextContent(MIDDLE_NOTE)
    fireEvent.pointerUp(dot)
    expect(note()).toBeEmptyDOMElement()
    expect(document.querySelector('.mx-distance')).toHaveTextContent('Custom point')
  })

  it('shows in the list without a map, where the part about dragging is the one to hide', async () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    render(<MemoryRouter><MapDirectory {...model} town="" pins={{ ...model.pins, points: bare }} /></MemoryRouter>)
    await waitFor(() => expect(note()).toHaveTextContent(MIDDLE_NOTE))
    expect(document.querySelector('[data-map-stage]')).toHaveAttribute('data-unavailable')
    expect(note().querySelector('.mx-drag')).toHaveTextContent(', or drag the point,')
  })

  it('never adds a filter by itself', async () => {
    const onBrowse = vi.fn()
    render(<MemoryRouter><MapDirectory {...model} town="" onBrowse={onBrowse} pins={{ ...model.pins, points: bare }} /></MemoryRouter>)
    await screen.findByText('Origin')
    fireEvent.click(screen.getByRole('button', { name: 'Choose a town' }))
    expect(onBrowse).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.mx-chips .mx-chip')).toHaveLength(0)
    expect(rows()).toHaveLength(3)
  })
})

describe('past the cap, and offices with no point', () => {
  it('says what the page holds and keeps rings and the map area off until every match fits', async () => {
    render(<MemoryRouter initialEntries={['/#within=1']}><MapDirectory {...model} total={4200} /></MemoryRouter>)
    await screen.findByText('Origin')
    expect(document.querySelector('.mx-note')).toHaveTextContent(cappedLine(3, 4200))
    expect(cappedLine(1000, 4200)).toBe('Showing the first 1,000 of 4,200 matches. Add a filter to narrow them; distance rings and the map area work once every match fits.')
    // The ring in the address and a ring asked for from the map change nothing.
    expect(rows()).toHaveLength(3)
    fireEvent.click(screen.getByText('Within 1 mi'))
    fireEvent.click(screen.getByText('Map area'))
    expect(rows()).toHaveLength(3)
    expect(screen.queryByLabelText('Remove Within 1 mi')).toBeNull()
    expect(screen.queryByLabelText('Remove Map area')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    expect(screen.getByText(CAPPED_RINGS)).toBeInTheDocument()
    expect(document.querySelector('.mx-options')).toBeNull()
    // No page control: the map never pages a list its pins do not follow.
    expect(document.querySelector('[aria-label*="page" i]')).toBeNull()
  })

  it('keeps an office with no point in the list, says so in its row and beside the count, under a ring', async () => {
    const placed = points.slice(0, 2)
    render(<MemoryRouter><MapDirectory {...model} pins={{ ...model.pins, points: placed, unplaced: 1 }} /></MemoryRouter>)
    await screen.findByText('Origin')
    fireEvent.click(screen.getByText('Within 1 mi'))
    expect(ids()).toEqual([list[0].id, list[2].id])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2 offices, 1 not on the map')
    const row = document.querySelector(`[data-row="${list[2].id}"]`)!
    expect(row.querySelector('.mx-dist')).toHaveTextContent('Not on the map')
    expect(row.querySelector('.mx-letter')).toHaveTextContent('')
    fireEvent.click(screen.getByText('Map area'))
    expect(ids()).toContain(list[2].id)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 not on the map')
    // Its card says so too, and has no empty circle where a letter would be.
    fireEvent.click(row.querySelector('button') ?? row)
    const title = document.querySelector('.mx-card .mx-title')!
    expect(title).toHaveTextContent('Not on the map')
    expect(title.querySelector('.mx-letter')).toBeNull()
  })

  it('says nothing of the map while the places on it are still loading', async () => {
    const loading = { ...model, pins: { ...model.pins, status: 'loading' as const, points: points.slice(0, 2), unplaced: 1 } }
    render(<MemoryRouter><MapDirectory {...loading} /></MemoryRouter>)
    await screen.findByText('Origin')
    fireEvent.click(document.querySelector('[data-row] button')!)
    expect(document.querySelector('.mx-card')).not.toBeNull()
    expect(document.body.textContent).not.toMatch(/not on the map/i)
  })
})

describe('with a plan picked', () => {
  /* The nearest office has not been asked, the next said yes, the third was asked and nobody knows. */
  const held: Office[] = [
    { ...list[0], insurance: {} },
    { ...list[1], insurance: { Medicaid: 'accepted' } },
    { ...list[2], insurance: { Medicaid: 'unknown' } },
  ]
  const page = (over: object = {}) => <MemoryRouter><MapDirectory {...model} offices={held} plans={['Medicaid']} {...over} /></MemoryRouter>
  const divider = () => document.querySelector('.mx-divider')

  it('says where every office stands on it, the confirmed ones first, and loses none', async () => {
    render(page())
    await screen.findByText('Origin')
    expect(ids()).toEqual([list[1].id, list[0].id, list[2].id])
    expect(rows().map(row => row.querySelector('.mx-plans')!.textContent)).toEqual(['Medicaid: Accepts', 'Medicaid: Not sure', 'Medicaid: Not sure'])
    expect(rows().map(row => row.querySelector('.mx-letter')!.textContent)).toEqual(['A', 'B', 'C'])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('3 offices, 1 confirmed for Medicaid')
    expect(divider()).toHaveTextContent('Not confirmed for Medicaid')
    expect(divider()!.nextElementSibling).toBe(rows()[1])
  })

  it('keeps each group in the chosen order', async () => {
    render(page())
    await screen.findByText('Origin')
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name' } })
    expect(ids()).toEqual([list[1].id, list[2].id, list[0].id])
  })

  it('says none is confirmed when none is, and draws no line when all are', async () => {
    const { rerender } = render(page({ offices: held.slice(0, 1) }))
    await screen.findByText('Origin')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 office, none confirmed for Medicaid')
    expect(divider()!.nextElementSibling).toBe(rows()[0])
    rerender(page({ offices: held.slice(1, 2) }))
    expect(divider()).toBeNull()
  })

  it('answers for each plan when several are picked, and counts an office that takes one of them', async () => {
    render(page({ plans: ['Medicaid', 'Medicare'] }))
    await screen.findByText('Origin')
    expect(rows()[0].querySelector('.mx-plans')).toHaveTextContent('Medicaid: AcceptsMedicare: Not sure')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 confirmed for Medicaid or Medicare')
  })

  it('says that one of several plans is enough to be confirmed', async () => {
    render(page({ plans: ['Medicaid', 'Medicare', 'Tricare'] }))
    await screen.findByText('Origin')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 confirmed for at least one of these plans')
    expect(divider()).toHaveTextContent('Not confirmed for any of these plans')
  })

  it('says what is not sure, and "Also takes" only under a plan the office takes', async () => {
    const insurance = { Medicaid: 'accepted', Medicare: 'unknown', Tricare: 'accepted' } as const
    const card = async (plans: string[]) => {
      cleanup()
      render(page({ plans, offices: [{ ...list[0], new_patients: 'unknown', insurance }] }))
      await screen.findByText('Origin')
      expect(rows()[0].querySelector('.mx-line .mx-status .mx-long')).toHaveTextContent('New patients: not sure')
      expect(rows()[0].querySelector('.mx-line .mx-status .mx-short')).toHaveTextContent('Taking: not sure')
      fireEvent.click(screen.getByText('Two suites'))
      return [...document.querySelectorAll('.mx-fact')].map(f => f.textContent)
    }
    expect(await card(['Medicaid'])).toEqual(expect.arrayContaining(['New patientsNot sure', 'Also takesTricare']))
    expect(await card(['Medicaid', 'Medicare'])).toContain('Other plansTricare')
    expect(await card([])).toContain('PlansMedicaid · Tricare')
  })

  it('says it on the card and in the list of one building', async () => {
    render(page())
    await screen.findByText('Origin')
    fireEvent.click(screen.getByText('Two suites'))
    expect([...document.querySelectorAll('.mx-sibling')].map(s => s.querySelector('.mx-plans')!.textContent)).toEqual(['Medicaid: Accepts', 'Medicaid: Not sure'])
    fireEvent.click(document.querySelectorAll('.mx-sibling button')[1])
    expect([...document.querySelectorAll('.mx-fact')].map(f => f.textContent)).toContain('MedicaidNot sure')
  })

  it('adds nothing without a plan', async () => {
    await mount()
    expect(document.querySelector('.mx-plans')).toBeNull()
    expect(divider()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('3 offices')
  })
})

describe('a distance around a picked town', () => {
  const near = { id: 'town:1', point: center, label: 'Town center', town: { name: 'Town', state: 'WI' } }
  /* The town's own office, one just over its line, one farther, and two not on the map: in the next town and far off. */
  const [own, over, far] = list
  const held: Office[] = [
    { ...own, town: 'town:1' }, { ...over, town: 'town:2', location: 'Next Town' }, { ...far, town: 'town:3', location: 'Far Town' },
    { ...own, id: 901, provider_name: 'Next Town, no point', town: 'town:2' }, { ...own, id: 902, provider_name: 'Far, no point', town: 'town:3' },
  ]
  const at = (hash: string, over: object = {}) => <MemoryRouter initialEntries={['/' + hash]}>
    <MapDirectory {...model} offices={held} total={5} near={near} {...over} /><Where /></MemoryRouter>
  const note = () => document.querySelector('.mx-note')!

  it('lists every town\'s offices inside it, each with its town, and counts the ones it cannot place', async () => {
    render(at('#within=2'))
    await screen.findByText('Origin')
    expect(ids()).toEqual([own.id, over.id, 901])
    expect(rows()[1].querySelector('.mx-town')).toHaveTextContent('Next Town')
    expect(document.querySelector('.mx-distance')).toHaveTextContent('Straight-line miles from Town center')
    expect(note()).toHaveTextContent('Not listed: 1 office in other towns, not on the map yet.')
  })

  it('keeps the town\'s own offices with no point, by the town\'s id or by its name', async () => {
    const unplaced = (id: number, over: Partial<Office>): Office => ({ ...own, id, provider_name: 'No point ' + id, ...over })
    const offices = [held[0], unplaced(911, { town: 'town:1' }), unplaced(912, { town: null }), unplaced(913, { town: null, location: 'town, WI' }),
      unplaced(914, { town: 'own:7' }), unplaced(915, { town: null, location: 'Town, MN' }), unplaced(916, { town: 'town:9' }), unplaced(917, { town: null, location: 'Far Town' })]
    render(at('#within=2', { offices, total: 8 }))
    await screen.findByText('Origin')
    expect(ids()).toEqual([own.id, 911, 912, 913, 914])
    expect(note()).toHaveTextContent('Not listed: 3 offices in other towns, not on the map yet.')
  })

  it('measures only from the point the person set once it is moved: the town\'s unplaced offices are not near it', async () => {
    render(at('#within=2', { offices: [...held, { ...own, id: 903, town: 'town:1' }], total: 6 }))
    await screen.findByText('Origin')
    expect(ids()).toContain(903)
    fireEvent.pointerUp(screen.getByText('Origin'))
    expect(ids()).toEqual([far.id, over.id])
    expect(note()).toHaveTextContent('Not listed: 3 offices not on the map yet.')
  })

  it('letters only the offices inside it', async () => {
    render(at('#within=1'))
    await screen.findByText('Origin')
    expect(letters()).toEqual({ [own.id]: 'A' })
  })

  it('offers the next distance that has an office when this one has none', async () => {
    render(at('#within=0.1'))
    await screen.findByText('Origin')
    expect(ids()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Within 0.5 mi · 1 office' }))
    expect(screen.getByTestId('where')).toHaveTextContent('#within=0.5')
    expect(ids()).toEqual([own.id])
  })

  describe('with only the offices taking new patients listed', () => {
    const offices = [{ ...held[0], new_patients: 'declined' as const }, { ...held[1], new_patients: 'accepted' as const }, held[2], { ...held[4], new_patients: 'accepted' as const }]
    const page = () => at('#within=0.1&taking=1', { offices, total: 4, full: true })

    it('offers the next distance that lists one of them', async () => {
      render(page())
      await screen.findByText('Origin')
      fireEvent.click(screen.getByRole('button', { name: /^Within .* · 1 office$/ }))
      expect(ids()).toEqual([over.id])
    })

    it('counts those of them it cannot place', async () => {
      render(page())
      await screen.findByText('Origin')
      expect(note()).toHaveTextContent('Not listed: 1 office in other towns, not on the map yet.')
    })
  })

  it('never counts the whole country\'s offices for taking the distance away', async () => {
    render(at('#within=0.1', { offices: [held[2], held[4]], total: 2, drop: undefined, pins: { ...model.pins, points: [{ ...points[2], lat: 5 }] } }))
    await screen.findByText('Origin')
    expect(ids()).toEqual([])
    expect(screen.queryByRole('button', { name: /^Remove Within .*office/ })).toBeNull()
  })

  it('says when only the town is listed, and why when too many offices match', async () => {
    const only = { places: 'Town', cut: false }
    const { rerender } = render(at('#within=2', { near: undefined, only }))
    await screen.findByText('Origin')
    expect(note()).toHaveTextContent('Only offices in Town are listed, not every office within 2 mi.')
    rerender(at('#within=2', { near: undefined, only: { ...only, cut: true } }))
    expect(note()).toHaveTextContent('Too many offices match to list every town, so only those in Town are here. Add a filter to see nearby towns too.')
    fireEvent.click(screen.getByRole('button', { name: 'Add a filter' }))
    expect(screen.getByRole('region', { name: 'Search filters' })).toBeInTheDocument()
  })
})
