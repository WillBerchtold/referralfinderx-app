import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
// The map page's stylesheet, unlayered (it restyles maplibre's own elements,
// whose stylesheet, fetched with the map, is unlayered too). It loads with this
// lazy page, so the ordinary directory never fetches it.
import '../styles/map.css'
import { useFaxLine, type FaxLineSay } from '../components/faxLine'
import type { FoldChip } from '../components/FiltersSection'
import type { ThemeKey } from '../lib/themes'
import { APP_NAME } from '../lib/appName'
import { useSettings } from '../lib/SettingsProvider'
import RfxMark from '../ui/RfxMark'
import type { Office, OfficePoint } from '../lib/types'
import type { DropFilter } from '../ui/EmptyState'
import { planAnswers } from '../pages/search/compact/rowFacts'
import { useFromListPlans } from '../lib/fromListPlans'
import { candidates, confirmed, formatted, inArea, intake, miles, order, street, taking, type Candidate, type Position, type Sort } from './directory'
import { RADII, useMapHash } from './hashState'
import { Icon } from './Icon'
import MapStage from './MapStage'
import { CAPPED_RINGS, MIDDLE_NOTE, NOT_ON_MAP, WIDE_NOTE, awayLine, cappedLine, confirmedLine, onlyLine, unconfirmedLine, unplacedLine } from './words'
import { OfficeCard, PlanAnswers, Status, SuitePicker, Telephone } from './OfficeCard'
import { BASE, DEMO } from '../lib/site'
import type { Scene } from './Overlay'
import type { MapPins } from './useMapPins'
import { useCarousel } from './useCarousel'
import type { ViewBounds } from './view'

interface Props {
  offices: Office[]
  pins: MapPins
  /** How many offices match on the server; more than `offices` when the cap cut the page. */
  total: number
  theme: ThemeKey
  onExit: () => void
  onClear: () => void
  onBrowse: () => void
  summary: FaxLineSay | null
  intakeToggle: ReactNode
  search: ReactNode
  filters: ReactNode
  chips: FoldChip[]
  drop?: DropFilter
  town: string
  /** The insurance plans the search is filtered by: every office says where it stands on them. */
  plans?: readonly string[]
  /** With a distance set: the picked place the distance is measured from. The offices are then every town's, and the page keeps the near ones. */
  near?: { id: string; point: Position; label: string }
  /** The picked places the offices are limited to, for the line that says so when a distance is set. `cut`: too many offices match to look past them. */
  only?: { places: string; cut: boolean }
  /** The towns and counties the search is filtered by, whose borders the map draws. */
  outlines?: readonly string[]
  session: string
  active: boolean
  pending: boolean
  notice: ReactNode
  /** In place of "No offices match these filters" (the full page, a place with no sample offices). */
  empty?: ReactNode
  /** The person may suggest a change: the open card links to the form. */
  maySuggest?: boolean
  /** Where to go when the office is not in the list, for those who may add one. */
  add?: ReactNode
  /** The map alone, filling the window, with the rail floating over it (the public demo). */
  full?: boolean
}

/** Where the code is published: the public demo links to it. */
export const SOURCE_URL = 'https://github.com/WillBerchtold/referralfinderx-app'

const CHIP_ICON = { specialty: 'heart', location: 'pin', insurance: 'shield', radius: 'origin', area: 'map' } as const

/**
 * The full map page's brand line: the mark and name and the theme switch.
 * Under a path of a larger site, the mark and name lead to that site's home.
 * What the data is, is said by the demo's strip above every page
 * (src/dev/DemoFrame.tsx).
 */
function Brand({ theme }: { theme: ThemeKey }) {
  const { update } = useSettings()
  return <div className="mx-brand">
    {DEMO && BASE
      ? <a className="mx-brand-link" href="/"><RfxMark size={30} /><span className="mx-word">{APP_NAME}</span></a>
      : <><RfxMark size={30} /><span className="mx-word">{APP_NAME}</span></>}
    <button className="mx-icon" aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
      onClick={() => update({ appearance: theme === 'dark' ? 'light' : 'dark' })}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
  </div>
}

function startOf(town: string, points: OfficePoint[]) {
  const center = town && points.find(p => p.townCenter)?.townCenter
  if (center) return { point: center, label: town + ' center', middle: false, wide: false }
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const lon = points.reduce((sum, p) => sum + p.lon, 0) / points.length
  const point = { lat, lon }
  const wide = points.some(p => miles(point, p) > WIDE_MILES)
  return { point, label: 'Middle of results', middle: true, wide }
}

