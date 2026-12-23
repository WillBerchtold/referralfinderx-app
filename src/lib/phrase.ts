import { MAX_MILES, NEAR_MILES } from '../map/hashState'
import { STATE_NAMES, otherSpelling, plain, stateAfter } from '../map/placeIndex'
import { URGENT_WORDS, isSure, meaningsIn, type Meaning } from './everydayWords'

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
  /** The words hold something that may need help at once: no specialty is read or offered. */
  urgent?: boolean
}

/** Words around a request that say nothing the search could use; they are not reported as left out. */
export const FILLER = new Set(('a an and any are at by clinic clinics doctor doctors dr find for from i in is me near nearby of office offices on ' +
  'please practice practices provider providers show some specialist specialists that the to who with which takes take taking accepts accept ' +
  'accepting covers cover covered insurance plan plans around close zip within speak speaks speaking ' +
  'patient patients pts has have need needs referral referrals consult consultation eval evaluation appointment appt visit ' +
  'treat treats treating see sees do does problem problems issue issues disease').split(' '))

/** A place's typed names: "Milwaukee, WI", "Milwaukee Wisconsin", "Milwaukee"; "Pt Pleasant" for Point Pleasant. */
function placeWords(label: string, state?: string): string[] {
  const bare = plain(label.replace(/,\s*[a-z]{2}$/i, ''))
  const names = bare.startsWith('point ') ? [bare, 'pt ' + bare.slice(6)] : [bare]
  return [plain(label), ...withState(names, state)]
}

/** The same with "Saint", "Mount" or "Fort" written the other way: "Saint Paul" for St. Paul. None for other names. */
function otherPlaceWords(label: string, state?: string): string[] {
  const other = otherSpelling(plain(label.replace(/,\s*[a-z]{2}$/i, '')))
  return other ? withState([other], state) : []
}

function withState(names: readonly string[], state?: string): string[] {
  const tails = state && STATE_NAMES[state] ? [' ' + state.toLowerCase(), ' ' + plain(STATE_NAMES[state])] : []
  return names.flatMap(name => [name, ...tails.map(tail => name + tail)])
}

/** A plan's typed names: its whole name, and as many of its first words as no other plan starts with ("Northfield", "Upland Crest"). */
function planWords(name: string, all: readonly string[]): string[] {
  const words = plain(name).split(' ')
  return words.map((_, i) => words.slice(0, i + 1).join(' ')).filter((start, i) => i === words.length - 1 ||
    start.length > 3 && all.filter(p => (plain(p) + ' ').startsWith(start + ' ')).length === 1)
}

type Flag = 'taking' | 'spanish' | 'children'
/** What some words are in one directory: one of its own names (`part`: the start of one), a flag, or an everyday word that leads to its names. */
type Own = { kind: 'specialty' | 'location' | 'plan'; value: string; state?: string; part?: boolean }
type Term = Own | { kind: Flag } | { kind: 'meaning'; meaning: Meaning }

/** Said with another specialty, these say whose doctor ("pediatric cardiologist"). */
const FOR_CHILDREN = ['pediatric', 'peds']

/** Every term by its plain words, the directory's own names before everyday words. */
function termsOf(vocabulary: PhraseVocabulary): Map<string, Term[]> {
  const terms = new Map<string, Term[]>()
  const add = (words: string, term: Term) => {
    const key = plain(words)
    if (key) terms.set(key, [...terms.get(key) ?? [], term])
  }
  for (const s of vocabulary.specialties) add(s, { kind: 'specialty', value: s })
  for (const p of vocabulary.plans) for (const w of planWords(p, vocabulary.plans)) add(w, { kind: 'plan', value: p, part: w !== plain(p) })
  for (const p of vocabulary.places) for (const w of new Set(placeWords(p.label, p.state))) add(w, { kind: 'location', value: p.id, state: p.state })
  // A place written that way itself keeps the words: "Saint Joseph" beside "St. Joseph".
  const written = new Set([...terms].filter(([, here]) => here.some(t => t.kind === 'location')).map(([words]) => words))
  for (const p of vocabulary.places) for (const w of otherPlaceWords(p.label, p.state)) if (!written.has(w)) add(w, { kind: 'location', value: p.id, state: p.state })
  for (const w of ['taking new patients', 'accepting new patients', 'new patients', 'new patient', 'new pts', 'new pt', 'taking new', 'open to new patients'])
    add(w, { kind: 'taking' })
  for (const w of ['spanish', 'spanish speaking']) add(w, { kind: 'spanish' })
  for (const w of ['child', 'children', 'kid', 'kids']) add(w, { kind: 'children' })
  for (const m of meaningsIn(vocabulary.specialties, vocabulary.plans)) {
    // A name of one specialty is that specialty; anything else is weighed once the names are read.
    if (m.of === 'specialty' && m.how === 'named' && !m.topic && isSure(m)) add(m.word, { kind: 'specialty', value: m.here[0] })
    else if (!FOR_CHILDREN.includes(m.word)) add(m.word, { kind: 'meaning', meaning: m })
  }
  return terms
}

