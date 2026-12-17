import { STATE_NAMES, plain, stateAfter } from '../map/placeIndex'

/**
 * A typed phrase ("cardiologist in Milwaukee taking new patients") read into
 * the search's own filters: one specialty, one town or county, one plan, and
 * whether only offices taking new patients count. Only the words of the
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
  plan: string | null
  taking: boolean
}

export interface PhraseReading extends PhraseFilters {
  /** Words that matched nothing, in the order typed. */
  rest: string[]
}

export const FILLER = new Set(('a an and any are at by doctor doctors find for from i in is me near nearby of office offices on ' +
  'please practice practices show some specialist specialists that the to who with which takes take taking accepts accept ' +
  'accepting covers cover covered insurance plan plans around close zip').split(' '))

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

/** A plan's typed names: its whole name, and its first word when that is a name of its own ("Northfield"). */
function planWords(name: string, all: readonly string[]): string[] {
  const lower = name.toLowerCase()
  const first = lower.split(' ')[0]
  const unique = all.filter(p => p.toLowerCase().split(' ')[0] === first).length === 1
  return unique && first.length > 3 && first !== lower ? [lower, first] : [lower]
}

type Term = { kind: 'specialty' | 'location' | 'plan' | 'taking'; value: string; pattern: RegExp; length: number; state?: string }

function termsOf(vocabulary: PhraseVocabulary): Term[] {
  const terms: Term[] = []
  const add = (kind: Term['kind'], value: string, word: string, state?: string) => {
    // A town of the sample's takes its own state after it too: "Columbus, Ohio".
    const tail = state && STATE_NAMES[state] ? `(?:[\\s,]+(?:${state.toLowerCase()}|${escape(STATE_NAMES[state].toLowerCase()).replace(/ /g, '\\s+')}))?` : ''
    terms.push({ kind, value, state, length: word.length, pattern: new RegExp('(^|[^a-z0-9])' + escape(word).replace(/\\? /g, '[\\s,]+') + tail + '(?=$|[^a-z0-9])', 'i') })
  }
  for (const s of vocabulary.specialties) for (const w of specialtyWords(s)) add('specialty', s, w)
  for (const p of vocabulary.places) for (const w of placeWords(p.label)) add('location', p.id, w, p.state)
  for (const p of vocabulary.plans) for (const w of planWords(p, vocabulary.plans)) add('plan', p, w)
  for (const w of ['taking new patients', 'accepting new patients', 'new patients', 'new patient', 'taking new', 'open to new patients'])
    add('taking', '1', w)
  // Longest first: "Milwaukee County" before "Milwaukee".
  return terms.sort((a, b) => b.length - a.length)
}

const cache = new WeakMap<PhraseVocabulary, Term[]>()

/** Reads a phrase against the directory's lists. The first match of each kind wins. */
export function readPhrase(text: string, vocabulary: PhraseVocabulary): PhraseReading {
  let terms = cache.get(vocabulary)
  if (!terms) cache.set(vocabulary, terms = termsOf(vocabulary))
  let rest = ' ' + text.toLowerCase().replace(/[’']/g, "'") + ' '
  const found: PhraseFilters = { specialty: null, location: null, plan: null, taking: false }
  for (const term of terms) {
    const taken = term.kind === 'taking' ? found.taking : found[term.kind] !== null
    const hit = taken ? null : term.pattern.exec(rest)
    if (!hit) continue
    // "Columbus, GA" is not the sample's Columbus, Ohio: another state named right after it.
    if (term.kind === 'location' && term.state && vocabulary.findPlace) {
      const named = stateAfter(rest.slice(hit.index + hit[0].length), FILLER)
      if (named && named !== term.state) continue
    }
    rest = rest.replace(term.pattern, '$1 ')
    if (term.kind === 'taking') found.taking = true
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
  return { ...found, rest: words.filter(w => !FILLER.has(w)) }
}

/** The phrase a set of filters reads as, for the box after a chip is removed or the page is reloaded. */
export function writePhrase(filters: PhraseFilters, vocabulary: PhraseVocabulary): string {
  const lower = filters.specialty?.toLowerCase()
  const specialty = lower && (lower.endsWith('ology') ? lower.slice(0, -1) + 'ist' : lower === 'pediatrics' ? 'pediatrician' : lower === 'ent' ? 'ENT' : lower)
  const own = filters.location ? vocabulary.places.find(p => p.id === filters.location)?.label.replace(/,\s*[A-Z]{2}$/, '') : undefined
  // Any other place keeps its state ("Cleveland, OH"), so the words read back as the same place.
  const place = own ?? (filters.location ? vocabulary.placeLabel?.(filters.location) : undefined)
  return [specialty, place && 'in ' + place, filters.plan && 'who takes ' + filters.plan, filters.taking && 'taking new patients']
    .filter(Boolean).join(' ')
}

export function samePhraseFilters(a: PhraseFilters, b: PhraseFilters) {
  return a.specialty === b.specialty && a.location === b.location && a.plan === b.plan && a.taking === b.taking
}
