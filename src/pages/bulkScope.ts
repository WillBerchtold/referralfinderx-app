import { api } from '../lib/api'
import {
  placeTitle,
  type DirectoryEntry, type GroupPractice, type GroupRecordData, type OfficeNode,
  type PlaceOffice, type PlaceRecordData,
} from '../lib/directory'
import type { Office } from '../lib/types'
import type { CompactOffice } from '../lib/compactResults'
import { specialtyList } from '../lib/specialtyNames'

/**
 * "Suggest a change for these 12 offices":
 * the directory is group → practice → place → office, and a person can
 * suggest one change for every office under any of the first three. This
 * module says which offices those are -- from what the screen already holds,
 * and, only when the person asks for every office under the node, from ONE
 * read made then (never one per office). The change itself is the existing
 * `bulk_update` request; nothing here writes.
 */

export type NodeLevel = 'group' | 'practice' | 'place' | 'office'

/** The fields bulk edit can set whose current value a row may already carry.
 *  Absent from `known` means "not read", never "empty". The region is not
 *  one: a town picked from the list brings its county. */
export type KnownKey =
  | 'specialty' | 'subspecialty' | 'location' | 'phone' | 'fax' | 'website'
  | 'booking_delay' | 'new_patients' | 'spanish' | 'notes'

export const AGES_NOT_RECORDED = 'Ages not recorded'

/** One office a bulk change can reach, with the answers already in hand. */
export interface BulkOffice {
  id: number
  /** What the screen called it: the practice's name where it has one. */
  name: string
  town: string
  specialty: string
  /** Several specialties, the main one first. */
  specialties: string[]
  is_closed: boolean
  known: Partial<Record<KnownKey, string>>
  /** Only from a full office row (`/offices`); absent means not read. */
  ages_text?: string
  holds_programs?: boolean
  insurance?: Record<string, string>
}

/** What "these offices" are, and how to reach the rest of the node. */
export interface BulkScope {
  level: NodeLevel
  /** The node's own name: "Sample Health Group", "Cardiovascular Institute", "Sheboygan". */
  name: string
  /** The specialty the search asked for, or "" when none. */
  searched: string
  /** The offices under the node that the search showed -- the default set.
   *  null when no search led here (a record page). */
  matched: BulkOffice[] | null
  /** Every office under the node, when the screen already holds them all
   *  (a place's record lists its offices). */
  all: BulkOffice[] | null
  /** How many offices the node holds, when known without a read. */
  total: number | null
  /** One read, made only when the person asks for every office. */
  loadAll: (() => Promise<BulkOffice[]>) | null
}

/** A full `/offices` row: everything is known. */
export function fromOffice(o: Office, name = o.provider_name, town = o.location): BulkOffice {
  return {
    id: o.id,
    name,
    town,
    specialty: o.specialty,
    specialties: specialtyList(o).map((s) => s.name),
    is_closed: o.is_closed,
    known: {
      specialty: o.specialty, subspecialty: o.subspecialty, location: o.location,
      phone: o.phone, fax: o.fax, website: o.website, booking_delay: o.booking_delay,
      new_patients: o.new_patients, spanish: o.spanish, notes: o.notes,
    },
    ages_text: o.ages_text || AGES_NOT_RECORDED,
    holds_programs: (o.age_ranges ?? []).some((r) => r.program),
    insurance: o.insurance,
  }
}

/** A tree office, filled from the search's one `/offices` join when that
 *  has it (the same row the card's answers come from). */
export function fromNode(o: OfficeNode, town: string, row?: Office): BulkOffice {
  const name = o.practice?.name || o.name
  if (row) return fromOffice(row, name, town || row.location)
  return {
    id: o.id,
    name,
    town,
    specialty: o.specialty,
    specialties: specialtyList(o).map((s) => s.name),
    is_closed: o.is_closed,
    known: { specialty: o.specialty, phone: o.phone, fax: o.fax, website: o.website, new_patients: o.new_patients },
  }
}

export function fromPlaceOffice(o: PlaceOffice, town: string): BulkOffice {
  return {
    id: o.id,
    name: o.practice?.name || o.name,
    town,
    specialty: o.specialty,
    specialties: specialtyList(o).map((s) => s.name),
    is_closed: o.is_closed,
    known: { specialty: o.specialty, phone: o.phone, fax: o.fax, website: o.website, new_patients: o.new_patients },
  }
}

type Facts = Map<number, Office> | null | undefined

