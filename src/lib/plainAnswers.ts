/**
 * A yes or no cell, read by one closed rule: a plan taken or not, new patients, children, Spanish.
 *
 * An answer is kept only when the WHOLE cell is a plain answer from the closed lists below ("Y", "No",
 * "Accepting", "Not taken", "In-network", a check mark), compared with case, accents, spacing and a final period set
 * aside. Anything else is unknown: a plain answer followed by more words ("Y - 3 month wait", "Si - solo ingles"),
 * "N/A", "Not sure", "Closed Saturdays", "0+". No note is ever split off and read; the review asks the person about
 * each value left unknown. A lone 0 or 1 is an answer only in a column that holds nothing but 0 and 1.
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
  'declined', 'does not take', "doesn't take", 'do not take')

const YES_IN: Record<AnswerKind, Set<string>> = {
  insurer: set('in network', 'in-network', 'in net', 'inn', 'par', 'participating', 'contracted', 'credentialed', 'accept', 'take'),
  new_patients: set('accepting new patients', 'taking new patients', 'open to new patients', 'accepting new',
    'accepting patients', 'taking new', 'open panel', 'panel open', 'accepting new pts', 'yes accepting',
    'new patients welcome'),
  pedi: set('kids only', 'children only', 'child only', 'pediatric only', 'pediatrics only', 'peds only', 'pedi only',
    'pediatric', 'pediatrics', 'peds', 'all ages', 'sees children', 'children', 'kids', 'children welcome'),
  spanish: set('s', 'se habla', 'habla espanol', 'se habla espanol', 'spanish', 'espanol', 'bilingual',
    'spanish spoken', 'speaks spanish', 'si se habla'),
}
const NO_IN: Record<AnswerKind, Set<string>> = {
  insurer: set('out of network', 'out-of-network', 'oon', 'non-par', 'non par', 'nonpar', 'non-participating',
    'non participating', 'not participating',
    'not in network', 'not contracted', 'termed', 'terminated', 'not credentialed'),
  new_patients: set('not accepting new patients', 'not taking new patients', 'closed to new patients', 'panel closed',
    'closed panel', 'panel full', 'full panel', 'not accepting patients', 'no new patients'),
  pedi: set('adults only', 'adult only', '18 and over', '18 and up', '18 and older', 'over 18', '21 and over',
    'no kids', 'no children', 'no peds', 'no pediatrics', 'adults'),
  spanish: set('english only', 'no spanish'),
}

/** "18+" in a children column: adults only. */
const PLUS_AGE = /^\s*(\d{1,2})\s*\+\s*$/
/** The only characters a plain answer holds; anything else (":", "(", "/") makes it more than one answer. */
const PLAIN_TEXT = /^[a-z0-9' -]+$/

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

/** The whole cell as the lists hold it: lower case, accents set aside, spacing collapsed, a final period off; ''
 *  when it holds anything else ("Y/N", "Yes (waitlist)") or more than one line. */
function whole(raw: string): string {
  const plain = raw.replace(/’/g, "'").normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  if (/[\n\r]/.test(plain)) return ''
  const t = plain.split(/\s+/).filter(Boolean).join(' ').replace(/\.+$/, '').trim()
  return PLAIN_TEXT.test(t) ? t : ''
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
  if (binary && (raw === '0' || raw === '1')) return raw === '1' ? 'Y' : 'N'
  if (NOT_ANSWERS.has(fold(raw))) return 'U'
  if (kind === 'pedi') {
    const age = PLUS_AGE.exec(raw)
    if (age && Number(age[1]) >= 18) return 'N'
  }
  const w = whole(raw)
  return (w && plain(w, kind)) || 'U'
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
export function planEntry(item: string, isKnown?: (name: string) => boolean): PlanEntry {
  const read = readEntry(item)
  if (!isKnown || isKnown(read.name)) return read
  // A known insurer with words the standard list does not know ("Aetna inactive", "Former Aetna"): not a plan of the
  // clinic's own taken, but that insurer, asked. An entry with no known insurer in it stays the clinic's own plan.
  const span = knownSpan(read.name, isKnown)
  if (!span) return read
  if (read.mark === 'Y') {
    const t = item.replace(/\s+/g, ' ').trim()
    return { name: span, mark: 'U', note: `The insurance cell says “${t.slice(0, 40)}”, which is not a plain plan name, so ${span} is left unknown.` }
  }
  return { ...read, name: span }
}

/** Line words that name no insurer by themselves: a name of the clinic's own may hold one ("Tarn HMO"). */
const LINE_WORDS = set('hmo', 'ppo', 'epo', 'pos', 'commercial', 'chip', 'va', 'plan', 'plans', 'health')

/** The longest run of words in a name that is a known insurer ("Aetna" in "Aetna until 2024"), or ''. */
function knownSpan(name: string, isKnown: (name: string) => boolean): string {
  const ws = name.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean)
  for (let len = ws.length - 1; len >= 1; len -= 1) {
    for (let at = 0; at + len <= ws.length; at += 1) {
      const span = ws.slice(at, at + len).join(' ')
      if (!LINE_WORDS.has(fold(span)) && isKnown(span)) return span
    }
  }
  return ''
}

function readEntry(item: string): PlanEntry {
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
