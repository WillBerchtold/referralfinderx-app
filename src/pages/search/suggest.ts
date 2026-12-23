import { NO_PHRASE, keepPlace, specialtyWords, writePhrase, type PhraseFilters, type PhraseReading, type PhraseVocabulary } from '../../lib/phrase'
import { NEAR_MILES } from '../../map/hashState'
import { placeLabel, plain, suggestPlaces, type Place, type PlaceIndex } from '../../map/placeIndex'

/** An office the box can suggest by its name. `location`: the town it is filed under, as a search takes it. */
export interface OfficeHit { id: number; name: string; detail: string; location: string }

export interface Suggestion {
  key: string
  kind: 'place' | 'specialty' | 'plan' | 'office'
  label: string
  detail?: string
  /** The search picking it gives, and the box's words after (not for an office). */
  filters?: PhraseFilters
  text?: string
  office?: OfficeHit
}

const LEAD = /\b(in|near|around|zip|(?:miles?|mi)\s+(?:of|from))\s+([^]*)$/i
const PLAN_LEAD = /\b(takes|take|accepts|accept|accepting|with|covers)\s+([^]*)$/i
const PLACE_KIND: Record<Place['kind'], string> = { state: 'State', county: 'County', town: 'Town', zip: 'ZIP code' }

/**
 * What the list under the box offers for the words typed so far: places
 * whose names start with the place being typed, then specialties and plans
 * the words start, then offices by name. Each place, specialty or plan
 * carries the whole search picking it makes; a specialty or a plan keeps
 * the place the page shows (`current`) when the words name none.
 */
export function suggest(text: string, reading: PhraseReading, vocabulary: PhraseVocabulary, places: PlaceIndex | null,
  offices: readonly OfficeHit[], mapPlace: (p: Place) => string = p => p.id, current: PhraseFilters = NO_PHRASE): Suggestion[] {
  const typed = text.trim()
  if (!typed) return []
  const { rest: _rest, ...now } = reading
  const { rest: _left, ...kept } = keepPlace(reading, current)
  void _rest
  void _left
  const write = (filters: PhraseFilters) => writePhrase(filters, vocabulary)
  const out: Suggestion[] = []

  // The place being typed: after "in" or "near", else the last words that name nothing yet.
  const led = LEAD.exec(typed)
  const fragments = led ? [led[2]] : trailing(typed)
  for (const fragment of fragments) {
    const found = suggestPlaces(places, fragment, 5)
    if (!found.length) continue
    for (const p of found) {
      const near = p.kind === 'zip' || /^(near|around)$/i.test(led?.[1] ?? '') ? NEAR_MILES : null
      const filters = { ...now, location: mapPlace(p), within: p.kind === 'state' ? null : now.within ?? near }
      out.push({ key: 'place:' + p.id, kind: 'place', label: placeLabel(p), detail: p.note ?? PLACE_KIND[p.kind], filters, text: write(filters) })
    }
    break
  }

  const placesFirst = out.length
  const head = plain(led ? typed.slice(0, led.index) : typed)
  if (head.length >= 2) {
    for (const s of vocabulary.specialties) {
      if (out.filter(o => o.kind === 'specialty').length >= 3) break
      if (now.specialty === s) continue
      const word = specialtyWords(s).find(w => plain(w).startsWith(head) || head.startsWith(plain(w) + ' '))
      if (!word || (now.specialty && !plain(word).startsWith(head))) continue
      const filters = { ...kept, specialty: s }
      out.push({ key: 'specialty:' + s, kind: 'specialty', label: s, detail: 'Specialty', filters, text: write(filters) })
    }
  }

  const planText = plain(PLAN_LEAD.exec(typed)?.[2] ?? (now.specialty || now.location ? '' : typed))
  if (planText.length >= 3 && !now.plan) {
    for (const p of vocabulary.plans) {
      if (out.filter(o => o.kind === 'plan').length >= 2) break
      if (!plain(p).split(' ').some((_, i, words) => words.slice(i).join(' ').startsWith(planText))) continue
      const filters = { ...kept, plan: p }
      out.push({ key: 'plan:' + p, kind: 'plan', label: p, detail: 'Plan', filters, text: write(filters) })
    }
  }

  // Without "in", a word that starts a specialty is more likely that than a town ("derm").
  const specialties = out.filter(o => o.kind === 'specialty')
  if (!led && specialties.length && placesFirst) out.splice(0, out.length, ...specialties, ...out.filter(o => o.kind !== 'specialty'))
  for (const o of offices.slice(0, 3)) out.push({ key: 'office:' + o.id, kind: 'office', label: o.name, detail: o.detail, office: o })
  return out
}

/** The last one to four words, longest first: "dermatologist new ha" offers "new ha" before "ha". */
function trailing(text: string): string[] {
  const words = text.split(/\s+/)
  const out: string[] = []
  for (let n = Math.min(4, words.length); n >= 1; n--) out.push(words.slice(-n).join(' '))
  return out
}
