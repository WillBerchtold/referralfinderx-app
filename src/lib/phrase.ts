import { MAX_MILES, NEAR_MILES } from '../map/hashState'
import { STATE_NAMES, plain, stateAfter } from '../map/placeIndex'

/**
 * A typed phrase ("cardiologist in Milwaukee taking new patients") read into
 * the search's own filters: one specialty, one town or county and how far
 * around it, one plan, children, Spanish, and whether only offices taking
 * new patients count. Only the words of the
 * directory's own lists are read; any other word is left over and never
 * stops the rest from applying. Runs in the browser only.
 */

export interface PhraseVocabulary {
  specialties: readonly string[]
  /** Towns and counties: the location id, the name a person types and its state's postal code. */
  places: readonly { id: string; label: string; state?: string }[]
  plans: readonly string[]
  /**
   * Any other place, read from the words left once the lists have been
   * read (plain, lower case): its id and the words it took. The search page
   * passes the U.S. place index (map/placeIndex.ts).
   */
  findPlace?: (words: readonly string[], filler: ReadonlySet<string>) => { id: string; from: number; to: number } | null
  /** The name, with its state, of a place findPlace gave: "Cleveland, OH". */
  placeLabel?: (id: string) => string | undefined
}

export interface PhraseFilters {
  specialty: string | null
  location: string | null
  /** Miles around the location ("within 5 miles of", "near"); null looks in the place itself. */
  within: number | null
  plan: string | null
  taking: boolean
  spanish: boolean
  children: boolean
}

export const NO_PHRASE: PhraseFilters = { specialty: null, location: null, within: null, plan: null, taking: false, spanish: false, children: false }

export interface PhraseReading extends PhraseFilters {
  /** Words that matched nothing, in the order typed. */
  rest: string[]
}

export const FILLER = new Set(('a an and any are at by doctor doctors find for from i in is me near nearby of office offices on ' +
  'please practice practices show some specialist specialists that the to who with which takes take taking accepts accept ' +
  'accepting covers cover covered insurance plan plans around close zip within speak speaks speaking').split(' '))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The ways a person names a specialty: "Cardiology", "cardiologist", "cardiologists". */
export function specialtyWords(name: string): string[] {
  const lower = name.toLowerCase()
  const words = [lower]
  if (lower.endsWith('ology')) words.push(lower.slice(0, -1) + 'ist', lower.slice(0, -1) + 'ists')
  if (lower.endsWith('ics')) words.push(lower.slice(0, -1), lower.slice(0, -3) + 'ist', lower.slice(0, -3) + 'ists')
  if (lower === 'pediatrics') words.push('pediatrician', 'pediatricians', "children's doctor")
  if (lower === 'family medicine') words.push('family doctor', 'family practice', 'primary care')
  if (lower === 'physical therapy') words.push('physical therapist', 'physical therapists', 'physio')
  if (lower === 'acupuncture') words.push('acupuncturist', 'acupuncturists')
  if (lower === 'ent') words.push('ear nose and throat', 'ear nose throat', 'otolaryngology')
  if (lower === 'ophthalmology') words.push('eye doctor', 'eye doctors')
  if (lower === 'dermatology') words.push('skin doctor')
  if (lower === 'cardiology') words.push('heart doctor')
  return words
}

/** A place's typed names: "Milwaukee", "Milwaukee, WI", "Milwaukee WI". */
function placeWords(label: string): string[] {
  const lower = label.toLowerCase()
  const bare = lower.replace(/,\s*[a-z]{2}$/, '')
  return [...new Set([lower, lower.replace(',', ''), bare])]
}

/** A plan's typed names: its whole name, and as many of its first words as no other plan starts with ("Northfield", "Upland Crest"). */
function planWords(name: string, all: readonly string[]): string[] {
  const words = name.toLowerCase().split(' ')
  return words.map((_, i) => words.slice(0, i + 1).join(' ')).filter((start, i) => i === words.length - 1 ||
    start.length > 3 && all.filter(p => (p.toLowerCase() + ' ').startsWith(start + ' ')).length === 1)
}

type Flag = 'taking' | 'spanish' | 'children'
type Term = { kind: 'specialty' | 'location' | 'plan' | Flag; value: string; pattern: RegExp; length: number; state?: string }

function termsOf(vocabulary: PhraseVocabulary): Term[] {
  const terms: Term[] = []
  const add = (kind: Term['kind'], value: string, word: string, state?: string) => {
    // A town of the sample's takes its own state after it too: "Columbus, Ohio".
    const tail = state && STATE_NAMES[state] ? `(?:[\\s,]+(?:${state.toLowerCase()}|${escape(STATE_NAMES[state].toLowerCase()).replace(/ /g, '\\s+')}))?` : ''
    // "pediatric" is read last: with another specialty it says whose doctor ("pediatric cardiologist").
    terms.push({ kind, value, state, length: word === 'pediatric' ? 0 : word.length, pattern: new RegExp('(^|[^a-z0-9])' + escape(word).replace(/\\? /g, '[\\s,]+') + tail + '(?=$|[^a-z0-9])', 'i') })
  }
  for (const s of vocabulary.specialties) for (const w of specialtyWords(s)) add('specialty', s, w)
  for (const p of vocabulary.places) for (const w of placeWords(p.label)) add('location', p.id, w, p.state)
  for (const p of vocabulary.plans) for (const w of planWords(p, vocabulary.plans)) add('plan', p, w)
  for (const w of ['taking new patients', 'accepting new patients', 'new patients', 'new patient', 'taking new', 'open to new patients'])
    add('taking', '1', w)
  for (const w of ['spanish', 'spanish-speaking', 'spanish speaking']) add('spanish', '1', w)
  for (const w of ['child', 'children', 'kid', 'kids', 'pediatric']) add('children', '1', w)
  // Longest first: "Milwaukee County" before "Milwaukee".
  return terms.sort((a, b) => b.length - a.length)
}

