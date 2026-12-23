import { MAX_MILES, NEAR_MILES } from '../map/hashState'
import { STATE_NAMES, plain, stateAfter } from '../map/placeIndex'
import { isSure, meaningsIn, type Meaning } from './everydayWords'

/**
 * A typed phrase ("cardiologist in Milwaukee taking new patients") read into
 * the search's own filters: one specialty, one town or county and how far
 * around it, one plan, children, Spanish, and whether only offices taking
 * new patients count. The words of the directory's own lists are read, and
 * the everyday words that lead to them (lib/everydayWords.ts); any other word
 * is left over and never stops the rest from applying. Runs in the browser
 * only.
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
  /** Everyday words the search says something about: what it shows for them, what to choose from, or that the directory has none. */
  said?: Meaning[]
}

export const FILLER = new Set(('a an and any are at by clinic clinics doctor doctors dr find for from i in is me near nearby of office offices on ' +
  'please practice practices provider providers show some specialist specialists that the to who with which takes take taking accepts accept ' +
  'accepting covers cover covered insurance plan plans around close zip within speak speaks speaking').split(' '))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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
type Term = { kind: 'specialty' | 'location' | 'plan' | Flag | 'meaning'; value: string; pattern: RegExp; length: number; state?: string; meaning?: Meaning }

/** Said with another specialty, these say whose doctor ("pediatric cardiologist"). */
const FOR_CHILDREN = ['pediatric', 'peds']
/** Between the words of a specialty or an insurer people write a space, a dash, a slash or nothing: "OB/GYN", "x-ray", "bluecross". */
const LOOSE = '[\\s,/&-]*'

