import type { AgeBand, OfficeSearchField, SavedFilterPayload } from '../../lib/types'
import type { RecentFilterCombo } from '../../lib/useSettings'
import type { TagPick } from '../../lib/directory'
import { AGE_BAND_LABEL, savedAgeBand } from '../../lib/savedFilters'
import { parseTagWire, savedTagWires, tagPickWord } from '../../lib/searchTags'
import { placeWord } from '../../lib/places'

/*
 * A search in words, for the Recent and Saved pop-overs and the saved-search
 * rows in Settings ("Cardiology · Northfield Health Plan · Taking
 * new patients"). One vocabulary with the filter bar and
 * the chip row, so an entry reads as the search it was.
 */

/** Plain names for what the name box searched. */
export const FIELD_WORD: Record<OfficeSearchField, string> = {
  provider_name: 'Name',
  person: 'Doctor or NPI',
  phone: 'Phone',
  fax: 'Fax',
  notes: 'Notes',
}

/** Said once when an old saved search with both old age flags on is
 *  applied: it matched nothing, so the age is dropped. */
export const BOTH_AGES_NOTE =
  'This saved search asked for children and adults at once, which matched nothing. The age filter was removed.'

interface SearchShape {
  name: string
  searchField?: OfficeSearchField | string
  specialty: string[]
  subspecialties: string[]
  /** Release1 tag picks ("Procedure: Allergy
   *  Immunotherapy"; an `any` pick reads by name alone). */
  tags?: TagPick[]
  insurances: string[]
  locations: string[]
  ageBand: AgeBand | null
  spanish: boolean
  newPatients: boolean
  showUnknown: boolean
  includeClosed: boolean
}

/** Long lists collapse to a count, so "4 plans" never reads as the whole set
 *  cut short. */
function list(values: string[], noun: string): string | null {
  if (!values.length) return null
  if (values.length > 3) return `${values.length} ${noun}`
  return values.join(', ')
}

/* A location reads as the picker names it: a typed id
   by the label the "Town or county" list last gave it ("Whiteaker
   (Eugene)"), an old text value as it was typed, and an id the list never
   named as a plain word ("a town") -- never the id. */
const locationLabel = (value: string): string => placeWord(value)

/** Each part of a search, most telling first. */
export function searchParts(s: SearchShape): string[] {
  const parts: string[] = []
  if (s.specialty.length) parts.push(s.specialty.join(', '))
  const name = s.name.trim()
  if (name) {
    const field = (s.searchField ?? 'provider_name') as OfficeSearchField
    parts.push(field === 'provider_name' ? `“${name}”` : `${FIELD_WORD[field] ?? 'Name'} “${name}”`)
  }
  // Release1 shapes carry tags instead of subspecialties.
  const tagWords = (s.tags ?? []).map(tagPickWord)
  for (const p of [
    tagWords.length ? list(tagWords, 'tags') : list(s.subspecialties, 'subspecialties'),
    list(s.insurances, 'plans'),
    list(s.locations.map(locationLabel), 'places'),
  ]) if (p) parts.push(p)
  if (s.ageBand) parts.push(AGE_BAND_LABEL[s.ageBand])
  if (s.spanish) parts.push('Spanish spoken')
  if (s.newPatients) parts.push(s.showUnknown ? 'Taking new patients' : 'Taking new patients (recorded only)')
  if (s.includeClosed) parts.push('Includes closed offices')
  return parts
}

export function comboParts(c: RecentFilterCombo): string[] {
  // A tags entry reads its parsed picks; an old entry without tags reads
  // its subspecialties.
  const tags = (c.tags ?? [])
    .map(parseTagWire)
    .filter((pick): pick is TagPick => pick !== null)
  return searchParts({ ...c, tags })
}

export function payloadParts(p: SavedFilterPayload): string[] {
  // `tags` wires read with their type; unknowns drop.
  const tags = savedTagWires(p)
    .map(parseTagWire)
    .filter((pick): pick is TagPick => pick !== null)
  return searchParts({
    name: p.name ?? '',
    searchField: p.search_field,
    specialty: p.specialty ?? [],
    subspecialties: p.subspecialties ?? [],
    tags,
    insurances: p.insurances ?? [],
    locations: p.locations ?? [],
    ageBand: savedAgeBand(p).band,
    spanish: Boolean(p.spanish),
    newPatients: p.new_patients !== false,
    showUnknown: p.show_unknown !== false,
    includeClosed: Boolean(p.include_closed),
  })
}

/** A saved search in one line; "Every office" when it narrows nothing. */
export const payloadSummary = (p: SavedFilterPayload): string =>
  payloadParts(p).join(' · ') || 'Every office'
