/**
 * Warns when free text looks like it contains patient information.
 *
 * This is a provider directory: every field is about an *office*, never about a
 * person receiving care. But the notes fields are free text, and free text is
 * where PHI leaks in tools like this -- someone pastes a patient's name and
 * date of birth into a note because it was the fastest way to remember why
 * they rang.
 *
 * Design constraints, both deliberate:
 *
 *   This module only detects; it never decides what happens on a match. That
 *   used to mean warn-never-block, but `phiGuard.ts`'s `refuse()` is now built
 *   directly on `detectSensitive` and does block a save.
 *   `SensitiveWarning` still only warns while someone types, using the
 *   same findings -- so which behavior a field gets is the caller's choice,
 *   not something fixed here. False positives are still certain -- a
 *   booking-delay note legitimately contains dates -- which is exactly why
 *   the choice is left to the caller instead of hard-coded in the detector.
 *
 *   It runs entirely in the browser and the text is never sent anywhere to be
 *   scanned. A detector that phones home about suspected PHI would be the
 *   exact problem it exists to prevent.
 *
 * Patterns are chosen for high signal rather than coverage. Bare phone numbers
 * and email addresses are NOT flagged: in a provider directory those are the
 * point of the record, and flagging them would bury the real warnings.
 *
 * Each rule checks a normalized copy first, then the original text if needed.
 * Normalization folds outlined characters, bounds combining marks and NFKC
 * expansions, and standardizes formatting, hyphens and whitespace.
 */

export type SensitiveKind = 'ssn' | 'dob' | 'mrn' | 'member-id' | 'patient-name' | 'too_long'

export interface SensitiveFinding {
  kind: SensitiveKind
  /** Shown as the warning headline. */
  label: string
  /** What to do instead. */
  hint: string
  /** The matched text, truncated -- so the user can see what was flagged. */
  sample: string
}

interface Detector {
  kind: SensitiveKind
  label: string
  hint: string
  pattern: RegExp
}

// --- the shared pre-pass ----------------------------------------------------
//
// The outlined block contains A–Z followed by 0–9. Fold it before NFKC so
// the result is independent of native support for these characters.
const OUTLINED_ASCII = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
function foldOutlined(text: string): string {
  return text.replace(/[\u{1ccd6}-\u{1ccf9}]/gu, (ch) => OUTLINED_ASCII[ch.codePointAt(0)! - 0x1ccd6])
}

// Fold this fixed list of hyphens while preserving range punctuation.
const DASH_CODEPOINTS = [
  0x058a, 0x05be, 0x1400, 0x1806, 0x2010, 0x2011, 0x2012, 0x2212,
  0x2e17, 0x2e1a, 0x2e40, 0x2e5d, 0x30a0, 0x10d6e, 0x10ead,
]
const DASH_CLASS = new RegExp(
  `[${DASH_CODEPOINTS.map((cp) => String.fromCodePoint(cp)).join('')}]`,
  'gu',
)

// The BOM separates words and digit groups.
const FEFF = String.fromCodePoint(0xfeff)

// Replace characters that expand beyond four code points with a space.
const NFKC_EXPAND_LIMIT = 4

// Cached per distinct character for the life of the module: Unicode's
// decomposition mappings are static. ASCII never expands under NFKC, so it
// is excluded before the cache is even consulted -- the common case never
// pays a Map lookup.
const nfkcExpandsCache = new Map<string, boolean>()

/** The number of Unicode code points in `text` -- never `text.length`, which
 * counts UTF-16 units and over-counts every astral character by one. Matches
 * Python's `len()` on a `str`. Used for every length judged against a ceiling
 * or a limit in this file: every detector length is measured in code points. */
function codePointLength(text: string): number {
  let n = 0
  for (const _ch of text) n += 1
  return n
}

function nfkcExpands(ch: string): boolean {
  const code = ch.codePointAt(0)
  if (code === undefined || code < 0x80) return false
  const cached = nfkcExpandsCache.get(ch)
  if (cached !== undefined) return cached
  const result = codePointLength(ch.normalize('NFKC')) > NFKC_EXPAND_LIMIT
  nfkcExpandsCache.set(ch, result)
  return result
}

// Iterates by code point, not UTF-16 code unit, so a surrogate pair (an
// astral character) is treated as one character, matching Python's
// per-codepoint iteration in the API's detector.
function boundNfkcExpansion(text: string): string {
  let out = ''
  for (const ch of text) {
    out += nfkcExpands(ch) ? ' ' : ch
  }
  return out
}