/** Past this many miles from the middle of the results to the farthest
 *  office, distances from the middle say little: the note says so. */
export const WIDE_MILES = 100

/**
 * The one line that says what distances are measured from when it is only
 * the middle of the results: no town filter and no point the person set.
 * The part about dragging is hidden where no map is drawn (styles/map.css).
 */
function MiddleNote({ wide, onTown }: { wide: boolean; onTown: () => void }) {
  const town = <button type="button" onClick={onTown}>Choose a town</button>
  return wide
    ? <>These offices are spread over a wide area, so distances from the middle mean little. {town} to see what is near it.</>
    : <>Distances are from the middle of these results. {town}<span className="mx-drag">, or drag the point,</span> to measure from there.</>
}

const NO_PLANS: readonly string[] = []

/** The town an office is filed under: its id, else its text. */
function townOf(office: Office) {
  return office.town ?? office.location
}

/** An office as it is read out in the list: its letter, name, specialty, distance, intake, and its answer on each picked plan. */
function spoken({ office, distance, point }: Candidate, letter: string, mapped: boolean, answers: ReturnType<typeof planAnswers>) {
  return [letter, office.provider_name, office.specialty,
    Number.isFinite(distance) ? distance.toFixed(1) + ' miles' : mapped && !point && NOT_ON_MAP,
    intake(office), ...answers.map(a => a.plan + ': ' + a.word)].filter(Boolean).join(', ')
}

function Result({ row, hot, town, plans, hover, open, current, mapped, badged, full }: {
  /** The full map page's row: name and miles, the address, then intake, phone and fax. */
  full?: boolean
  row: Candidate
  hot: boolean
  town: string
  plans: readonly string[]
  hover: (id: number | null) => void
  open: (rows: Candidate[], trigger: HTMLElement) => void
  /** The one row the Tab key reaches; arrows move it (MapDirectory). */
  current: boolean
  /** A map is drawn: an office with no point says so. */
  mapped: boolean
  /** Whether its letter is on the map now: without, the row shows a plain dot. */
  badged: boolean
}) {
  const { office, distance } = row
  const letter = badged ? row.letter : ''
  const label = spoken(row, letter, mapped, planAnswers(office.insurance, plans, useFromListPlans()))
  const address = street(row).split(', ' + office.location)[0].replace(', Suite ', ' · Ste ')
  if (full) return <div className={'mx-row' + (hot ? ' mx-hot' : '')} data-row={office.id}
    onMouseEnter={() => hover(office.id)} onMouseLeave={() => hover(null)}
    onFocus={() => hover(office.id)} onBlur={() => hover(null)}>
    <span className={'mx-letter' + (letter ? '' : row.point ? ' mx-dot' : ' mx-none')} aria-hidden="true">{letter}</span>
    <div className="mx-detail">
      <div className="mx-name">
        <button tabIndex={current ? 0 : -1} aria-label={label}
          onClick={e => open([row], e.currentTarget)}><b>{office.provider_name}</b></button>
        {Number.isFinite(distance) ? <span className="mx-dist" title="Straight-line miles">{distance.toFixed(1)} mi</span>
          : mapped && !row.point && <span className="mx-dist mx-off">{NOT_ON_MAP}</span>}
      </div>
      <div className="mx-addr">{[office.specialty, address, !town && office.location].filter(Boolean).join(' · ')}</div>
      <PlanAnswers office={office} plans={plans} />
      <div className="mx-line">
        <Status row={row} compact />
        <span className="mx-phone"><Icon name="phone" size={13} /><span className="mx-caption">Phone </span><Telephone number={office.phone} tabIndex={-1} /></span>
        <span className="mx-fax">Fax <strong>{formatted(office.fax)}</strong></span>
      </div>
    </div>
  </div>
  return <div className={'mx-row' + (hot ? ' mx-hot' : '')} data-row={office.id}
    onMouseEnter={() => hover(office.id)} onMouseLeave={() => hover(null)}
    onFocus={() => hover(office.id)} onBlur={() => hover(null)}>
    <span className={'mx-letter' + (letter ? '' : row.point ? ' mx-dot' : ' mx-none')} aria-hidden="true">{letter}</span>
    <div className="mx-detail">
      <div className="mx-name">
        <div className="mx-identity">
          <button tabIndex={current ? 0 : -1} aria-label={label}
            onClick={e => open([row], e.currentTarget)}><b>{office.provider_name}</b></button>
          <span className="mx-specialty">{office.specialty}</span>
          {!town && <span className="mx-town">{office.location}</span>}
        </div>
        {Number.isFinite(distance) ? <span className="mx-dist" title="Straight-line miles">{distance.toFixed(1)} mi</span>
          : mapped && !row.point && <span className="mx-dist mx-off">{NOT_ON_MAP}</span>}
      </div>
      <div className="mx-addr">{[address, office.location].filter(Boolean).join(' · ')}</div>
      <PlanAnswers office={office} plans={plans} />
      <div className="mx-line">
        <span className="mx-fax">Fax <strong>{formatted(office.fax)}</strong></span>
        <span className="mx-phone"><span className="mx-caption">Phone </span><Telephone number={office.phone} tabIndex={-1} /></span>
        <Status row={row} compact />
      </div>
    </div>
  </div>
}