function unique(offices: BulkOffice[]): BulkOffice[] {
  const seen = new Map<number, BulkOffice>()
  for (const o of offices) if (!seen.has(o.id)) seen.set(o.id, o)
  return [...seen.values()]
}

/** Every matched office of a search entry, each with its place's town. */
function entryOffices(entry: DirectoryEntry, facts: Facts, practiceId?: number): BulkOffice[] {
  const pick = (o: OfficeNode) => !o.context && (practiceId === undefined || o.practice?.id === practiceId)
  const out: BulkOffice[] = []
  for (const p of entry.places) {
    for (const o of p.offices) if (pick(o)) out.push(fromNode(o, p.town || o.location, facts?.get(o.id)))
  }
  for (const o of entry.offices ?? []) if (pick(o)) out.push(fromNode(o, o.location, facts?.get(o.id)))
  if (entry.office && pick(entry.office)) out.push(fromNode(entry.office, entry.office.location, facts?.get(entry.office.id)))
  return unique(out)
}

/**
 * Every office under a group or a practice, in one call: the directory
 * search by name matches an office through its group's or practice's own
 * name (the API's `provider_name_predicate`), so asking for the
 * node's name returns its whole subtree, and the id keeps it exact (another
 * group whose name merely contains this one is dropped). No specialty and no
 * other filter, closed offices included: "every office" means every one.
 */
export async function loadNodeOffices(
  level: 'group' | 'practice', id: number, name: string, facts?: Facts,
): Promise<BulkOffice[]> {
  const page = await api.directorySearch({
    name, search_field: 'provider_name', include_closed: true, limit: 200,
  })
  const out: BulkOffice[] = []
  for (const entry of page.rows) {
    if (level === 'group' && entry.group?.id !== id) continue
    out.push(...entryOffices(entry, facts, level === 'practice' ? id : undefined))
  }
  return unique(out)
}

// ─── From a search card ─────────────────────────────────────────────────────

export function groupScope(entry: DirectoryEntry, searched: string, facts: Facts): BulkScope {
  const group = entry.group!
  return {
    level: 'group',
    name: group.name,
    searched,
    matched: entryOffices(entry, facts),
    all: null,
    total: null,
    loadAll: () => loadNodeOffices('group', group.id, group.name, facts),
  }
}

/**
 * One opened office with no place (the foot's "Suggest a change for this
 * office"). The office is already on screen, so the scope is the
 * matched set whole — no read, no choice, the drawer opens on the one
 * office. Null when the face holds neither a node nor a row (never in the
 * app; the foot then keeps Full details and Report a problem only).
 */
export function officeScope(office: CompactOffice, searched: string, facts: Facts): BulkScope | null {
  const one = office.row
    ? fromOffice(office.row)
    : office.node
      ? fromNode(office.node, office.town || office.node.location, facts?.get(office.node.id))
      : null
  if (!one) return null
  return { level: 'office', name: one.name, searched, matched: [one], all: null, total: 1, loadAll: null }
}

/** How many offices a scope's button names before anything is read. */
export function scopeCount(scope: BulkScope): number | null {
  return scope.matched?.length ?? scope.all?.length ?? scope.total
}

// ─── From a record page ─────────────────────────────────────────────────────

export function groupRecordScope(data: GroupRecordData): BulkScope {
  // The places' own counts add up to the group's offices only when every
  // place is listed; otherwise the number waits for the read.
  const total = data.places.length > 0 && data.places.length === data.places_total
    ? data.places.reduce((n, p) => n + p.office_count, 0)
    : null
  return {
    level: 'group',
    name: data.name,
    searched: '',
    matched: null,
    all: null,
    total,
    loadAll: () => loadNodeOffices('group', data.id, data.name),
  }
}

export function practiceRecordScope(practice: GroupPractice): BulkScope {
  return {
    level: 'practice',
    name: practice.name,
    searched: '',
    matched: null,
    all: null,
    total: practice.office_count,
    loadAll: () => loadNodeOffices('practice', practice.id, practice.name),
  }
}

export function placeRecordScope(data: PlaceRecordData): BulkScope {
  const all = data.offices.map((o) => fromPlaceOffice(o, data.town))
  return {
    level: 'place',
    name: placeTitle(data),
    searched: '',
    matched: null,
    all,
    total: all.length,
    loadAll: null,
  }
}

/** "these 12 offices", "this office", "every office here". */
export function officesPhrase(n: number | null): string {
  if (n === null) return 'every office here'
  return n === 1 ? 'this office' : `these ${n} offices`
}