/** "within 5 miles of", "10 mi from", "3 miles". */
const DISTANCE = /(?:\bwithin\s+)?(?<![\w.])(\d+(?:\.\d+)?)[\s-]*(?:miles?|mi)\b(?:\s+(?:of|from))?/
const NEAR = /\b(?:near|nearby|around|close)\b/

const cache = new WeakMap<PhraseVocabulary, Term[]>()

/** Reads a phrase against the directory's lists. The first match of each kind wins. */
export function readPhrase(text: string, vocabulary: PhraseVocabulary): PhraseReading {
  let terms = cache.get(vocabulary)
  if (!terms) cache.set(vocabulary, terms = termsOf(vocabulary))
  let rest = ' ' + text.toLowerCase().replace(/[’']/g, "'") + ' '
  const found: PhraseFilters = { ...NO_PHRASE }
  const distance = DISTANCE.exec(rest)
  if (distance && Number(distance[1]) > 0 && Number(distance[1]) <= MAX_MILES) {
    found.within = Number(distance[1])
    rest = rest.replace(distance[0], ' near ')
  }
  for (const term of terms) {
    const taken = Boolean(found[term.kind])
    const hit = taken ? null : term.pattern.exec(rest)
    if (!hit) continue
    // "Columbus, GA" is not the sample's Columbus, Ohio: another state named right after it.
    if (term.kind === 'location' && term.state && vocabulary.findPlace) {
      const named = stateAfter(rest.slice(hit.index + hit[0].length), FILLER)
      if (named && named !== term.state) continue
    }
    rest = rest.replace(term.pattern, '$1 ')
    if (term.kind === 'taking' || term.kind === 'spanish' || term.kind === 'children') found[term.kind] = true
    else found[term.kind] = term.value
  }
  let words = plain(rest).split(' ').filter(Boolean)
  if (!found.location && vocabulary.findPlace) {
    const place = vocabulary.findPlace(words, FILLER)
    if (place) {
      found.location = place.id
      words = [...words.slice(0, place.from), ...words.slice(place.to)]
    }
  }
  const reading = { ...found, rest: words.filter(w => !FILLER.has(w)) }
  if (found.location?.startsWith('state:')) return noDistance(reading)
  // Near a place without a number, and a ZIP code, too small an area to look in alone, look a set distance around it.
  if (found.location && found.within === null && (NEAR.test(rest) || found.location.startsWith('zip:'))) reading.within = NEAR_MILES
  return reading
}

/** A distance with nowhere to measure it from is left over, as words. */
function noDistance(reading: PhraseReading): PhraseReading {
  return reading.within === null ? reading : { ...reading, within: null, rest: [...reading.rest, reading.within + ' miles'] }
}

/** Whether the words name anything the search can use. */
export function namesAny(reading: PhraseFilters) {
  return Boolean(reading.specialty || reading.location || reading.plan || reading.taking || reading.spanish || reading.children || reading.within)
}

/** Words that name no place keep the one the page shows, and its distance unless they say another. */
export function keepPlace(reading: PhraseReading, current: PhraseFilters): PhraseReading {
  if (reading.location) return reading
  const { location } = current
  return location && !location.startsWith('state:') ? { ...reading, location, within: reading.within ?? current.within }
    : { ...noDistance(reading), location }
}

/** The place and its distance in words: "in Milwaukee", "within 10 miles of Milwaukee"; '' for a place with no name yet. `from`: what the distance starts at when it is not the place. */
export function writePlace({ location, within }: Pick<PhraseFilters, 'location' | 'within'>, vocabulary: PhraseVocabulary, from?: string): string {
  if (!location) return ''
  const own = vocabulary.places.find(p => p.id === location)?.label.replace(/,\s*[A-Z]{2}$/, '')
  // Any other place keeps its state ("Cleveland, OH"), so the words read back as the same place.
  const place = own ?? vocabulary.placeLabel?.(location)
  if (!place) return ''
  return within === null ? 'in ' + place : `within ${within} ${within === 1 ? 'mile' : 'miles'} of ${from ?? place}`
}

/** The phrase a set of filters reads as, for the box after a chip is removed or the page is reloaded. */
export function writePhrase(filters: PhraseFilters, vocabulary: PhraseVocabulary): string {
  const lower = filters.specialty?.toLowerCase()
  const specialty = lower && (lower.endsWith('ology') ? lower.slice(0, -1) + 'ist' : lower === 'pediatrics' ? 'pediatrician' : lower === 'ent' ? 'ENT' : lower)
  const does = [filters.spanish && 'speaks Spanish', filters.plan && 'takes ' + filters.plan].filter(Boolean).join(' and ')
  return [specialty, filters.children && 'for children', writePlace(filters, vocabulary), does && 'who ' + does, filters.taking && 'taking new patients']
    .filter(Boolean).join(' ')
}

export function samePhraseFilters(a: PhraseFilters, b: PhraseFilters) {
  return (Object.keys(NO_PHRASE) as (keyof PhraseFilters)[]).every(k => a[k] === b[k])
}
