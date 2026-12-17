/**
 * A yes or no cell, read by one closed rule: a plan taken or not, new patients, children, Spanish.
 *
 * An answer is kept only when the whole cell is a plain answer from the lists below ("Y", "No", "Accepting",
 * "Not taken", a check mark), or a plain answer followed by a separator and a note ("Y - 3 month wait",
 * "N - full until Feb") whose note has nothing of the opposite sense in it. Everything else is unknown: "N/A",
 * "Not sure", "Closed Saturdays", "Full time", "Ages 0+", a cell with a question mark. Nothing is matched by its
 * first word, so a note is never read as an answer. A lone 0 or 1 is an answer only in a column that holds
 * nothing but 0 and 1.
 *
 * The server reads cells by the same rule (app/plain_answers.py); both test suites read one file of cases
 * (src/test/plain-answers.json here, tests/data/plain-answers.json there).
 */

export type AnswerKind = 'insurer' | 'new_patients' | 'pedi' | 'spanish'
export type Answer = 'Y' | 'N' | 'U' | ''

const set = (...xs: string[]) => new Set(xs)

const YES_MARKS = set('✓', '✔', '☑', '✅', '🗸')
const NO_MARKS = set('✗', '✘', '☒', '❌', '✕', '✖')

const COMMON_YES = set('y', 'yes', 'yes yes', 'true', 'x', 'si', 'accepting', 'accepted', 'accepts', 'open', 'taken',
  'taking', 'takes')
const COMMON_NO = set('n', 'no', 'false', 'closed', 'full', 'not accepting', 'not accepted', 'not taken', 'not taking',
  'declined', 'does not take', 'doesn t take', 'do not take')

const YES_IN: Record<AnswerKind, Set<string>> = {
  insurer: set('in network', 'in net', 'inn', 'par', 'participating', 'contracted', 'credentialed', 'accept', 'take'),
  new_patients: set('accepting new patients', 'taking new patients', 'open to new patients', 'accepting new',
    'accepting patients', 'taking new', 'open panel', 'panel open', 'accepting new pts', 'yes accepting',
    'new patients welcome'),
  pedi: set('kids only', 'children only', 'child only', 'pediatric only', 'pediatrics only', 'peds only', 'pedi only',
    'pediatric', 'pediatrics', 'peds', 'all ages', 'sees children', 'children', 'kids', 'children welcome'),
  spanish: set('s', 'se habla', 'habla espanol', 'se habla espanol', 'spanish', 'espanol', 'bilingual',
    'spanish spoken', 'speaks spanish', 'si se habla'),
}
const NO_IN: Record<AnswerKind, Set<string>> = {
  insurer: set('out of network', 'oon', 'non par', 'nonpar', 'non participating', 'not participating',
    'not in network', 'not contracted', 'termed', 'terminated', 'not credentialed'),
  new_patients: set('not accepting new patients', 'not taking new patients', 'closed to new patients', 'panel closed',
    'closed panel', 'panel full', 'full panel', 'not accepting patients', 'no new patients'),
  pedi: set('adults only', 'adult only', '18 and over', '18 and up', '18 and older', 'over 18', '21 and over',
    'no kids', 'no children', 'no peds', 'no pediatrics', 'adults'),
  spanish: set('english only', 'no spanish'),
}

// A note after a plain answer that says the opposite: the answer is left unknown ("Y - not Medicaid").
const NO_SENSE = set('no', 'not', 'n', 'non', 'none', 'never', 'closed', 'full', 'except', 'excluding', 'exclude',
  'excludes', 'excluded', 'exclusion', 'declined', 'declines', 'denied', 'termed', 'terminated', 'pending', 'oon',
  'nope', 'cannot', 'cant', 'doesnt', 'dont', 'isnt', 'wont', 'arent', 'wasnt', 'unavailable', 'stopped', 'ended',
  'nonpar', 'out')
const YES_SENSE = set('yes', 'y', 'accepting', 'accepts', 'accept', 'accepted', 'open', 'taking', 'takes', 'take',
  'taken', 'available', 'ok', 'okay', 'par', 'participating', 'si', 'welcome')
