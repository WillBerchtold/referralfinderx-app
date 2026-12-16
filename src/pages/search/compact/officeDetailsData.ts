import { visibleColumnDefs, type ColumnDef, type ColumnKey } from '../../../lib/columns'
import { placeBuilding, type PersonRef, type PlaceOffice, type PlaceRecordData } from '../../../lib/directory'
import type { CompactOffice } from '../../../lib/compactResults'
import type { RecordCache, RecordKind } from './listState'

/**
 * The details block's three adapters: what an
 * open office shows under "People at this office" and its Address line, read
 * from a snapshot of the page's record cache. Pure -- the block itself starts
 * the reads `readsFor` names; nothing here reads.
 *
 *   place office (By group)            → fromPlace: one place read
 *   group's office with no place, lone → fromLone: the node's people, or one
 *                                         office read when the node's list
 *                                         was cut short
 *   Every office row                   → fromRow: the office read, then the
 *                                         place read when it has a place
 */

/** One office of the building that is not a match of this search, behind
 *  the "N others in this building" fold. */
export interface OtherOffice { id: number; name: string; specialty: string; people: PersonRef[] }

/** How an other office is named in the fold: its practice or
 *  office name, then " · {specialty}" unless the name already says the
 *  specialty (any case) -- so two offices of one practice never read alike. */
export function otherOfficeName(o: Pick<OtherOffice, 'name' | 'specialty'>): string {
  const specialty = (o.specialty ?? '').trim()
  if (!specialty || o.name.toLowerCase().includes(specialty.toLowerCase())) return o.name
  return `${o.name} · ${specialty}`
}

export type PeopleBlock =
  | { state: 'loading' }
  | { state: 'error'; retry: () => void }
  | { state: 'ready'; here: PersonRef[]; count: number; others: OtherOffice[]; othersCount: number }

export interface DetailsModel {
  /** Address lines, [] = no Address line. */
  address: string[]
  people: PeopleBlock
  /** PersonSheet's placeId; 0 when the office has no place. */
  placeId: number
  /** Every office only: the office's people are in, but its building's read
   *  failed (no address lines, no others yet). "Try again" reads the place
   *  again. Absent otherwise. */
  retryPlace?: () => void
}

export interface NeededRead { kind: RecordKind; id: number }

const trimmed = (lines: readonly (string | null | undefined)[]): string[] =>
  lines.map((l) => (l ?? '').trim()).filter(Boolean)

/** One each, in order. */
function dedupe(people: readonly PersonRef[]): PersonRef[] {
  const seen = new Set<number>()
  const out: PersonRef[] = []
  for (const p of people) if (!seen.has(p.id)) {
    seen.add(p.id)
    out.push(p)
  }
  return out
}

/**
 * The people of one office of a building, from the building's record: `here`
 * = that office's own people (one each); `others` = the building's offices
 * that are not matches of this search (matched siblings are their own cards
 * or rows, so never folded here, and their people never count as this
 * office's), each without anyone already listed, empty ones dropped.
 * Not `placePeople(record, new Set([office.id]))` + filtering: that
 * record-order dedupe could hide a person who also works at a matched sibling.
 */
export function officePeopleAtPlace(record: PlaceRecordData, officeId: number, matchedIds: ReadonlySet<number>):
  { here: PersonRef[]; count: number; others: OtherOffice[]; othersCount: number } {
  const own = record.offices.find((o) => o.id === officeId)
  const here = own ? dedupe(own.people) : []
  const count = own ? own.people_count : here.length
  const seen = new Set(here.map((p) => p.id))
  const others: OtherOffice[] = []
  let othersCount = 0
  for (const o of record.offices) {
    if (o.id === officeId || matchedIds.has(o.id)) continue
    const people: PersonRef[] = []
    for (const p of o.people) if (!seen.has(p.id)) {
      seen.add(p.id)
      people.push(p)
    }
    if (people.length === 0) continue
    others.push({ id: o.id, name: o.practice?.name || o.name, specialty: o.specialty, people })
    othersCount += people.length
  }
  return { here, count, others, othersCount }
}

/** Building, street, then "Town, ST 53100" -- the city line left out when the
 *  street already names the town (the `placeAddress` rule). */
