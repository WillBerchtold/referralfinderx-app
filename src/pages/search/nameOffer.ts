import { filtersOf, namesAny, readPhrase, writePlace, type PhraseFilters, type PhraseVocabulary } from '../../lib/phrase'
import { isSure, sayMeaning } from '../../lib/everydayWords'
import { detectSensitive } from '../../lib/sensitiveData'

/**
 * What the words in a clinic's name box say besides a name ("kidney doctor",
 * "cardiology in Milwaukee"), as one line that offers the page's own filters.
 * lib/phrase.ts reads them, as it does for the map page's phrase box; the
 * names are still searched as typed.
 */
export interface NameOffer {
  /** The line in order: its plain words, and each choice to press with the filters it sets. */
  line: (string | { label: string; filters: PhraseFilters })[]
  /** What Enter sets where no office has the name; null where the person has to choose. */
  enter: PhraseFilters | null
}

/** The most letters a question may have and still fit one line at a desk; a longer one is not asked. */
const ONE_LINE = 84

/** "Show Nephrology offices in Milwaukee that take Aetna and speak Spanish". */
function showWords(f: PhraseFilters, vocabulary: PhraseVocabulary): string {
  const does = [f.children && 'see children', f.plan && `take ${f.plan}`, f.spanish && 'speak Spanish', f.taking && 'are taking new patients'].filter(Boolean)
  const last = does.pop()
  return ['Show', f.specialty, 'offices', writePlace(f, vocabulary), last && `that ${does.length ? `${does.join(', ')} and ` : ''}${last}`].filter(Boolean).join(' ')
}

/**
 * The offer for what is typed. Null where the words name nothing, a question
 * is too long, or the text looks like a patient's details, which is never
 * read. The directory has no distance filter, so a distance is said as not
 * used. `takingAlone`: "taking new patients" lists offices with no other filter.
 */
export function offerFor(text: string, vocabulary: PhraseVocabulary, takingAlone: boolean): NameOffer | null {
  if (!text.trim() || detectSensitive(text).length) return null
  const reading = readPhrase(text, vocabulary), said = reading.said ?? []
  const filters: PhraseFilters = { ...filtersOf(reading), within: null }
  // A specialty or plan the directory does not have is left out, like a word it does not know.
  const unused = [...reading.rest, ...said.filter((m) => !m.here.length).map((m) => m.word)]
  if (/\d[\s-]*mi(les?)?\b/i.test(text) && reading.within !== null) unused.push(`${reading.within} miles`)
  const notUsed = unused.length ? ` Not used: ${unused.join(', ')}.` : ''
  const asks = said.filter((m) => m.here.length && !isSure(m))
  if (!asks.length) {
    const names = namesAny({ ...filters, taking: filters.taking && takingAlone })
    return names ? { line: [{ label: showWords(filters, vocabulary), filters }, notUsed], enter: filters } : null
  }
  const question = sayMeaning(asks[0])
  if (asks.length > 1 || (question + notUsed).length > ONE_LINE) return null
  // The reader's own question, each name in it a choice.
  const line: NameOffer['line'] = []
  let from = 0
  for (const name of asks[0].here) {
    const at = question.indexOf(name, Math.max(from, question.indexOf('”')))
    if (at < 0) return null
    line.push(question.slice(from, at), { label: name, filters: { ...filters, [asks[0].of]: name } })
    from = at + name.length
  }
  return { line: [...line, question.slice(from) + notUsed], enter: null }
}