// --- the stream-safe bound --------------------------------------------------
//
// NFKC's canonical reordering is quadratic over a long run of combining
// marks (general category M) even when none of them individually expands
// past NFKC_EXPAND_LIMIT above -- `nfkcExpands` never fires for a bare
// combining mark (it has no compatibility decomposition), so a long run of
// them reaches the bulk `.normalize('NFKC')` call untouched. Matches the
// API's detector's mark-run collapse and its limit exactly; change both
// together. `\p{M}` reads the same general-category table
// `unicodedata.category(ch)[0] == "M"` reads on the server.
const MARK_RE = /\p{M}/u
const MAX_MARK_RUN = 30

function collapseMarkRuns(text: string): string {
  let out = ''
  let run = 0
  for (const ch of text) {
    if (MARK_RE.test(ch)) {
      run += 1
      if (run <= MAX_MARK_RUN) out += ch
      else if (run === MAX_MARK_RUN + 1) out += ' '
      // else: already represented by the one space above; drop it
    } else {
      run = 0
      out += ch
    }
  }
  return out
}

// --- the hard ceiling -------------------------------------------------------
//
// Text longer than this many code points is not scanned at all: neither the
// mark-run collapse above nor `boundNfkcExpansion` nor NFKC ever sees more
// than this many characters, because `detectSensitive` returns before any of
// them run. Matches the API's detector's input limit exactly
// -- change both together. This module only bounds its own work.
export const MAX_INPUT_CODEPOINTS = 20_000

export const TOO_LONG_LABEL = 'This text is too long to check safely'

// Unicode 16 treats the 42 marks and one compatibility letter added in
// Unicode 17 as unassigned. Keep them unchanged between normalization runs.
const NORMALIZATION_RUN =
  /[^\u1acf-\u1add\u1ae0-\u1aeb\ua7f1\u{10efa}\u{10efb}\u{11b60}-\u{11b67}\u{1e6e3}\u{1e6e6}\u{1e6ee}\u{1e6ef}\u{1e6f5}]+/gu

// Drop format characters except the BOM and map Unicode separators to spaces.
function normalize(text: string): string {
  return foldOutlined(text)
    .replace(NORMALIZATION_RUN, (run) => boundNfkcExpansion(collapseMarkRuns(run)).normalize('NFKC'))
    .replace(new RegExp(`(?!${FEFF})\\p{Cf}`, 'gu'), '')
    .replace(DASH_CLASS, '-')
    .replace(new RegExp(`[\\p{Zs}\\p{Zl}\\p{Zp}${FEFF}]`, 'gu'), ' ')
}

const WS = '\\t\\n\\x0b\\x0c\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF'