const PEDI_NO_SENSE = set('adult', 'adults', 'over')
const PEDI_YES_SENSE = set('kids', 'kid', 'children', 'child', 'pediatric', 'pediatrics', 'peds', 'pedi')

const SEPARATORS = '-–—:;,(/['
const PLUS_AGE = /^\s*(\d{1,2})\s*\+\s*$/
const DIGIT_AFTER = /^(y|n|yes|no)\s+(?=\d)/i

/** Cells that say plainly the answer is not known: unknown, and not counted as a cell that was not plain. */
const SAID_UNKNOWN = set('u', 'unknown')
/** Whole cells that are no answer, read before any note is looked for ("N/A" is not an N with a note). */
const NOT_ANSWERS = new Set([...SAID_UNKNOWN, 'n a', 'na', 'not applicable', 'not sure', 'unsure', 'tbd', 'idk', 'maybe',
  'varies', 'pending', 'call', 'ask', 'y n', 'yes no', 'yes or no', 'y or n'])

/** A cell's words, lower case, accents and punctuation set aside: "Sí." is "si", "N/A" is "n a". */
export function fold(text: string): string {
  const plain = (text ?? '').replace(/’/g, "'").normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  return (plain.match(/[a-z0-9]+/g) ?? []).join(' ')
}

function plain(key: string, kind: AnswerKind): 'Y' | 'N' | '' {
  if (COMMON_YES.has(key) || YES_IN[kind].has(key)) return 'Y'
  if (COMMON_NO.has(key) || NO_IN[kind].has(key)) return 'N'
  return ''
}

