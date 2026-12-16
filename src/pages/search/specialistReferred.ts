import { createContext, useContext } from 'react'
import { specialtyList } from '../../lib/specialtyNames'
import type { SpecialtyName } from '../../lib/types'

/**
 * "Usually referred by a specialist". Some specialties are almost always reached through another
 * specialist's referral rather than primary care's -- Neuro Ophthalmology
 * after an eye exam and a neurology workup. They are never hidden; wherever a
 * specialty is chosen or read, the app says so quietly, in the API's own
 * words: `Usually referred by a specialist (ophthalmology or neurology)`.
 *
 * The API marks every specialty object `GET /specialties` returns (and any
 * specialty object nested in a directory row or the office read) with
 * `specialist_referred: { referred_by, note } | null`. This module reads that
 * field and nothing else: the engine's list and its matching rules (key,
 * name, other names, any case) are the API's, so the app never keeps a second
 * copy that could drift.
 *
 * The field is read through `referralOf`, which checks its shape, rather than
 * through a typed property: the answer is the server's, and a row from an API
 * that predates the field (no field) or sends `null` reads as "no note", never as an
 * error.
 *
 * Shown to every clinic user: the API sends no clinic kind that would say
 * otherwise.
 */
export interface SpecialistReferral {
  referred_by: string
  note: string
}

/** The `specialist_referred` field on any specialty object, or null when it is absent, null or malformed. */
export function referralOf(x: unknown): SpecialistReferral | null {
  if (!x || typeof x !== 'object') return null
  const field = (x as { specialist_referred?: unknown }).specialist_referred
  if (!field || typeof field !== 'object') return null
  const { referred_by: by, note } = field as { referred_by?: unknown; note?: unknown }
  if (typeof note !== 'string' || !note.trim()) return null
  return { referred_by: typeof by === 'string' ? by : '', note: note.trim() }
}

/** What a specialty's name and id resolve to: its note, or null. */
export type SpecialistNoteLookup = (name: string, id?: number | null) => string | null

const NO_NOTES: SpecialistNoteLookup = () => null

const key = (name: string) => name.trim().toLowerCase()

/**
 * The lookup for a page, from the catalog rows it already read
 * (`GET /specialties`, and `GET /subspecialties` if those rows carry the
 * field): by the row's id first (a `GET /specialties` row's `id`), then by
 * its name, ignoring case. A row is `{ value, id?, specialist_referred? }`.
 */
export function specialistNoteLookup(...lists: ReadonlyArray<readonly unknown[] | null | undefined>): SpecialistNoteLookup {
  const byId = new Map<number, string>()
  const byName = new Map<string, string>()
  for (const list of lists) {
    for (const row of list ?? []) {
      const referral = referralOf(row)
      if (!referral) continue
      const { id, value, name } = row as { id?: unknown; value?: unknown; name?: unknown }
      if (typeof id === 'number' && !byId.has(id)) byId.set(id, referral.note)
      const label = typeof value === 'string' ? value : typeof name === 'string' ? name : ''
      if (label.trim() && !byName.has(key(label))) byName.set(key(label), referral.note)
    }
  }
  if (byId.size === 0 && byName.size === 0) return NO_NOTES
  return (name, id) => (id != null ? byId.get(id) : undefined) ?? byName.get(key(name)) ?? null
}

/** One specialty a face or record reads, and its note. */
export interface SpecialistNote {
  name: string
  note: string
}

/**
 * The notes for a list of specialty names as an office carries them (the
 * main one first, as drawn): each name's own `specialist_referred` field when the API nested it
 * in the row, else the page's lookup. One line per distinct note, in the
 * list's order, so two names with the same referrer do not say it twice.
 */
export function specialistNotes(
  names: ReadonlyArray<SpecialtyName | { name: string; id?: number | null }>,
  lookup: SpecialistNoteLookup,
): SpecialistNote[] {
  const out: SpecialistNote[] = []
  for (const spec of names) {
    const note = referralOf(spec)?.note ?? lookup(spec.name, (spec as { id?: number | null }).id)
    if (note && !out.some((n) => n.note === note)) out.push({ name: spec.name, note })
  }
  return out
}

/**
 * The record's note lines: what the
 * office does -- its specialties, then its tags (Neuro Ophthalmology is a
 * subspecialty in the engine's list) -- and one line per distinct note.
 * With more than one name on the record each line says which name it is
 * for ("Neuro-ophthalmology: Usually referred by ..."). Both record heads
 * draw these directly under their specialty line, above the green rule:
 * the record's own (RecordHeader) and Search's drawer band.
 */
export function recordNoteLines(
  office: { specialties?: SpecialtyName[] | null; specialty?: string | null; subspecialty?: string | null },
  lookup: SpecialistNoteLookup,
): string[] {
  const tags = (office.subspecialty ?? '').split(',').map((v) => v.trim()).filter(Boolean)
  const names = [...specialtyList(office), ...tags.map((name) => ({ name, main: false }))]
  return specialistNotes(names, lookup).map((n) => (names.length > 1 ? `${n.name}: ${n.note}` : n.note))
}

/**
 * Search's lookup, for the result rows it draws (CompactGroups and
 * CompactOffices sit several components below the page that read the
 * catalog). Outside Search -- a test, the gallery -- no note is found.
 */
export const SpecialistNotesContext = createContext<SpecialistNoteLookup>(NO_NOTES)

export const useSpecialistNoteLookup = (): SpecialistNoteLookup => useContext(SpecialistNotesContext)
