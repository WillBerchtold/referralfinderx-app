import { useMemo, useState } from 'react'
import type { Office, OfficePoint } from '../lib/types'
import { candidates, inArea, miles, order, taking, type Candidate, type Position, type Sort } from './directory'
import { RADII, useMapHash } from './hashState'
import type { MapPins } from './useMapPins'
import type { ViewBounds } from './view'

/**
 * What the map page lists: which of the search's offices, around which point,
 * in which order. This is the one place that decides it. The list and the
 * markers, the line at the top of the page, the box under the search, the
 * downloaded file and every offer with a count in it read this answer, so
 * none of them can say something the list does not show.
 */

/** The picked place a distance is measured from. The offices are then every town's, and the list keeps the near ones. */
export interface Near {
  id: string
  point: Position
  label: string
  /** The place's name and state when it is a town: an office with no town id is known by them. */
  town?: { name: string; state: string }
}

interface Search {
  /** The map page is on screen. Off, nothing is listed and what the person set on the map is let go. */
  on: boolean
  offices: Office[]
  pins: MapPins
  /** How many offices match on the server; more than `offices` when the cap cut the page. */
  total: number
  active: boolean
  pending: boolean
  plans?: readonly string[]
  /** The one town the search is filtered by, or ''. */
  town: string
  near?: Near
  outlines?: readonly string[]
  session: string
  /** The full map page, whose switch lists only the offices taking new patients. */
  full?: boolean
}

export interface Listing {
  /** The offices listed, in the page's order. */
  rows: Candidate[]
  /** The same offices before the "Taking new patients" switch narrows them. */
  eligible: Candidate[]
  onlyTaking: boolean
  /** Both the offices and their points have arrived. */
  ready: boolean
  /** Past the cap the page holds only part of the matches: no distance and no map area then. */
  capped: boolean
  /** The distance in force, in miles. */
  radius: number | null
  area: ViewBounds | null
  setArea: (area: ViewBounds | null) => void
  sort: Sort
  setSort: (sort: Sort) => void
  /** Where distances start. */
  origin: Position | null
  start: Start | null
  /** The person set the starting point: the picked place no longer says where the distance is measured from. */
  moved: boolean
  moveTo: (point: Position | null) => void
  /** Offices left out because nobody can say how far they are. */
  away: number
  /** With nothing listed: the next distance that lists an office, with how many. */
  wider?: { miles: number; count: number }
  /** With nothing listed: what to take away to list some, with how many. */
  offer?: { label: string; count: number; onDrop: () => void }
}

interface Start { point: Position; label: string; middle: boolean; wide: boolean }

/** Past this many miles from the middle of the results to the farthest
 *  office, distances from the middle say little: the note says so. */
const WIDE_MILES = 100

function startOf(town: string, points: OfficePoint[]): Start {
  const center = town && points.find(p => p.townCenter)?.townCenter
  if (center) return { point: center, label: town + ' center', middle: false, wide: false }
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const lon = points.reduce((sum, p) => sum + p.lon, 0) / points.length
  const point = { lat, lon }
  const wide = points.some(p => miles(point, p) > WIDE_MILES)
  return { point, label: 'Middle of results', middle: true, wide }
}

/** A town as an office's text gives it: "Milwaukee, WI" or "Milwaukee". */
function readTown(text: string): { name: string; state: string } {
  const [, name, state = ''] = /^(.*?)(?:,\s*([a-z]{2}))?$/i.exec(text.trim())!
  return { name: name.toLowerCase(), state: state.toUpperCase() }
}

/**
 * The towns around the starting point, by id and by name. An office is one of
 * theirs by its town's id; without one, or under a town the clinic typed
 * itself, by the town's name, as the server matches it (a state only one side
 * gives does not keep them apart).
 */
function townsAround(near: Near, inside: readonly Candidate[]) {
  const ids = new Set<string>([near.id]), names = new Set<string>()
  const add = (text: string, st = '') => {
    const { name, state = st } = readTown(text)
    if (name) for (const n of [name, name.split(',')[0]]) names.add(n + '|' + (state || st)).add(n + '|any')
  }
  if (near.town) add(near.town.name, near.town.state)
  for (const { office } of inside) {
    if (office.town) ids.add(office.town)
    if (office.town !== near.id) add(office.location)
  }
  return ({ town, place, location }: Office) => {
    if (town && ids.has(town) || place && ids.has(place)) return true
    if (town?.startsWith('town:')) return false
    const { name, state } = readTown(location)
    return state ? names.has(name + '|' + state) || names.has(name + '|') : names.has(name + '|any')
  }
}