function opposite(rest: string, said: 'Y' | 'N', kind: AnswerKind): boolean {
  const found = fold(rest.replace(/n['’]t\b/gi, ' not')).split(' ')
  const any = (s: Set<string>) => found.some((w) => s.has(w))
  if (said === 'Y') {
    if (any(NO_SENSE)) return true
    return kind === 'pedi' && (any(PEDI_NO_SENSE) || [...rest.matchAll(/(\d{1,2})\s*\+/g)].some((m) => Number(m[1]) >= 18))
  }
  if (any(YES_SENSE)) return true
  return kind === 'pedi' && any(PEDI_YES_SENSE)
}

/** Y, N or U for one cell of a yes or no column of `kind`; '' for a blank cell. `binary`: the column holds nothing
 *  but 0 and 1, so 1 is a yes and 0 a no. */
export function plainAnswer(cell: string, kind: AnswerKind, binary = false): Answer {
  const raw = (cell ?? '').trim()
  if (!raw) return ''
  if (YES_MARKS.has(raw)) return 'Y'
  if (NO_MARKS.has(raw)) return 'N'
  // A question mark is doubt: "Yes?", "Spanish/Portuguese?".
  if (raw.includes('?') || raw.includes('¿')) return 'U'
  const key = fold(raw)
  if (binary && (key === '0' || key === '1')) return key === '1' ? 'Y' : 'N'
  if (NOT_ANSWERS.has(key)) return 'U'
  const said = plain(key, kind)
  if (said) return said
  if (kind === 'pedi') {
    const age = PLUS_AGE.exec(raw)
    if (age && Number(age[1]) >= 18) return 'N'
  }
  // A plain answer, a separator, then a note: the answer stands unless the note says the opposite.
  const cuts: number[] = []
  for (let i = 1; i < raw.length; i += 1) if (SEPARATORS.includes(raw[i])) cuts.push(i)
  const digit = DIGIT_AFTER.exec(raw)
  if (digit) cuts.push(digit[1].length)
  for (const i of cuts.sort((a, b) => a - b)) {
    const head = raw.slice(0, i)
    const rest = SEPARATORS.includes(raw[i]) ? raw.slice(i + 1) : raw.slice(i)
    const answer = plain(fold(head), kind)
    if (!answer) continue
    if (!fold(rest)) return answer
    return opposite(rest, answer, kind) ? 'U' : answer
  }
  return 'U'
}

/** Whether a column holds nothing but 0 and 1 (blanks aside), and at least one of them. */
export function isBinary(cells: readonly string[]): boolean {
  let seen = false
  for (const c of cells) {
    const t = (c ?? '').trim()
    if (!t) continue
    if (t !== '0' && t !== '1') return false
    seen = true
  }
  return seen
}

/** A filled cell left unknown because it is not a plain answer (counted for the review). */
export function notPlain(cell: string, kind: AnswerKind, binary = false): boolean {
  return plainAnswer(cell, kind, binary) === 'U' && !SAID_UNKNOWN.has(fold(cell))
}

/** A cell that says plainly the answer is not known ("U", "N/A", "?"): a column of these is still a yes/no one. */
export function saysUnknown(cell: string): boolean {
  const t = (cell ?? '').trim()
  return t === '?' || NOT_ANSWERS.has(fold(t))
}

// ── One name in a list of insurance plans ───────────────────────────────────

/** Qualifiers after a plan's name that say it is not taken ("Medicaid: no", "Aetna - termed"). */
const QUALIFIER_NO = set('n', 'no', 'not accepted', 'not taken', 'not accepting', 'not taking', 'termed',
  'terminated', 'non par', 'nonpar', 'non participating', 'out of network', 'oon', 'declined', 'not in network',
  'no longer', 'not participating')
/** Words that make a name in the list more than a name ("Aetna except HMO", "Aetna pending"). */
const QUALIFIER_WORDS = /\b(?:except|excluding|exclude|pending|termed|terminated|non|nonpar|not|no|n|only|oon|but|limited|some|verify|call|declined|out)\b/i

export interface PlanEntry {
  /** The plan's name, its qualifier taken off. */
  name: string
  mark: 'Y' | 'N' | 'U'
  /** Said in the review when the entry is not a plain name. */
  note?: string
}

/** One entry of an insurance list cell. Taken only when the whole entry is a plan's name ("Aetna", "BCBS PPO");
 *  one with a qualifier (a colon, dash or brackets and more words, "except", "pending", "termed", "non-par", "N")
 *  is not taken when the qualifier is a plain no ("Medicaid: no", "No Medicaid", "All except Medicaid"), and
 *  unknown otherwise ("Aetna (no HMO)", "Aetna - pending"), its name cleaned and a note said. */
export function planEntry(item: string): PlanEntry {
  const t = item.replace(/\s+/g, ' ').trim()
  const unknown = (name: string): PlanEntry => ({ name: name || t, mark: 'U',
    note: `The insurance cell says “${t.slice(0, 40)}”, which is not a plain plan name, so ${name || t} is left unknown.` })
  if (fold(t) === 'no fault') return { name: t, mark: 'Y' }
  let m = /^(?:all|all plans|all major|all major plans|any|everything)\s+(?:except|but|excluding|other than)\s+(.+)$/i.exec(t)
  if (m) return { name: m[1].trim(), mark: 'N' }
  m = /^(?:no|not|not accepting|not taking|except|excluding)\s+(.+)$/i.exec(t)
  if (m && !QUALIFIER_WORDS.test(m[1])) return { name: m[1].trim(), mark: 'N' }
  m = /^(.+?)\s*(?::\s*|\s[-–—]\s*|[-–—]\s+|\(\s*|\[\s*)(.+?)\s*[)\]]?\.?$/.exec(t)
  if (m && m[1].trim() && m[2].trim()) {
    return QUALIFIER_NO.has(fold(m[2])) ? { name: m[1].trim(), mark: 'N' } : unknown(m[1].trim())
  }
  m = /^(.+?)\s+(n|no|termed|terminated|non-?par|oon|declined|not accepted|not taken)\.?$/i.exec(t)
  if (m) return { name: m[1].trim(), mark: 'N' }
  if (QUALIFIER_WORDS.test(t)) {
    const at = t.search(QUALIFIER_WORDS)
    return unknown(at > 0 ? t.slice(0, at).trim() : t)
  }
  return { name: t, mark: 'Y' }
}