/** "within 5 miles of", "10 mi from", "3 miles". */
const DISTANCE = /(?:\bwithin\s+)?(?<![\w.])(\d+(?:\.\d+)?)[\s-]*(?:miles?|mi)\b(?:\s+(?:of|from))?/
const NEAR = new Set(['near', 'nearby', 'around', 'close'])
/** After one of these a place is a place, whatever else its name could mean: "in Anthem". */
const PLACE_NEXT = new Set(['in', 'near', 'around', 'of', 'from'])
/** "Insurance from Aetna" names no place, and "eye insurance" no part of the body. */
const COVERAGE = new Set(['insurance', 'plan', 'coverage'])
/** After "pt", these say it is the patient: "pt with asthma". */
const PATIENT_NEXT = new Set(['with', 'has', 'needs', 'takes', 'is', 'who'])

/** Whether the word before says a place comes next: "in Anthem", but not "insurance from Aetna". */
const placeNext = (words: readonly string[], at: number) => PLACE_NEXT.has(words[at - 1]) && !COVERAGE.has(words[at - 2])
/** Words that may be only part of a town's name: "Blue" in "Blue Island", "Spanish" in "Spanish Fork"; never a specialty, a town or a whole plan. */
const partOfName = (here: readonly Term[]) => here.length > 0 && here.every(t => !('value' in t) || t.part)

const cache = new WeakMap<PhraseVocabulary, Map<string, Term[]>>()

/** An everyday word and where it was typed: the words from `from` up to `to`. */
interface Spoken { meaning: Meaning; from: number; to: number }

/** Several words as one: what all of them lead to, else everything any of them does. */
function together(meanings: Meaning[]): Meaning {
  if (meanings.length === 1) return meanings[0]
  const union = (lists: string[][]) => [...new Set(lists.flat())]
  const common = meanings[0].here.filter(s => meanings.every(m => m.here.includes(s)))
  const word = union([meanings.map(m => m.word)]).join(', '), means = union(meanings.map(m => m.means))
  return { ...meanings[0], word, means, here: common.length ? common : union(meanings.map(m => m.here)) }
}

/**
 * Weighs the everyday words against the names already read, in the order
 * typed. One that leads to a single specialty or plan sets it. `said` is
 * what the box says about them, and `left` the words that change nothing.
 * `clear`: the search understands everything else typed, so topics count.
 */
function weigh(spoken: readonly Spoken[], found: PhraseFilters, clear: boolean): { said: Meaning[]; left: Spoken[] } {
  const said: Meaning[] = [], left: Spoken[] = []
  let words = spoken.filter(s => s.meaning.of === 'specialty')
  const leave = (which: (s: Spoken) => boolean) => { left.push(...words.filter(which)); words = words.filter(s => !which(s)) }
  if (!clear) leave(s => Boolean(s.meaning.topic))
  // "Therapy" asks which kind only where it is alone: "mental health therapy" is in no doubt, and "hand therapy" is not understood.
  const doubtful = words.filter(s => s.meaning.how === 'unsure'), others = words.filter(s => s.meaning.how !== 'unsure')
  if (doubtful.length && others.length) {
    if (doubtful.every(d => others.some(o => o.meaning.means.some(kind => d.meaning.means.includes(kind))))) words = others
    else leave(s => Boolean(s.meaning.topic))
  }
  if (found.specialty) leave(s => !s.meaning.here.includes(found.specialty!))
  else for (const group of [words.filter(s => s.meaning.here.length), words.filter(s => !s.meaning.here.length)]) {
    if (!group.length) continue
    const all = together(group.map(s => s.meaning))
    if (isSure(all)) found.specialty = all.here[0]
    // Another name for one specialty needs no words: "mental health".
    if (!isSure(all) || group.some(s => s.meaning.how !== 'named')) said.push(all)
  }
  for (const s of spoken.filter(p => p.meaning.of === 'plan')) {
    const { here } = s.meaning
    if (!here.length) said.push(s.meaning)
    else if (found.plan || said.some(m => m.of === 'plan' && m.here.length)) { if (!here.includes(found.plan ?? '')) left.push(s) }
    else {
      said.push(s.meaning)
      if (isSure(s.meaning)) found.plan = here[0]
    }
  }
  return { said, left }
}