/** The offices within a distance and a map area; null is no limit. */
function within(rows: Candidate[], radius: number | null, area: ViewBounds | null, near: Near | undefined, moved: boolean) {
  const close = (r: Candidate) => radius === null || r.distance <= radius
  // An office with no point yet cannot be measured. It stays in the list and
  // its row says so; where the list holds every town's offices, only when its
  // town is the picked one or has an office within the distance. A point the
  // person set is not a town: only offices that can be measured are near it.
  const unplaced = !near || radius === null ? () => true
    : moved ? () => false : townsAround(near, rows.filter(r => r.point && close(r)))
  return rows.filter(r => r.point ? close(r) && inArea(r.point, area) : unplaced(r.office))
}

const NO_PLANS: readonly string[] = []

export function useListing({ on, offices, pins, total, active, pending, plans = NO_PLANS, town, near, outlines, session, full }: Search): Listing {
  const [hash, setHash] = useMapHash()
  const [sort, setSort] = useState<Sort>('distance')
  const [custom, setCustom] = useState<Position | null>(null)
  const [chosenArea, setArea] = useState<ViewBounds | null>(null)
  const [registry, setRegistry] = useState({ session, letters: new Map<number, string>() })
  const searched = (outlines ?? []).join() || town
  const [last, setLast] = useState({ on, searched })
  if (last.on !== on || last.searched !== searched) {
    setLast({ on, searched })
    // Another place is measured from its own center.
    setCustom(null)
    if (last.on !== on) {
      setArea(null)
      setSort('distance')
      setRegistry({ session, letters: new Map() })
    }
  }
  // Past the cap the page holds only part of the matches, so a ring or the
  // map area would count and draw only that part: both wait until a filter
  // brings every match onto the page, and the page says so.
  const capped = active && total > offices.length
  const area = capped ? null : chosenArea
  const radius = capped ? null : hash.within
  const moved = custom !== null
  // A search can finish before its coordinates. Only allocate permanent letters
  // when both answers belong to this search, including its unplaced rows.
  const ready = !pending && pins.status !== 'loading' && pins.status !== 'idle'
  const start = useMemo(() => near ? { point: near.point, label: near.label, middle: false, wide: false }
    : pins.points.length ? startOf(town, pins.points) : null, [near, town, pins.points])
  const origin = custom ?? start?.point ?? null
  const { rows: base, letters } = useMemo(() =>
    candidates(offices, pins.points, origin, registry.letters, plans, near ? radius : null), [offices, pins.points, origin, registry.letters, plans, near, radius])
  if (registry.session !== session) {
    setRegistry({ session, letters: new Map() })
  } else if (ready && letters.size !== registry.letters.size) setRegistry({ session, letters })

  const onlyTaking = !!full && hash.taking
  const { eligible, rows } = useMemo(() => {
    const eligible = within(base, radius, area, near, moved)
    return { eligible, rows: order(onlyTaking ? eligible.filter(r => taking(r.office)) : eligible, sort, plans) }
  }, [base, radius, area, near, moved, onlyTaking, sort, plans])

  const wanted = onlyTaking ? base.filter(r => taking(r.office)) : base
  const unplaced = (list: Candidate[]) => list.filter(r => !r.point).length
  const away = near && radius !== null && ready ? unplaced(wanted) - unplaced(rows) : 0
  // What the reader would then see. The towns around a distance come from every office, taking new patients or not.
  const count = (r: number | null, box: ViewBounds | null) =>
    within(base, r, box, near, moved).filter(o => !onlyTaking || taking(o.office)).length
  const none = ready && rows.length === 0
  const wider = none && near && radius !== null
    ? RADII.filter(n => n > radius).map(n => ({ miles: n, count: count(n, area) })).find(w => w.count > 0) : undefined
  const offer = none ? [
    // Around a place, taking the distance away makes the place a filter again: only the server knows how many
    // that lists (the page's own offer).
    { label: 'Within ' + radius + ' mi', count: radius !== null && !near ? count(null, area) : 0, onDrop: () => setHash({ within: null, card: [] }) },
    { label: 'Map area', count: area ? count(radius, null) : 0, onDrop: () => setArea(null) },
  ].find(o => o.count > 0) : undefined

  return {
    rows, eligible, onlyTaking, ready, capped, radius, area, setArea, sort, setSort, origin, start, moved, away, wider, offer,
    moveTo(point) {
      setCustom(point)
      // A new starting point re-deals the letters in the new list order.
      setRegistry({ session, letters: new Map() })
    },
  }
}