// Spell out ASCII case pairs so the Unicode regex counts code points in
// the gap and keeps ASCII word boundaries around the marker and date.
const DOB_MARKER = String.raw`(?:dob|d\.o\.b\.?|date of birth|born(?: on)?)`
  .replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`)

// --- an office phone after an insurance marker is not a member ID ------------
//
// "Insurance # 262-555-0199" and "Insurance number 1-800-555-0199" must pass;
// "member ID XZ8823" and "member ID 262-555-01999" (not phone-shaped: five
// digits in the last group) must still match. The `(?=[\w-]{4})` ahead of the
// negative lookahead changes no result on the parity corpus -- it is a cheap
// pre-check that skips the costlier phone-shape test at positions that could
// not match anyway, which otherwise gets retried at every offset inside a long
// run of the widened whitespace class above.
const MEMBER_ID_TAIL = '(?=[\\w-]{4})(?!(?:1-)?\\d{3}-\\d{3}-\\d{4}(?![\\w-]))[\\w-]{4,}'

// --- a linear separator -----------------------------------------------------
//
// `mrn` and `member-id` used to spell their optional ":"/"#" as two adjacent
// variable-length runs of the same class: `[WS]*[:#]?[WS]*`. Over a long run
// of nothing but whitespace that is two quantifiers with nothing telling them
// apart, so every way of splitting the run between them is retried once the
// `[\w-]{4,}` tail fails -- quadratic in the run's length, and V8 pays it on
// every keystroke this runs against. `SEP` says the same thing -- an optional
// separator letter surrounded by optional whitespace -- without the
// ambiguity: the trailing `[WS]*` only ever runs immediately after a literal
// `:` or `#`, so a run of plain whitespace is consumed once, by the leading
// `[WS]*`, with nothing left to backtrack into. Matches the API's detector's
// separator exactly.
const SEP = `[${WS}]*(?:[:#][${WS}]*)?`

const DETECTORS: Detector[] = [
  {
    kind: 'ssn',
    label: 'Looks like a Social Security number',
    hint: 'Remove it. An SSN should never be recorded against a provider record.',
    // Requires the dashes or spaces: a bare 9-digit run is far more often a
    // fax, an NPI or a claim number than an SSN. The separator is WS, not bare
    // \s -- see `WS` in the header.
    pattern: new RegExp(`\\b\\d{3}[-${WS}]\\d{2}[-${WS}]\\d{4}\\b`, 'g'),
  },
  {
    kind: 'dob',
    label: 'Looks like a date of birth',
    hint: 'Remove it. A date only becomes a birth date when it belongs to a person.',
    pattern: new RegExp(String.raw`\b${DOB_MARKER}\b[^\n]{0,15}?\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b`, 'gu'),
  },
  {
    kind: 'mrn',
    label: 'Looks like a medical record number',
    hint: 'Remove it. Chart identifiers belong in the EHR, not the directory.',
    // The word boundary sits inside the branches that end in a word character,
    // never after one that can end in `#`: \b cannot match between `#` and a
    // space, so a trailing \b would leave "chart # A2291" unflagged. Mirrored
    // in the API's detector -- change both together.
    pattern: new RegExp(
      `\\b(?:mrn\\b|medical record\\b(?: number\\b| #)?|chart (?:number\\b|#))${SEP}[\\w-]{4,}`,
      'gi',
    ),
  },
  {
    kind: 'member-id',
    label: 'Looks like a member or subscriber ID',
    hint: "Remove it. Record whether the plan is accepted, not a patient's coverage.",
    // Same boundary placement as mrn, for the same reason: "subscriber #:
    // XZ8823" must flag. The tail is MEMBER_ID_TAIL, not a bare [\w-]{4,} --
    // see MEMBER_ID_TAIL above: an office phone written after the marker is
    // not a match.
    pattern: new RegExp(
      `\\b(?:member|subscriber|policy|insurance)[${WS}]*(?:id\\b|number\\b|#)${SEP}${MEMBER_ID_TAIL}`,
      'gi',
    ),
  },
  {
    kind: 'patient-name',
    label: 'Looks like a patient name',
    hint: 'Describe the situation without naming the person.',
    // The marker is lower-case only, so "Patient: Jane Doe" is a known gap: a
    // capital marker or a colon also starts ordinary directory text ("New
    // patient: Next available in 3 weeks", "Pt. Alder Rd"). Initials and the
    // name are case-sensitive. The bare `\s` matches the same characters as
    // `WS` above, since ECMAScript's `\s` is that list exactly.
    pattern:
      /\b(?:patient|pt\.?|client)\s+(?:[A-Z]\.?\s*){0,2}(?!Only|Referral|Portal|Access|Intake|Info|Services|Care|Visits|Forms|Volume|Panel|Population|Load\b)[A-Z][a-z]{2,}/g,
  },
]

function truncate(text: string, limit = 40): string {
  if (text.length <= limit) return text
  const points = [...text]
  return points.length > limit ? `${points.slice(0, limit).join('')}…` : text
}

/**
 * Returns one finding per kind matched -- a note with three dates of birth is
 * one problem to fix, not three warnings to dismiss.
 *
 * Each kind is checked against *two* copies (detection never narrows): the
 * shared pre-pass (`normalize`) and the original text, unmodified. A kind
 * matches when either copy matches, because the two copies can each catch a
 * shape the other reads differently. The pre-pass only ever *adds* matches;
 * it never takes one away once the raw copy is checked too.
 * Matches the API's detector exactly -- including the one
 * exception to "one finding per kind matched": text longer than
 * `MAX_INPUT_CODEPOINTS` is still never scanned (no kind above can ever be
 * found in it), but that no longer comes back as `[]`. It comes back as
 * exactly one finding, `kind: 'too_long'`, so a caller that treats an empty
 * array as "nothing to refuse" -- `refuse()` in `phiGuard.ts` included --
 * refuses it like any other match.
 */
export function detectSensitive(text: string): SensitiveFinding[] {
  const raw = text || ''
  // Text longer than MAX_INPUT_CODEPOINTS is not scanned at all -- this
  // returns before normalize(), boundNfkcExpansion() or NFKC ever see it.
  // It returns one `too_long` finding instead of `[]`, never a slice of the
  // text itself as `sample` (see TOO_LONG_LABEL above). Matches the API's
  // detector.
  if (codePointLength(raw) > MAX_INPUT_CODEPOINTS) {
    return [{
      kind: 'too_long',
      label: TOO_LONG_LABEL,
      hint: 'Shorten it, then try again.',
      sample: '',
    }]
  }
  const norm = normalize(raw)
  const found: SensitiveFinding[] = []
  const normLen = codePointLength(norm)
  const rawLen = codePointLength(raw)
  for (const d of DETECTORS) {
    // Fresh regex each call: these carry the g flag, and a shared lastIndex
    // makes results depend on how many times the function has run.
    let m = normLen >= 4 ? new RegExp(d.pattern.source, d.pattern.flags).exec(norm) : null
    if (!m && rawLen >= 4) {
      m = new RegExp(d.pattern.source, d.pattern.flags).exec(raw)
    }
    if (m) {
      found.push({ kind: d.kind, label: d.label, hint: d.hint, sample: truncate(m[0].trim()) })
    }
  }
  return found
}