export default function MapDirectory(props: Props) {
  const { offices, pins, active, pending, town, session, near, only, plans = NO_PLANS } = props
  const [sort, setSort] = useState<Sort>('distance')
  const [list, setList] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [custom, setCustom] = useState<Position | null>(null)
  const [preview, setPreview] = useState<Position | null>(null)
  const [chosenArea, setArea] = useState<ViewBounds | null>(null)
  // Past the cap the page holds only part of the matches, so a ring or the
  // map area would count and draw only that part: both wait until a filter
  // brings every match onto the page, and the page says so.
  const capped = props.active && props.total > props.offices.length
  const area = capped ? null : chosenArea
  const [hot, setHot] = useState<number | null>(null)
  // The results are one stop for the Tab key: this row's. Arrows move it.
  const [cursor, setCursor] = useState<number | null>(null)
  // The radius and the open card live in the address's fragment, so Back
  // closes a card and a reload keeps both (hashState.ts).
  const [hash, setHash, pushedCard] = useMapHash()
  const navigate = useNavigate()
  const radius = capped ? null : hash.within
  const selection = hash.card
  const setRadius = (value: number | null) => setHash({ within: value, card: [] })
  const setSelection = (ids: number[]) => setHash({ card: ids })
  const [zoomed, setZoomed] = useState(false)
  // The offices whose letter the map shows now (Overlay), or null before it is drawn.
  const [badged, setBadged] = useState<ReadonlySet<number> | null>(null)
  const [registry, setRegistry] = useState({ session, letters: new Map<number, string>() })
  const [lastKey, setLastKey] = useState('')
  const searched = (props.outlines ?? []).join() || town
  const [lastSearched, setLastSearched] = useState(searched)
  const root = useRef<HTMLDivElement>(null)
  const keysId = useId()
  const trigger = useRef<HTMLElement | null>(null)
  const results = useRef<HTMLButtonElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)

  // A search can finish before its coordinates. Only allocate permanent letters
  // when both answers belong to this search, including its unplaced rows.
  const ready = !pending && pins.status !== 'loading' && pins.status !== 'idle'
  if (lastKey !== pins.key && (ready || !active)) {
    setLastKey(pins.key)
    setZoomed(false)
  }
  // A new answer without the card's office closes the card, except the first
  // one: a reload with a card in the address opens it once its office arrives.
  // An office picked by name opens with its own town's answer, and stays open.
  const answered = useRef('')
  useEffect(() => {
    if (!lastKey) return
    if (answered.current && answered.current !== lastKey && selection.length && !selection.every(id => offices.some(o => o.id === id))) setSelection([])
    answered.current = lastKey
  })
  if (lastSearched !== searched) {
    setLastSearched(searched)
    setCustom(null)
  }
  const start = useMemo(() => near ? { point: near.point, label: near.label, middle: false, wide: false }
    : pins.points.length ? startOf(town, pins.points) : null, [near, town, pins.points])
  const origin = custom ?? start?.point ?? null
  const { rows: base, letters } = useMemo(() =>
    candidates(offices, pins.points, origin, registry.letters, plans, near ? radius : null), [offices, pins.points, origin, registry.letters, plans, near, radius])
  if (registry.session !== session) {
    setRegistry({ session, letters: new Map() })
  } else if (ready && letters.size !== registry.letters.size) setRegistry({ session, letters })

  // An office with no point yet stays in the list under a ring or the map
  // area: it cannot be measured, and the line beside the map counts it.
  // Around a place, where every town's offices are held, only when its own
  // town is that place or has an office within the ring.
  const around = near && radius !== null
    ? new Set([near.id, ...base.filter(r => r.point && r.distance <= radius).map(r => townOf(r.office))]) : null
  const matches = (r: Candidate, limit = radius, box = area) => r.point
    ? inArea(r.point, box) && (limit === null || r.distance <= limit)
    : !around || around.has(townOf(r.office))
  const onlyTaking = !!props.full && hash.taking
  const eligible = base.filter(row => matches(row))
  const scope = onlyTaking ? eligible.filter(row => taking(row.office)) : eligible
  const ordered = order(scope, sort, plans)
  const rows = preview ? ordered.map(r => r.point ? { ...r, distance: miles(preview, r.point) } : r) : ordered
  const summary = props.summary
  useFaxLine(summary?.count && (radius || area) ? {
    ...summary,
    count: { n: rows.length, noun: rows.length === 1 ? 'office' : 'offices' },
  } : summary)
  const chosen = selection.flatMap(id => rows.filter(r => r.office.id === id))
  const selected = chosen.length === 1 ? chosen[0] : undefined
  const open = chosen.length > 0
  const index = selected ? rows.indexOf(selected) : -1
  const from = custom || preview ? 'Custom point' : start?.label ?? ''
  // Only the middle of the results, never with a town filter or a point the person set.
  const middle = active && !town && !custom && !preview && start?.middle ? start : null
  const note = middle ? (middle.wide ? WIDE_NOTE : MIDDLE_NOTE) : undefined
  // "Choose a town" opens the filters and, once they are drawn, the town picker.
  const townPicker = useRef(false)
  useEffect(() => {
    if (!filtersOpen || !townPicker.current) return
    townPicker.current = false
    root.current?.querySelector<HTMLElement>('.mx-filter-panel [data-seg][aria-label^="Town or county"]')?.click()
  }, [filtersOpen])
  function chooseTown() {
    townPicker.current = true
    setFiltersOpen(true)
  }

  // Focus moves into the card when it opens, and back to what opened it once
  // it has closed, however it closed (Escape, Results, the browser's Back),
  // unless focus has already gone somewhere else on purpose.
  const wasOpen = useRef(false)
  // Whether the last thing the person did was a tap or a click: focus the
  // page moves for them then draws no ring (the ring is for the keyboard).
  const pointing = useRef(false)
  useEffect(() => {
    const tap = () => { pointing.current = true }
    const key = () => { pointing.current = false }
    document.addEventListener('pointerdown', tap, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', tap, true); document.removeEventListener('keydown', key, true) }
  }, [])
  const moveFocus = (el: HTMLElement | null | undefined) => {
    if (!el) return
    if (pointing.current) {
      el.setAttribute('data-quiet', '')
      const loud = () => { el.removeAttribute('data-quiet'); el.removeEventListener('blur', loud); el.removeEventListener('keydown', loud) }
      el.addEventListener('blur', loud)
      el.addEventListener('keydown', loud)
    }
    el.focus({ preventScroll: true, focusVisible: !pointing.current } as FocusOptions)
  }
  useLayoutEffect(() => {
    if (open) {
      wasOpen.current = true
      moveFocus(results.current)
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const card = root.current?.querySelector('.mx-card')
    const here = document.activeElement
    if (here && here !== document.body && !card?.contains(here)) return
    const source = trigger.current
    const pin = source?.dataset.pin
    const target = source?.isConnected ? source : root.current?.querySelector<HTMLElement>('[data-pin="' + pin + '"]')
    moveFocus(target ?? filterButton.current)
  }, [open])
  useLayoutEffect(() => {
    if (!filtersOpen) return
    const panel = root.current?.querySelector<HTMLElement>('.mx-filter-panel')
    panel?.querySelector('button')?.focus()
    function dismiss(event: Event) {
      const target = event.target as HTMLElement
      if (!panel?.contains(target) && !filterButton.current?.contains(target) && !target.closest('[data-overlay-portal], [data-picker-sheet]')) {
        setFiltersOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [filtersOpen])
  function show(items: Candidate[], source: HTMLElement) {
    if (!open) trigger.current = source
    setHot(null)
    setZoomed(false)
    // Opening a card is a step Back can undo; moving between cards is not.
    setHash({ card: items.map(r => r.office.id) }, open ? 'replace' : 'push')
  }
  function close() {
    if (pushedCard) navigate(-1)
    else setSelection([])
    setZoomed(false)
  }
  function step(next: number) {
    if (rows[next]) { setSelection([rows[next].office.id]); setZoomed(false) }
  }
  function hover(id: number | null) {
    setHot(id)
    if (id !== null && window.innerWidth > 800 && !open) {
      root.current?.querySelector('[data-row="' + id + '"]')?.scrollIntoView?.({ block: 'nearest' })
    }
  }
  function changeRadius(value: number) {
    props.onBrowse()
    setRadius(radius === value ? null : value)
  }
  // The card in view on the phone's sideways row of offices.
  const place = useCarousel(strip, rows.length, session + rows.map(r => r.office.id).join())
  const intakeSwitch = props.full && active ? <div className="mx-scope mx-float" role="group" aria-label="Which offices">
    <button aria-pressed={!onlyTaking} onClick={() => setHash({ taking: false, card: [] })}>All offices <small>{eligible.length}</small></button>
    <button aria-pressed={onlyTaking} onClick={() => setHash({ taking: true, card: [] })}><Icon name="person" size={15} />Taking new patients <small>{eligible.filter(r => taking(r.office)).length}</small></button>
  </div> : undefined
  const scene: Scene = {
    scope: intakeSwitch,
    // A ring looks past the town's line: the border, which dims the rest, is not drawn then.
    rows, plans, selected, town, outlines: near ? NO_PLANS : props.outlines, pending: !ready, suites: chosen.length > 1 ? chosen : undefined, street: zoomed, origin: preview ?? origin,
    from, radius, hot, custom: !!custom, note, wide: !!middle?.wide, capped, expanded, onExpand: props.full ? undefined : setExpanded, onBadged: setBadged,
    onArea: box => { props.onBrowse(); setArea(box); if (open) setSelection([]) },
    onRadius: changeRadius,
    onOpen: show, onHover: hover, onMove(point, moving) {
      setPreview(moving ? point : null)
      // A new starting point re-deals the letters in the new list order.
      if (!moving) {
        setCustom(point)
        setRegistry({ session, letters: new Map() })
      }
    },
  }
  const chips = props.chips.filter(c => c.key !== 'name')
  if (radius) chips.push({ key: 'radius', label: 'Within ' + radius + ' mi', onRemove: () => setRadius(null) })
  if (area) chips.push({ key: 'area', label: 'Map area', onRemove: () => setArea(null) })
  // A removed chip takes the focus with it: it goes to the next one, or to the search box when none is left.
  const removed = useRef<{ chip: HTMLElement; at: number; keys: boolean } | null>(null)
  const chipKeys = chips.map(c => c.key).join()
  useEffect(() => {
    const gone = removed.current
    // Taking away the town takes the distance away too, and that chip can go first.
    if (!gone || gone.chip.isConnected) return
    removed.current = null
    if (document.activeElement !== document.body) return
    const left = root.current!.querySelectorAll<HTMLElement>('.mx-chip')
    // The box opens its suggestions when it takes focus: only for someone at the keyboard.
    ;(left[gone.at] ?? left[gone.at - 1] ?? (gone.keys ? root.current!.querySelector<HTMLElement>('.mx-search input') : null))?.focus()
  }, [chipKeys])
  const chipButtons = chips.map((c, i) => {
    const icon = props.full && CHIP_ICON[c.key.split(':')[0] as keyof typeof CHIP_ICON]
    return <button key={c.key} className="mx-chip" aria-label={'Remove ' + c.label}
      onClick={e => { removed.current = { chip: e.currentTarget, at: i, keys: e.detail === 0 }; c.onRemove() }}>
      {icon && <Icon size={15} name={icon} />}{c.label}<Icon size={props.full ? 13 : 14} name="x" /></button>
  })
  const alternatives = [
    { label: 'Within ' + radius + ' mi', count: radius ? base.filter(r => matches(r, null, area)).length : 0, onDrop: () => setRadius(null) },
    { label: 'Map area', count: area ? base.filter(r => matches(r, radius, null)).length : 0, onDrop: () => setArea(null) },
  ]
  // Nothing within the distance: the next one that has an office.
  const wider = near && radius !== null ? RADII.filter(n => n > radius)
    .map(n => ({ miles: n, count: base.filter(r => r.point && matches(r, n)).length })).find(w => w.count > 0) : undefined
  const drop = alternatives.find(a => a.count > 0) ?? (!radius && !area ? props.drop : undefined)
  const projected = rows.flatMap(r => r.point ? [r.point] : [])
  // Past the cap a row can miss its pin only because the pins are a
  // different thousand: the capped line says what the page holds instead.
  const unplaced = ready && !capped && pins.status !== 'nomap' && pins.status !== 'error' ? rows.length - projected.length : 0
  const away = around && ready && !onlyTaking ? base.filter(r => !r.point && !matches(r)).length : 0
  // Another place around the same offices is a new view of the map.
  const visiblePins = { ...pins, key: near ? near.id + ' ' + lastKey : lastKey, points: projected }
  const known = plans.length ? rows.filter(r => confirmed(r.office, plans)).length : 0
  const current = rows.some(r => r.office.id === cursor) ? cursor : rows[0]?.office.id
  function move(e: React.KeyboardEvent) {
    const at = rows.findIndex(r => r.office.id === current)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key]
    if (next === undefined || !rows[next] || at < 0) return
    e.preventDefault()
    setCursor(rows[next].office.id)
    root.current?.querySelector<HTMLElement>('[data-row="' + rows[next].office.id + '"] .mx-name button')?.focus()
  }
  return <div ref={root} className={['mx', props.full && 'mx-page', 'mx-' + props.theme, list && 'mx-listing', expanded && 'mx-expanded', open && 'mx-open'].filter(Boolean).join(' ')}
    onKeyDown={e => {
      if (e.defaultPrevented) return
      if (filtersOpen && e.key === 'Escape') {
        setFiltersOpen(false)
        filterButton.current?.focus()
        return
      }
      if (!open || filtersOpen || (e.target as HTMLElement).closest('input,select,textarea,[data-map-canvas]')) return
      if (e.key === 'Escape') close()
      else if (selected && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        step(index + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1))
      }
    }}>
    <MapStage theme={props.theme} pins={visiblePins} scene={scene}>
      {props.full ? <header className="mx-head">
        <Brand theme={props.theme} />
        <div className="mx-search">{props.search}</div>
        <div className="mx-also">
          <div className="mx-chips">{chipButtons}</div>
          <button className="mx-filter mx-icon" ref={filterButton} aria-expanded={filtersOpen} aria-label="Filters" title="Filters"
            onClick={() => setFiltersOpen(!filtersOpen)}><Icon name="tune" /></button>
        </div>
        <button className="mx-skip" onClick={() => {
          root.current?.querySelector<HTMLElement>('.mapx-map button:not(:disabled), .mapx-map a')?.focus()
        }}>Skip to map controls</button>
        {props.notice}
      </header> : <header className="mx-head">
        <button className="mx-back" onClick={props.onExit}><Icon name="back" />Back to directory</button>
        <div className="mx-search">{props.search}</div>
        <button className="mx-skip" onClick={() => {
          root.current?.querySelector<HTMLElement>('.mapx-map button:not(:disabled), .mapx-map a')?.focus()
        }}>Skip to map controls</button>
        <button className="mx-filter" ref={filterButton} aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}><Icon name="tune" />Filters</button>
        <div className="mx-also">
          <div className="mx-intake" inert={filtersOpen} aria-hidden={filtersOpen}>{props.intakeToggle}</div>
          {chips.length > 0 && <div className="mx-chips">{chipButtons}</div>}
        </div>
        <p className="mx-distance">{origin && 'Straight-line miles from ' + from}</p>
        {props.notice}
      </header>}
      {filtersOpen && <div className="mx-filter-panel" role="region" aria-label="Search filters">
        <div className="mx-filter-title"><h2>Filters</h2><button onClick={() => { setFiltersOpen(false); filterButton.current?.focus() }}>Show results</button></div>
        {props.filters}
        <button className="mx-clear" onClick={() => {
          props.onClear()
          setArea(null)
          setRadius(null)
          setCustom(null)
        }}>Clear all</button>
        {origin && <p>Straight-line miles from {from}</p>}
        {capped && <p>{CAPPED_RINGS}</p>}
        {origin && !capped && <div className="mx-options">{RADII.map(n => <button key={n} aria-pressed={radius === n}
          onClick={() => changeRadius(n)}>{n} mi</button>)}</div>}
      </div>}
      <section className="mx-results" data-tour="results" hidden={open}>
        <div className="mx-summary">
          <h1 aria-live="polite" data-tour="result-count">{!active ? 'Find an office' : pending && !offices.length ? 'Searching…' :
            rows.length + (rows.length === 1 ? ' office' : ' offices')}{active && !(pending && !offices.length) && <>
            {plans.length > 0 && rows.length > 0 && <span className="mx-aside">, {confirmedLine(known, rows.length, plans)}</span>}
            {unplaced > 0 && <span className="mx-aside">, {unplacedLine(unplaced)}</span>}</>}</h1>
          {active && <label className="mx-sort"><Icon name="sort" size={15} />
            <select value={sort} aria-label="Sort by" title="Nearest uses straight-line miles" onChange={e => setSort(e.target.value as Sort)}>
              <option value="distance">Nearest first</option><option value="name">Name</option><option value="taking">Taking first</option>
            </select><Icon name="down" size={13} /></label>}
          {active && rows.length > 1 && <small className="mx-pos" aria-hidden="true">{place + 1} of {rows.length}</small>}
          <button className="mx-mobile" onClick={() => setList(!list)}><Icon name={list ? 'map' : 'list'} size={15} />{list ? 'Map' : 'List'}</button>
        </div>
        <p className="mx-note" role="status" data-wide={middle?.wide && !capped && rows.length > 0 ? '' : undefined}>{capped && !pending ? cappedLine(offices.length, props.total)
          : only && radius !== null && !pending ? only.cut
            ? <>Too many offices match to list every town, so only those in {only.places} are here. <button type="button" onClick={() => setFiltersOpen(true)}>Add a filter</button> to see nearby towns too.</>
            : onlyLine(only.places, radius)
          : away > 0 ? awayLine(away)
          : middle && rows.length > 0 && <MiddleNote wide={middle.wide} onTown={chooseTown} />}</p>
        <div className="mx-rows" ref={strip} key={session} role="group" aria-label="Offices" aria-describedby={keysId} onKeyDown={move} onFocus={e => {
          const id = Number((e.target as HTMLElement).closest('[data-row]')?.getAttribute('data-row'))
          if (id) setCursor(id)
        }}>
          {!active ? <p className="mx-empty">Type a name or choose a specialty, town or plan in Filters.</p> :
            rows.length === 0 && !pending ? wider ? <div className="mx-empty">No offices match within {radius} mi.
              <button onClick={() => setRadius(wider.miles)}>Within {wider.miles} mi · {wider.count} {wider.count === 1 ? 'office' : 'offices'}</button>
            </div> : props.empty ?? <div className="mx-empty">No offices match these filters.
              {drop && <button onClick={drop.onDrop}>Remove {drop.label} · {drop.count} {drop.count === 1 ? 'office' : 'offices'}</button>}
            </div> : rows.map((row, i) => <Fragment key={row.office.id}>
              {plans.length > 0 && i === known && <h2 className="mx-divider">{unconfirmedLine(plans)}</h2>}
              <Result row={row} town={near ? '' : town} plans={plans} hot={hot === row.office.id} hover={setHot} open={show}
                current={row.office.id === current} mapped={pins.status !== 'nomap' && pins.status !== 'error'}
                badged={!badged || badged.has(row.office.id)} full={props.full} />
            </Fragment>)}
          {props.add && !(pending && !rows.length) && <p className="mx-add">{props.add}</p>}
        </div>
        {rows.length > 1 && <p className="mx-keys" id={keysId}>Up and down arrows move through the list.</p>}
      </section>
      {open && <section className="mx-card" aria-label="Office details">
        <div className="mx-nav">
          <button ref={results} onClick={close}><Icon name="back" />Results</button>
          {selected && <>
            <small>{index + 1} of {rows.length}</small>
            <button className="mx-icon" aria-label="Previous office" disabled={index <= 0} onClick={() => step(index - 1)}><Icon name="left" /></button>
            <button className="mx-icon" aria-label="Next office" disabled={index + 1 === rows.length} onClick={() => step(index + 1)}><Icon name="right" /></button>
          </>}
        </div>
        {selected ? <OfficeCard key={selected.office.id} row={selected} plans={plans} from={from} zoomed={zoomed} onStreet={() => setZoomed(!zoomed)} maySuggest={props.maySuggest} /> :
          <SuitePicker rows={chosen} plans={plans} choose={id => { setSelection([id]); setZoomed(true) }} />}
      </section>}
    </MapStage>
  </div>
}