function termsOf(vocabulary: PhraseVocabulary): Term[] {
  const terms: Term[] = []
  const add = (kind: Term['kind'], value: string, word: string, { state, gap = '[\\s,]+', meaning }: { state?: string; gap?: string; meaning?: Meaning } = {}) => {
    // A town of the sample's takes its own state after it too: "Columbus, Ohio".
    const tail = state && STATE_NAMES[state] ? `(?:[\\s,]+(?:${state.toLowerCase()}|${escape(STATE_NAMES[state].toLowerCase()).replace(/ /g, '\\s+')}))?` : ''
    const body = gap === LOOSE ? word.split(/[\s,/&-]+/).map(w => escape(w).replace(/[’']/g, "'?")).join(LOOSE) + 's?' : escape(word).replace(/\\? /g, gap)
    // Read last, so another specialty is found first.
    const length = FOR_CHILDREN.includes(word) ? 0 : plain(word).replace(/ /g, '').length
    terms.push({ kind, value, state, meaning, length, pattern: new RegExp('(^|[^a-z0-9])' + body + tail + '(?=$|[^a-z0-9])', 'i') })
  }
  for (const p of vocabulary.plans) for (const w of planWords(p, vocabulary.plans)) add('plan', p, w)
  for (const m of meaningsIn(vocabulary.specialties, vocabulary.plans)) {
    // A name of one specialty is that specialty; anything else is weighed once the names are read.
    if (m.of === 'specialty' && m.how === 'named' && isSure(m)) add('specialty', m.here[0], m.word, { gap: LOOSE })
    else if (!FOR_CHILDREN.includes(m.word)) add('meaning', m.word, m.word, { gap: LOOSE, meaning: m })
  }
  for (const p of vocabulary.places) for (const w of placeWords(p.label)) add('location', p.id, w, { state: p.state })
  for (const w of ['taking new patients', 'accepting new patients', 'new patients', 'new patient', 'new pts', 'new pt', 'taking new', 'open to new patients'])
    add('taking', '1', w)
  for (const w of ['spanish', 'spanish-speaking', 'spanish speaking']) add('spanish', '1', w)
  for (const w of ['child', 'children', 'kid', 'kids', ...FOR_CHILDREN]) add('children', '1', w)
  // Longest first: "Milwaukee County" before "Milwaukee".
  return terms.sort((a, b) => b.length - a.length)
}

/** "within 5 miles of", "10 mi from", "3 miles". */
const DISTANCE = /(?:\bwithin\s+)?(?<![\w.])(\d+(?:\.\d+)?)[\s-]*(?:miles?|mi)\b(?:\s+(?:of|from))?/
const NEAR = /\b(?:near|nearby|around|close)\b/

const cache = new WeakMap<PhraseVocabulary, Term[]>()

/** Several words as one: what all of them lead to, else everything any of them does. */
function together(meanings: Meaning[]): Meaning {
  if (meanings.length === 1) return meanings[0]
  const union = (lists: string[][]) => [...new Set(lists.flat())]
  const common = meanings[0].here.filter(s => meanings.every(m => m.here.includes(s)))
  const word = meanings.map(m => m.word).join(' '), means = union(meanings.map(m => m.means))
  return { ...meanings[0], word, means, here: common.length ? common : union(meanings.map(m => m.here)) }
}

/**
 * Weighs the everyday words against the names already read, in the order
 * typed. One that leads to a single specialty or plan sets it; `said` is
 * what the box says about them, and `left` the words that change nothing.
 */
function weigh(meanings: Meaning[], found: PhraseFilters): { said: Meaning[]; left: string[] } {
  const said: Meaning[] = [], left: string[] = []
  // "Mental health therapist" is no longer in doubt.
  const clear = meanings.filter(m => m.of === 'specialty' && m.how !== 'unsure')
  const specialties = meanings.filter(m => m.of === 'specialty' && (m.how !== 'unsure' || !clear.some(c => c.means.some(kind => m.means.includes(kind)))))
  if (found.specialty) left.push(...specialties.filter(m => !m.here.includes(found.specialty!)).map(m => m.word))
  else for (const group of [specialties.filter(m => m.here.length), specialties.filter(m => !m.here.length)]) {
    if (!group.length) continue
    const all = together(group)
    said.push(all)
    if (isSure(all)) found.specialty = all.here[0]
  }
  for (const m of meanings.filter(p => p.of === 'plan')) {
    if (!m.here.length) said.push(m)
    else if (found.plan || said.some(s => s.of === 'plan' && s.here.length)) { if (!m.here.includes(found.plan ?? '')) left.push(m.word) }
    else {
      said.push(m)
      if (isSure(m)) found.plan = m.here[0]
    }
  }
  return { said, left }
}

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
  const typed = rest
  // "Sleepy Eye" is a town: a word inside a place's longer name says nothing of its own.
  const spoken = plain(typed).split(' ').filter(Boolean)
  const place = vocabulary.findPlace?.(spoken, FILLER)
  const placeName = place ? ` ${spoken.slice(place.from, place.to).join(' ')} ` : ''
  const meanings: { meaning: Meaning; at: number }[] = []
  const take = (term: Term) => {
    if (term.kind === 'meaning') {
      const word = ` ${plain(term.value)} `
      if (!term.meaning || (placeName !== word && placeName.includes(word)) || !term.pattern.test(rest)) return
      meanings.push({ meaning: term.meaning, at: term.pattern.exec(typed)?.index ?? 0 })
      rest = rest.replace(term.pattern, '$1 ')
      return
    }
    // Another word for the specialty already read adds nothing.
    const taken = Boolean(found[term.kind]) && found[term.kind] !== term.value
    // "pediatric" beside a word that leads to a specialty says whose doctor.
    const whose = term.kind === 'specialty' && !term.length && meanings.some(m => m.meaning.of === 'specialty')
    const hit = taken || whose ? null : term.pattern.exec(rest)
    if (!hit) return
    // "Columbus, GA" is not the sample's Columbus, Ohio: another state named right after it.
    if (term.kind === 'location' && term.state && vocabulary.findPlace) {
      const named = stateAfter(rest.slice(hit.index + hit[0].length), FILLER)
      if (named && named !== term.state) return
    }
    rest = rest.replace(term.pattern, '$1 ')
    if (term.kind === 'taking' || term.kind === 'spanish' || term.kind === 'children') found[term.kind] = true
    else found[term.kind] = term.value
  }
  for (const term of terms) if (term.length) take(term)
  const { said, left } = weigh(meanings.sort((a, b) => a.at - b.at).map(m => m.meaning), found)
  for (const term of terms) if (!term.length) take(term)
  let words = plain(rest).split(' ').filter(Boolean)
  if (!found.location && vocabulary.findPlace) {
    const place = vocabulary.findPlace(words, FILLER)
    if (place) {
      found.location = place.id
      words = [...words.slice(0, place.from), ...words.slice(place.to)]
    }
  }
  const reading: PhraseReading = { ...found, rest: [...left, ...words.filter(w => !FILLER.has(w))], ...(said.length ? { said } : {}) }
  if (found.location?.startsWith('state:')) return noDistance(reading)
  // Near a place without a number, and a ZIP code, too small an area to look in alone, look a set distance around it.
  if (found.location && found.within === null && (NEAR.test(rest) || found.location.startsWith('zip:'))) reading.within = NEAR_MILES
  return reading
}

/** A distance with nowhere to measure it from is left over, as words. */
function noDistance(reading: PhraseReading): PhraseReading {
  return reading.within === null ? reading : { ...reading, within: null, rest: [...reading.rest, reading.within + ' miles'] }
}

/** The filters of a reading alone, without the words about it. */
export function filtersOf(reading: PhraseReading): PhraseFilters {
  const { rest: _rest, said: _said, ...filters } = reading
  void _rest
  void _said
  return filters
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
