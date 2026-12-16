import type { SpecialtyName } from './types'

/**
 * Reading several specialties. `specialties` is the server list (main
 * first); when it is absent the record's own `specialty` text stands in as
 * the single main name, so held clinics and older rows read as one
 * specialty.
 */

type SpecialtySource = {
  specialties?: SpecialtyName[] | null
  specialty?: string | null
}

/** The server list, or the `specialty` text as the single main name. */
export function specialtyList(x: SpecialtySource): SpecialtyName[] {
  if (x.specialties) return x.specialties
  const text = x.specialty?.trim()
  return text ? [{ name: text, main: true }] : []
}

/** A copy with the main name first; the rest keep their order. */
function mainFirst(list: SpecialtyName[]): SpecialtyName[] {
  return [...list].sort((a, b) => Number(b.main) - Number(a.main))
}

/** Read-view names: "Hematology · Oncology", the main one first. */
export function namesLine(list: SpecialtyName[]): string {
  return mainFirst(list)
    .map((s) => s.name)
    .join(' · ')
}

/** CSV cell: "Hematology; Oncology", the main one first. */
export function csvCell(list: SpecialtyName[]): string {
  return mainFirst(list)
    .map((s) => s.name)
    .join('; ')
}

/** The "Main" mark shows only from two names. */
export function showsMain(list: SpecialtyName[]): boolean {
  return list.length >= 2
}
