import type { Office, OfficePoint } from '../lib/types'
import type { ViewBounds } from './view'

export type Position = Pick<OfficePoint, 'lon' | 'lat'>
export type Sort = 'distance' | 'name' | 'taking'
export interface Candidate {
  office: Office
  point?: OfficePoint
  letter: string
  distance: number
}

/** A to Z for the first 26 offices; past Z an office has no letter, never a numeral. */
export function letterAt(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : ''
}

const radians = Math.PI / 180
export function miles(a: Position, b: Position) {
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lon - a.lon) * radians / 2) ** 2
  return 3958.76 * 2 * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function formatted(number: string) {
  const digits = number.replace(/\D/g, '')
  return digits.length === 10 ? digits.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3') : number || 'Unknown'
}

export function taking(o: Office) {
  return !o.is_closed && o.new_patients === 'accepted'
}

export function intake(o: Office) {
  if (o.is_closed) return 'Closed'
  if (taking(o)) return 'Taking new patients'
  return o.new_patients === 'declined' ? 'Existing patients only' : 'New patients: not sure'
}

export function inArea(p: Position | undefined, area: ViewBounds | null) {
  if (!area) return true
  const [[w, s], [e, n]] = area
  return !!p && p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n
}

/** Whether an office is confirmed for the picked plans: it accepts at least one of them, as the search itself matches. */
export function confirmed(office: Office, plans: readonly string[]) {
  return plans.some(plan => office.insurance[plan] === 'accepted')
}

/** The list's order. With plans picked, the offices confirmed for them come first, then the rest, each in the chosen order. */
export function order(rows: Candidate[], sort: Sort, plans: readonly string[] = []) {
  return [...rows].sort((a, b) => {
    const known = Number(confirmed(b.office, plans)) - Number(confirmed(a.office, plans))
    if (known) return known
    if (sort === 'name') return a.office.provider_name.localeCompare(b.office.provider_name) || a.office.id - b.office.id
    const priority = sort === 'taking' ? Number(taking(b.office)) - Number(taking(a.office)) : 0
    return priority || a.distance - b.distance || a.office.id - b.office.id
  })
}

/** The list's rows, each with its distance and letter. `within`: the letters are for the offices no farther than this. */
export function candidates(offices: Office[], points: OfficePoint[], origin: Position | null, letters: Map<number, string>, plans: readonly string[] = [], within: number | null = null) {
  const lookup = new Map(points.map(p => [p.id, p]))
  const rows = offices.map(office => {
    const point = lookup.get(office.id)
    return { office, point, distance: origin && point ? miles(origin, point) : Infinity, letter: letters.get(office.id) ?? '' }
  })
  const next = new Map(letters)
  for (const row of order(rows, 'distance', plans)) {
    // An office not on the map gets no letter: there is nothing to point at.
    if (!next.has(row.office.id) && row.point && (within === null || row.distance <= within)) {
      row.letter = letterAt(next.size)
      next.set(row.office.id, row.letter)
    }
  }
  return { rows, letters: next }
}

export function street(row: Candidate) {
  return row.point?.address || row.office.address_line || ''
}

export function building(row: Candidate) {
  return street(row).split(',')[0].trim()
}