/**
 * Reads a phrase against the directory's lists, the longest words first.
 * After "in" or "near" a place comes first, then the directory's own names,
 * then everyday words; the first match of each kind wins. A condition or a
 * part of the body sets a specialty only where the search understands every
 * other word, and beside words that may need help at once nothing does.
 */
export function readPhrase(text: string, vocabulary: PhraseVocabulary): PhraseReading {
  let known = cache.get(vocabulary)
  if (!known) cache.set(vocabulary, known = termsOf(vocabulary))
  const terms = known, { findPlace } = vocabulary
  const found: PhraseFilters = { ...NO_PHRASE }
  let typed = text.toLowerCase()
  const distance = DISTANCE.exec(typed)
  if (distance && Number(distance[1]) > 0 && Number(distance[1]) <= MAX_MILES) {
    found.within = Number(distance[1])
    typed = typed.replace(distance[0], ' near ')
  }
  const words = plain(typed).split(' ').filter(Boolean)
  /** What each word turned out to be; '' while nothing has read it. */
  const state = words.map((): '' | 'read' | 'specialty' | 'left' => '')
  const free = (from: number, to: number) => state.slice(from, to).every(s => !s)
  const spoken: Spoken[] = []

  /** What these words are in this directory: "foot dr" is "foot doctor". */
  const termsAt = (from: number, to: number) => terms.get(words.slice(from, to).map((w, i) => i && w === 'dr' ? 'doctor' : w).join(' ')) ?? []
  /** "Columbus, GA" is not the directory's Columbus, Ohio: another state named right after it. */
  const elsewhere = (town: Own, to: number) => {
    const named = town.state && findPlace ? stateAfter(words.slice(to).join(' '), FILLER) : null
    return Boolean(named && named !== town.state)
  }
  /** Reads these words as the first of their terms that still fits. */
  const take = (from: number, to: number): boolean => {
    const here = termsAt(from, to), town = (t: Term) => Number(t.kind === 'location')
    for (const term of placeNext(words, from) ? [...here].sort((a, b) => town(b) - town(a)) : here) {
      if (term.kind === 'meaning') {
        const { meaning } = term
        // "Dr Hand" is a person, "eye insurance" a plan, and "United Way" no insurer.
        if ((words[from - 1] === 'dr' && !state[from - 1]) || (meaning.topic && COVERAGE.has(words[to])) ||
          (meaning.word === 'united' && words.some((w, i) => (i < from || i >= to) && !FILLER.has(w)))) continue
        spoken.push({ meaning, from, to })
      } else if ('value' in term) {
        // Another word for the specialty already read adds nothing; another specialty is left over.
        if ((found[term.kind] && found[term.kind] !== term.value) || (term.kind === 'location' && elsewhere(term, to))) continue
        found[term.kind] = term.value
      } else found[term.kind] = true
      state.fill(term.kind === 'specialty' ? 'specialty' : 'read', from, to)
      return true
    }
    return false
  }

  // The directory's own towns come before any other place.
  const longest = Math.min(words.length, 12)
  const windows: [from: number, to: number][] = []
  for (let size = longest; size; size--) for (let from = 0; from + size <= words.length; from++) windows.push([from, from + size])
  const ownTown = windows.some(([from, to]) => termsAt(from, to).some(t => t.kind === 'location' && !elsewhere(t, to)))
  const place = ownTown ? null : findPlace?.(words, FILLER)
  const placeIn = (these: string[]) => {
    const hit = findPlace?.(these, FILLER)
    return hit && hit.from === 0 && hit.to === these.length ? hit.id : null
  }
  /** "Sleepy Eye", "Heart Butte": a place whose name holds a word that means something else alone. */
  const placeWithTerm = (from: number, to: number) => {
    if (ownTown || to - from < 2 || to - from > 6) return null
    const holds = windows.some(([a, b]) => a >= from && b <= to && b - a < to - from && partOfName(termsAt(a, b)))
    return holds ? placeIn(words.slice(from, to)) : null
  }
  let urgent = false
  for (const [from, to] of windows) {
    // "PT" and "pediatric" depend on the rest: read after it.
    if (!free(from, to) || (to - from === 1 && (words[from] === 'pt' || FOR_CHILDREN.includes(words[from])))) continue
    const id = found.location ? null : place && place.from === from && place.to === to && placeNext(words, from) ? place.id : undefined
    if (id) {
      found.location = id
      state.fill('read', from, to)
    } else if (take(from, to)) continue
    else if (URGENT_WORDS.has(words.slice(from, to).join(' '))) {
      urgent = true
      state.fill('left', from, to)
    } else if (!found.location) {
      found.location = placeWithTerm(from, to)
      if (found.location) state.fill('read', from, to)
    }
  }

  const topical = () => urgent || spoken.some(s => s.meaning.topic)
  const special = () => Boolean(found.specialty) || spoken.some(s => s.meaning.of === 'specialty')
  words.forEach((word, i) => {
    if (word !== 'pt' || state[i]) return
    // "Pt Pleasant" is Point Pleasant: a place after "in" or with its state, and never physical therapy.
    const to = [i + 5, i + 4, i + 3, i + 2].find(end => end <= words.length && free(i, end) && placeIn(['point', ...words.slice(i + 1, end)]))
    if (to) {
      const id = !found.location && (placeNext(words, i) || to - i > 2) ? placeIn(['point', ...words.slice(i + 1, to)]) : null
      if (id) found.location = id
      state.fill(id ? 'read' : 'left', i, to)
      return
    }
    // "Pt with asthma", "diabetic pt": the patient. "Pt with knee pain needs PT": the second is the therapy.
    const first = words.indexOf('pt') === i && !/^needs?$/.test(words[i - 1] ?? '')
    if (PATIENT_NEXT.has(words[i + 1]) || (first && topical())) state[i] = 'read'
    // Beside another specialty it is left over: "ortho PT".
    else if (!spoken.some(s => s.meaning.of === 'specialty' && !s.meaning.topic)) take(i, i + 1)
  })
  words.forEach((word, i) => {
    if (state[i] || !FOR_CHILDREN.includes(word) || (!special() && !urgent && take(i, i + 1))) return
    found.children = true
    state[i] = 'read'
  })
  // Any other place in the words nothing has read: "dermatologist waukesha".
  if (!found.location && findPlace) {
    const open = words.map((_, i) => i).filter(i => !state[i] || state[i] === 'left')
    const hit = findPlace(open.map(i => words[i]), FILLER), at = hit ? open.slice(hit.from, hit.to) : []
    // "Heart center" is a clinic, though Pennsylvania has a Center: that town is said alone, with "in" or with its state.
    const clinicWord = at.length === 1 && words[at[0]] === 'center' && words.length > 1 && !placeNext(words, at[0])
    if (hit && !clinicWord && at.every(i => !state[i])) {
      found.location = hit.id
      for (const i of at) state[i] = 'read'
    }
  }

  if (urgent) {
    found.specialty = null
    state.forEach((s, i) => { if (s === 'specialty') state[i] = 'left' })
  }
  const clear = !urgent && words.every((w, i) => state[i] ? state[i] !== 'left' : FILLER.has(w))
  spoken.sort((a, b) => a.from - b.from)
  const { said, left } = weigh(urgent ? spoken.filter(s => s.meaning.of === 'plan') : spoken, found, clear)
  for (const s of urgent ? [...left, ...spoken.filter(o => o.meaning.of === 'specialty')] : left) state.fill('left', s.from, s.to)
  const reading: PhraseReading = { ...found, rest: words.filter((w, i) => state[i] === 'left' || (!state[i] && !FILLER.has(w))),
    ...(said.length ? { said } : {}), ...(urgent ? { urgent } : {}) }
  if (found.location?.startsWith('state:')) return noDistance(reading)
  // Near a place without a number, and a ZIP code, too small an area to look in alone, look a set distance around it.
  if (found.location && found.within === null && (words.some((w, i) => !state[i] && NEAR.has(w)) || found.location.startsWith('zip:'))) reading.within = NEAR_MILES
  return reading
}

/** A distance with nowhere to measure it from is left over, as words. */
function noDistance(reading: PhraseReading): PhraseReading {
  return reading.within === null ? reading : { ...reading, within: null, rest: [...reading.rest, reading.within + ' miles'] }
}

/** The filters of a reading alone, without the words about it. */
export function filtersOf(reading: PhraseReading): PhraseFilters {
  const { rest: _rest, said: _said, urgent: _urgent, ...filters } = reading
  void _rest
  void _said
  void _urgent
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
