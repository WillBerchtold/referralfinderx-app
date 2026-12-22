import { placeLabels, townOfPlaceId } from './places'
import type { PlaceAliasId, PlaceOption, TownId } from './types'

/*
 * A town picked in a form's Town field (components/TownField), what an
 * office write sends for it, and the API's three sentences for a town it
 * cannot use.
 */

/** A town picked from the list, as a form keeps it and an office write sends it. */
export interface TownPick {
  town: TownId
  place: PlaceAliasId | null
  /** As the picker shows it ("Whiteaker (Eugene)", "Jefferson, WI"). */
  label: string
  /** The office's town text the API will store (no state tail). */
  location: string
  /** The county the town is in, in words; '' when the list does not say. */
  county: string
}

const STATE_TAIL = /, [A-Z]{2}$/

const countyKey = (id: string | null | undefined) => (!id ? '' : id.startsWith('county:') ? id : `county:${id}`)

/** The pick an option id names, read from the options; null for an id not in them. */
export function townPickOf(id: string, options: readonly PlaceOption[]): TownPick | null {
  const o = options.find((x) => x.id === id)
  if (!o || (o.kind !== 'town' && o.kind !== 'place')) return null
  const town = (o.kind === 'place' ? (o.parent ?? townOfPlaceId(o.id)) : o.id) ?? ''
  const townId = (town.startsWith('town:') || town.startsWith('own:') ? town : `town:${town}`) as TownId
  const labels = placeLabels(options)
  const own = o.county_id ? options.find((x) => x.kind === 'county' && countyKey(x.id) === countyKey(o.county_id)) : undefined
  return {
    town: townId,
    place: o.kind === 'place' ? (o.id as PlaceAliasId) : null,
    label: labels.get(o.id) ?? o.label,
    location: o.label.replace(STATE_TAIL, ''),
    county: own ? own.label.replace(STATE_TAIL, '') : countyOfTown(townId, options),
  }
}

/** A town's county in words through the town's own row (a place may carry no county id). */
function countyOfTown(townId: string, options: readonly PlaceOption[]): string {
  const t = options.find((x) => x.id === townId)
  const c = t && options.find((x) => x.kind === 'county' && countyKey(x.id) === countyKey(t.county_id))
  return c ? c.label.replace(STATE_TAIL, '') : ''
}

/** The typed keys an office write carries for a pick (`place` only when one was picked). */
export function townWire(pick: TownPick): { town: TownId; place?: PlaceAliasId } {
  return pick.place ? { town: pick.town, place: pick.place } : { town: pick.town }
}

/** The three sentences the API answers a typed town with, and the words shown at the field for each. */
const TOWN_REFUSALS: readonly (readonly [said: string, shown: string])[] = [
  ['Choose the town from the list.', 'Choose the town from the list.'],
  ['That town is not on the list yet. Pick one from the list, or ask for it to be added.',
    'That town is not on the list yet. Pick one from the list, or ask for it to be added.'],
  // The same sentence as server 1.0.0 says it.
  ['That town is not on our list yet. Pick one from the list, or ask us to add it.',
    'That town is not on the list yet. Pick one from the list, or ask for it to be added.'],
  ['That place is not part of the town chosen.', 'That place is not part of the town chosen.'],
]

/** The words for a town refusal when the message is (or carries) one, else null. The sentence alone: a
 *  field name the API puts beside it ("locations.1.town: ...") is never shown. */
export function townRefusal(message: string | null | undefined): string | null {
  const m = (message ?? '').trim()
  return TOWN_REFUSALS.find(([said]) => m.includes(said))?.[1] ?? null
}

/** The location a town refusal names (`locations.<i>.town` or `.place`), or null when it names none. */
export function townRefusalSite(message: string | null | undefined): number | null {
  const m = /\blocations\.(\d+)\.(?:town|place)\b/.exec(message ?? '')
  return m ? Number(m[1]) : null
}
