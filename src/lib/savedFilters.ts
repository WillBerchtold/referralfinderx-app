import type { AgeBand, SavedFilterPayload } from './types'
import type { TagPick } from './directory'
import { parseTagWire, payloadTagWires, tagPickWord } from './searchTags'

/** The chip words for the two bands, shared by the saved-filter summary and the Search page. */
export const AGE_BAND_LABEL: Record<AgeBand, string> = {
  child: 'Child (under 18)',
  adult: 'Adult (18 and over)',
}

/**
 * The band a saved filter applies as. Saved searches keep the band only
 * (`age_band`); one saved by an earlier version carries the old flags, which
 * translate: `pedi_only` is the Child chip, `adult_only` the Adult chip, and
 * both together are removed (`removedBoth`, so the page can say so once). A
 * saved `age_band` wins over stray old flags; any other value is no band.
 */
export function savedAgeBand(payload: SavedFilterPayload): { band: AgeBand | null; removedBoth: boolean } {
  const saved = payload.age_band
  if (saved === 'child' || saved === 'adult') return { band: saved, removedBoth: false }
  if (saved !== undefined && saved !== null) return { band: null, removedBoth: false }
  if (payload.pedi_only && payload.adult_only) return { band: null, removedBoth: true }
  if (payload.pedi_only) return { band: 'child', removedBoth: false }
  if (payload.adult_only) return { band: 'adult', removedBoth: false }
  return { band: null, removedBoth: false }
}

/**
 * A saved filter, in words.
 *
 * A list of names only would leave what a filter actually matched unknowable
 * until you applied it and read the chip bar -- "Pedi BH" is a guess
 * about its author's intent, not a description. Names stay useful; this is what
 * makes them checkable.
 *
 * Long value lists collapse to a count rather than truncating: "4 locations" is
 * honest at a glance, where "Waukesha, New Berlin, War…" reads as the whole set
 * to anyone skimming.
 */
export function describeSavedFilter(payload: SavedFilterPayload): string[] {
  const parts: string[] = []

  const list = (label: string, values: string[] | undefined, collapseAt = 3) => {
    if (!values || values.length === 0) return
    if (values.length > collapseAt) {
      parts.push(`${values.length} ${label.toLowerCase()}s`)
      return
    }
    parts.push(`${label}: ${values.join(', ')}`)
  }

  // Which field was searched matters as much as the term: “555” under Phone and
  // “555” under Notes are different filters that would otherwise read alike.
  if (payload.name?.trim()) {
    const FIELD_LABEL: Record<string, string> = {
      provider_name: 'Name', phone: 'Phone', fax: 'Fax', notes: 'Notes',
    }
    // Absent on filters saved before the selector existed, which searched the
    // provider name.
    parts.push(`${FIELD_LABEL[payload.search_field ?? 'provider_name'] ?? 'Name'} “${payload.name.trim()}”`)
  }
  list('Specialty', payload.specialty)
  // A saved filter's tags read with their type
  // ("Tags: Procedure: Allergy Immunotherapy"); an old filter's
  // `subspecialties` read as `any` picks under today's "Tags" label.
  const tagPicks = payloadTagWires(payload)
    .map(parseTagWire)
    .filter((pick): pick is TagPick => pick !== null)
  if (tagPicks.length) list('Tags', tagPicks.map(tagPickWord))
  else list('Tags', payload.subspecialties)
  list('Insurance', payload.insurances)
  list('Location', payload.locations)

  // The band in the chip's own words; an old filter's flags read as the
  // chips they become when applied (and both together as nothing).
  const { band } = savedAgeBand(payload)
  if (band) parts.push(AGE_BAND_LABEL[band])
  if (payload.spanish) parts.push('Spanish')
  // New patients and Show unknown are both on by default, so only the
  // non-default state is worth naming -- the author turned it off on purpose.
  if (payload.new_patients === false) parts.push('Including offices not taking new patients')
  if (payload.show_unknown === false) parts.push('Hiding unknown')
  // Off by default, so it only ever appears when the author deliberately
  // turned it on -- which makes it worth naming.
  if (payload.include_closed) parts.push('Including closed')

  return parts.length ? parts : ['No criteria — matches every provider']
}