function buildingLines(
  place: { name: string; address_line: string; town: string; state: string; postal_code: string },
  street: string,
): string[] {
  const town = place.town.trim()
  const s = street.trim()
  const cityLine = [town, [place.state.trim(), place.postal_code.trim()].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ')
  const withCity = town && s.toLowerCase().includes(town.toLowerCase()) ? '' : cityLine
  return trimmed([placeBuilding(place), s, withCity])
}

/** The record as the adapter reads it: when the place's record does not hold
 *  this office (it moved since the search ran), the tree node's own people
 *  stand in for it, so "here" is never empty by accident and nobody in it is
 *  folded under "others" as well. */
function withOwnOffice(record: PlaceRecordData, office: CompactOffice): PlaceRecordData {
  const node = office.node
  if (!node || record.offices.some((o) => o.id === office.id)) return record
  const stand = { id: node.id, name: node.name, practice: node.practice, specialty: node.specialty, people: node.people, people_count: node.people_count } as PlaceOffice
  return { ...record, offices: [stand, ...record.offices] }
}

/** An office in a place (By group): one place read, people scoped to this office. */
export function fromPlace(office: CompactOffice, matchedIds: ReadonlySet<number>, cache: RecordCache): DetailsModel {
  const place = office.place!
  const node = office.node
  const street = node?.own_address && node.address_line ? node.address_line : place.address_line
  const address = buildingLines(place, street)
  const entry = cache.place(place.id)
  let people: PeopleBlock
  if (!entry || entry.state === 'loading') people = { state: 'loading' }
  else if (entry.state === 'error') people = { state: 'error', retry: () => cache.retry('place', place.id) }
  else people = { state: 'ready', ...officePeopleAtPlace(withOwnOffice(entry.data, office), office.id, matchedIds) }
  return { address, people, placeId: place.id }
}

/** True when the node's people list was cut short (at most 5 arrive). */
const loneNeedsRead = (office: CompactOffice): boolean =>
  Boolean(office.node && office.node.people_count > office.node.people.length)

/** A group's office with no place, or an office with no group: the node's
 *  people, or one office read only when the node's list was cut short. Never
 *  an "others" line (no building). */
export function fromLone(office: CompactOffice, cache: RecordCache): DetailsModel {
  const node = office.node!
  const address = trimmed([node.address_line, node.location])
  if (!loneNeedsRead(office)) {
    return {
      address,
      people: { state: 'ready', here: dedupe(node.people), count: node.people_count, others: [], othersCount: 0 },
      placeId: 0,
    }
  }
  const entry = cache.office(office.id)
  let people: PeopleBlock
  if (!entry || entry.state === 'loading') people = { state: 'loading' }
  else if (entry.state === 'error') people = { state: 'error', retry: () => cache.retry('office', office.id) }
  else people = { state: 'ready', here: dedupe(entry.data.people), count: entry.data.people_count, others: [], othersCount: 0 }
  return { address, people, placeId: 0 }
}

/** Every office: the office read, then its building's read when it has one. */
export function fromRow(office: CompactOffice, matchedIds: ReadonlySet<number>, cache: RecordCache): DetailsModel {
  const row = office.row
  const oe = cache.office(office.id)
  if (!oe || oe.state === 'loading') return { address: [], people: { state: 'loading' }, placeId: 0 }
  if (oe.state === 'error') {
    return { address: [], people: { state: 'error', retry: () => cache.retry('office', office.id) }, placeId: 0 }
  }
  const data = oe.data
  const here = dedupe(data.people)
  const ready = { state: 'ready' as const, here, count: data.people_count, others: [] as OtherOffice[], othersCount: 0 }
  if (!data.place) return { address: [], people: ready, placeId: 0 }
  const placeId = data.place.id
  const pe = cache.place(placeId)
  if (pe?.state === 'ready') {
    const record = pe.data
    const { others } = officePeopleAtPlace(record, office.id, matchedIds)
    // Anyone the office read lists is "here", never folded as well.
    const ids = new Set(here.map((p) => p.id))
    const kept = others
      .map((o) => ({ ...o, people: o.people.filter((p) => !ids.has(p.id)) }))
      .filter((o) => o.people.length > 0)
    return {
      address: buildingLines(record, record.address_line),
      people: { ...ready, others: kept, othersCount: kept.reduce((n, o) => n + o.people.length, 0) },
      placeId,
    }
  }
  if (pe?.state === 'error') {
    return { address: [], people: ready, placeId, retryPlace: () => cache.retry('place', placeId) }
  }
  // Waiting for the building: its name and the town meanwhile.
  return { address: trimmed([data.place.name, row?.location]), people: ready, placeId }
}

/** The adapter for an office's source. */
export function detailsModel(office: CompactOffice, matchedIds: ReadonlySet<number>, cache: RecordCache): DetailsModel {
  if (office.source === 'place' && office.place) return fromPlace(office, matchedIds, cache)
  if (office.source === 'row') return fromRow(office, matchedIds, cache)
  return fromLone(office, cache)
}

/** The reads to start now (in order) -- what `ensure` is called with. */
export function readsFor(office: CompactOffice, cache: RecordCache): NeededRead[] {
  if (office.source === 'place' && office.place) {
    return cache.place(office.place.id) === undefined ? [{ kind: 'place', id: office.place.id }] : []
  }
  if (office.source === 'row') {
    const oe = cache.office(office.id)
    if (oe === undefined) return [{ kind: 'office', id: office.id }]
    if (oe.state === 'ready' && oe.data.place && cache.place(oe.data.place.id) === undefined) {
      return [{ kind: 'place', id: oe.data.place.id }]
    }
    return []
  }
  return loneNeedsRead(office) && cache.office(office.id) === undefined ? [{ kind: 'office', id: office.id }] : []
}

/** The Office list already says these (or the face does): never repeated as
 *  a picked column's line. */
const SHOWN_ELSEWHERE: ReadonlySet<ColumnKey> = new Set<ColumnKey>([
  'provider_name', 'location', 'phone', 'fax', 'website', 'new_patients', 'pedi', 'spanish', 'verified_at',
])

/** Every office: the account's picked columns not shown elsewhere, in
 *  the account's order -- currently specialty, subspecialty and booking delay;
 *  never a plan (each searched plan has its own line). */
export function extraColumnsOf(selected: readonly ColumnKey[], activeInsurances: string[]): ColumnDef[] {
  return visibleColumnDefs(selected, activeInsurances).filter(
    (c) => !SHOWN_ELSEWHERE.has(c.key) && !c.key.startsWith('insurance:'),
  )
}
