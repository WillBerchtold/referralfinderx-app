import { NO_PHRASE, filtersOf, keepPlace, readPhrase, writePhrase, type PhraseFilters, type PhraseReading, type PhraseVocabulary } from '../../lib/phrase'
import { URGENT_WORDS, isSure, meaningsIn, specialtyWords, whyOffered } from '../../lib/everydayWords'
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
/** The most choices the list offers for one word. */
const MOST = 6
const PLACE_KIND: Record<Place['kind'], string> = { state: 'State', county: 'County', town: 'Town', zip: 'ZIP code' }

/**
 * What the list under the box offers for the words typed so far: places
 * whose names start with the place being typed, then specialties and plans
 * the words start, then offices by name. Each place, specialty or plan
 * carries the whole search picking it makes; a specialty or a plan keeps
 * the place the page shows (`current`) when the words name none. Beside
 * words that may need help at once no specialty is offered.
 */
export function suggest(text: string, reading: PhraseReading, vocabulary: PhraseVocabulary, places: PlaceIndex | null,
  offices: readonly OfficeHit[], mapPlace: (p: Place) => string = p => p.id, current: PhraseFilters = NO_PHRASE): Suggestion[] {
  const typed = text.trim()
  if (!typed) return []
  const { said, urgent } = reading
  const now = filtersOf(reading), kept = filtersOf(keepPlace(reading, current))
  const write = (filters: PhraseFilters) => writePhrase(filters, vocabulary)
  const out: Suggestion[] = []
  // "Diabetes in mil" sets nothing until the town is whole; a pick finishes it, so the words before it count.
  const before = (cut: number) => now.specialty ?? (urgent ? null : readPhrase(typed.slice(0, cut), vocabulary).specialty)
  const meanings = meaningsIn(vocabulary.specialties, vocabulary.plans)

  // The place being typed: after "in" or "near", else the last words that name nothing yet.
  const led = LEAD.exec(typed)
  // A word already understood ("back pain") is not the start of a town ("Painesville"), but it may be one itself ("Anthem").
  const understood = [...meanings.filter(m => m.topic || m.of === 'plan').map(m => plain(m.word)), ...URGENT_WORDS]
    .filter(word => ` ${plain(typed)}`.endsWith(' ' + word))
  const meant = (words: string) => understood.some(word => ` ${word}`.endsWith(' ' + plain(words)))
  for (const fragment of led ? [led[2]] : trailing(typed)) {
    const found = suggestPlaces(places, fragment, 5).filter(p => led || !meant(fragment) || plain(p.name) === plain(fragment))
    if (!found.length) continue
    const specialty = before(led ? led.index : typed.length - fragment.length)
    for (const p of found) {
      const near = p.kind === 'zip' || /^(near|around)$/i.test(led?.[1] ?? '') ? NEAR_MILES : null
      const filters = { ...now, specialty, location: mapPlace(p), within: p.kind === 'state' ? null : now.within ?? near }
      out.push({ key: 'place:' + p.id, kind: 'place', label: placeLabel(p), detail: p.note ?? PLACE_KIND[p.kind], filters, text: write(filters) })
    }
    break
  }

  const placesFirst = out.length
  const head = plain(led ? typed.slice(0, led.index) : typed)
  const plan = PLAN_LEAD.exec(typed)
  const offer = (kind: 'specialty' | 'plan', name: string, detail: string) => {
    const filters = { ...kept, ...(kind === 'plan' && plan ? { specialty: before(plan.index) } : {}), [kind]: name }
    out.push({ key: kind + ':' + name, kind, label: name, detail, filters, text: write(filters) })
  }
  const offered = (name: string) => out.some(o => o.label === name)
  // A word that means several of the directory's specialties or plans: all of them, to choose from.
  const asks = said?.filter(m => !isSure(m) && m.here.length && m.here.length <= MOST) ?? []
  for (const m of asks) for (const name of m.here) if (!offered(name)) offer(m.of, name, m.of === 'plan' ? 'Plan' : whyOffered(m))
  if (head.length >= 2 && !urgent) {
    const room = () => out.filter(o => o.kind === 'specialty').length < 3
    const starts = (word: string) => plain(word).startsWith(head) || head.startsWith(plain(word) + ' ')
    for (const s of vocabulary.specialties) {
      if (!room()) break
      // Already read, unless what is typed is the start of its name: "derm".
      if (offered(s) || (now.specialty === s && !(plain(s) !== head && plain(s).startsWith(head)))) continue
      const word = specialtyWords(s).find(starts)
      if (!word || (now.specialty && !plain(word).startsWith(head))) continue
      offer('specialty', s, 'Specialty')
    }
    // The start of a condition, a part of the body or a test: the specialties it leads to.
    if (!before(led?.index ?? typed.length) && head.length >= 3) for (const m of meanings) {
      if (!room()) break
      if ((m.topic || m.how === 'includes') && m.how !== 'unsure' && plain(m.word).startsWith(head)) for (const s of m.here) if (room() && !offered(s)) offer('specialty', s, whyOffered(m))
    }
  }

  const planText = plain(plan?.[2] ?? (now.specialty || now.location ? '' : typed))
  if (planText.length >= 3 && !now.plan) {
    for (const p of vocabulary.plans) {
      if (out.filter(o => o.kind === 'plan').length >= 2) break
      if (offered(p) || !plain(p).split(' ').some((_, i, words) => words.slice(i).join(' ').startsWith(planText))) continue
      offer('plan', p, 'Plan')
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
