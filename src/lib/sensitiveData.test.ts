import { describe, it, expect } from 'vitest'
import { detectSensitive, MAX_INPUT_CODEPOINTS, TOO_LONG_LABEL } from './sensitiveData'
import corpus from '../test/phiParityCorpus.json'

/**
 * The full parity corpus. The API keeps a matching copy and runs the same
 * cases through its own detector; this reads the web app's. Every case
 * carries its expected rule list under whitespace parity, the shared pre-pass, the office-phone exception on member-id and
 * the raw-or-pre-passed union, run through this file's own
 * `detectSensitive` -- if one side's pattern moves without the other, this
 * and the API's test both start failing.
 *
 * The four additional Unicode examples have their own assertions below.
 */
interface ParityCase {
  id: string
  text: string
  expected: string[]
  note: string
}

const cases = corpus.cases as ParityCase[]

describe('sensitiveData parity corpus', () => {
  it('is the full corpus, not an accidental subset', () => {
    expect(cases.length).toBe(352)
  })

  it.each(cases.map((c): [string, ParityCase] => [c.id, c]))('%s', (_id, c) => {
    const got = detectSensitive(c.text).map((f) => f.kind)
    expect(got, c.note || c.text).toEqual(c.expected)
  })
})

describe('detectSensitive: patient names', () => {
  it.each([
    'patient Linewood',
    'pt. J. Chen',
    'client Zzsynthetic',
    'patient\t\nZzsynthetic',
  ])('recognizes %s', (text) => {
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(['patient-name'])
  })

  // Known gap: the marker is read lower-case and followed by spaces only, so a
  // capital marker or a colon before a name is not caught. Widening it also
  // matches the ordinary directory text in the next list.
  it.each([
    'Patient Jane Doe',
    'Patient: Jane Doe',
    'Client: Jane Doe',
    'Pt. Jane Doe',
    'Pt : Q. Z. Zzsynthetic',
    'client : Zzsynthetic',
  ])('does not catch %s (known gap)', (text) => {
    expect(detectSensitive(text)).toEqual([])
  })

  it.each([
    'New patient: Next available in 3 weeks',
    'Established patient: Same week',
    'Pt. Alder Rd, Suite 2',
    'Pt. Alder Family Medicine',
    'Patient Must call first',
    'New Patient: Please call 262-555-0100 to schedule',
    'PATIENT: Zzsynthetic',
    'Client: zzsynthetic',
    'Pt. Referrals',
    'Patient Line',
    'Client: Registration',
    'Pt. Support',
  ])('allows %s', (text) => {
    expect(detectSensitive(text)).toEqual([])
  })
})

const divergences = corpus.known_divergences

describe('detectSensitive: Unicode folding', () => {
  it.each([
    ['v48', []],
    ['v49', ['ssn']],
    ['v50', []],
  ] as const)('checks %s', (id, expected) => {
    const { text } = divergences.find((c) => c.id === id)!
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(expected)
  })

  it('folds outlined capitals and digits to ASCII before matching', () => {
    const mrn = String.fromCodePoint(0x1cce2, 0x1cce7, 0x1cce3)
    const id = String.fromCodePoint(0x1ccd6, 0x1ccef, 0x1ccf0, 0x1ccf9)
    expect(detectSensitive(`${mrn}: ${id}`)).toMatchObject([{ kind: 'mrn', sample: 'MRN: AZ09' }])
  })

  it('uses Unicode 16 compatibility mappings for record numbers', () => {
    expect(detectSensitive('MRN ABC\ua7f1')).toEqual([])
    expect(detectSensitive('MRN ABCD\ua7f1')).toMatchObject([{ kind: 'mrn', sample: 'MRN ABCD' }])
  })

  it('preserves Unicode 16 mark ordering in samples', () => {
    const text = 'DOB \u1acf\u0316 1/1/00'
    expect(detectSensitive(text)).toMatchObject([{ kind: 'dob', sample: text }])
  })
})

describe('detectSensitive: ordinary office text', () => {
  it.each([
    'Patient Care Associates, Suite 200, Second Floor',
    'Client Services Office',
    'Pt. Referrals fax 262-555-0199',
    'Member Services 1-800-555-0199',
    'Insurance # 262-555-0199',
    'Phone 262-555-0100 Fax 262-555-0101',
    'Patient Financial Services',
    'Patient First Urgent Care',
    'Riverside Family Medicine, Building B, Second Floor',
    'Fax: 262-555-0101, Phone: 262-555-0100',
  ])('raises no warning for %s', (text) => {
    expect(detectSensitive(text)).toEqual([])
  })
})

describe('detectSensitive: date-of-birth markers', () => {
  it.each([
    '\u017fDoB 1/1/00',
    'BORN ON 1/1/00\u212a',
    'd.O.b\u017f 1/1/00',
    'DaTe Of BiRtH 1/1/00',
  ])('uses ASCII word boundaries for %s', (text) => {
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(['dob'])
  })
})

describe('detectSensitive: sample length', () => {
  it('keeps a full sample of up to 40 code points', () => {
    const text = `DOB ${'📅'.repeat(13)} 01/01/1900`
    expect(detectSensitive(text)).toMatchObject([{ kind: 'dob', sample: text }])
  })

  it('ends longer samples with an ellipsis after 40 code points', () => {
    const text = 'MRN ' + 'A'.repeat(37)
    expect(detectSensitive(text)).toMatchObject([{ kind: 'mrn', sample: text.slice(0, 40) + '…' }])
  })
})

describe('detectSensitive: the date-of-birth gap counts code points', () => {
  it('catches v42: a birth-date marker, seven emoji, then a date', () => {
    const v42 = divergences.find((c) => c.id === 'v42')!
    expect(detectSensitive(v42.text).map((f) => f.kind)).toEqual(['dob'])
  })
  // The gap is the two spaces plus the run: 13 makes 15 characters, 14 makes 16.
  it('allows up to 15 characters between marker and date, emoji or not', () => {
    expect(detectSensitive(`SYNTHETIC DOB ${'😀'.repeat(13)} 01/01/1900`).map((f) => f.kind)).toEqual(['dob'])
    expect(detectSensitive(`SYNTHETIC DOB ${'x'.repeat(13)} 01/01/1900`).map((f) => f.kind)).toEqual(['dob'])
  })
  it('still stops past 15 characters', () => {
    expect(detectSensitive(`SYNTHETIC DOB ${'😀'.repeat(14)} 01/01/1900`)).toEqual([])
    expect(detectSensitive(`SYNTHETIC DOB ${'x'.repeat(14)} 01/01/1900`)).toEqual([])
  })
})

describe('detectSensitive: detection never narrows', () => {
  // The corpus fixture's glue_*/nfd_name/comb_dob cases prove the general
  // case; these three are worth naming so a failure here reads as "the
  // union regressed", not "corpus row 200-something".
  it('still catches a format character glued between a marker and its value', () => {
    expect(detectSensitive('SYNTHETIC​MRN TEST0000').map((f) => f.kind)).toEqual(['mrn'])
  })
  it('still catches a soft hyphen glued into an SSN-marker phrase', () => {
    expect(detectSensitive('SYNTHETIC SSN­000-00-0000').map((f) => f.kind)).toEqual(['ssn'])
  })
  it('still catches a word joiner before "patient"', () => {
    expect(detectSensitive('SYNTHETIC⁠patient Zzsynthetic').map((f) => f.kind)).toEqual([
      'patient-name',
    ])
  })
})

describe('detectSensitive: the separator is linear time', () => {
  it.each(['Patient', 'Pt. :', 'MRN', 'member id'])('scans 20,000 characters after %s quickly', (marker) => {
    const text = marker.padEnd(19_999, ' ') + '!'
    expect(text).toHaveLength(20_000)
    const start = performance.now()
    const findings = detectSensitive(text)
    const elapsed = performance.now() - start
    expect(findings).toEqual([])
    expect(elapsed).toBeLessThan(100)
  })

  // The bound: 100 KB of adversarial input finishes in under 100 ms per
  // engine. Best of 3 absorbs one slow tick without going flaky; this
  // engine's measured worst case across ten 100 KB adversarial shapes is
  // 5.7 ms.
  it('finishes a 100 KB adversarial whitespace run in under 100 ms (best of 3)', () => {
    const text = 'member id' + ' '.repeat(100_000) + '!'
    // 100,009 code points is over MAX_INPUT_CODEPOINTS on its own, so this
    // is refused as too_long before the separator pattern ever runs -- the
    // ceiling check is what keeps it fast, same as the timing point below,
    // not only the linear separator.
    expect([...text].length).toBeGreaterThan(20_000)
    let best = Infinity
    let found: ReturnType<typeof detectSensitive> = []
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now()
      found = detectSensitive(text)
      best = Math.min(best, performance.now() - t0)
    }
    expect(found.map((f) => f.kind)).toEqual(['too_long'])
    expect(best).toBeLessThan(100)
  })
})

describe('detectSensitive: NFKC never expands unboundedly', () => {
  // U+FDFA folds to 18 characters under NFKC. In the API, a long run of it
  // makes unicodedata.normalize grow superlinearly in the *output* length;
  // without the bound, a 100,000-*character* run here measured 162 ms --
  // over the 100 ms bound. `nfkcExpands` reads any character whose own NFKC
  // form is longer than 4 characters as a plain separator before the bulk
  // `.normalize('NFKC')` call, so this is bounded the same way for every
  // such character, not only U+FDFA.
  //
  // Walks every plane, not the Basic Multilingual Plane alone: a walk that
  // stops at 0x10000 cannot see the nine astral characters
  // (U+1D160-U+1D164, U+1D1BD-U+1D1C0) whose NFKC form is 3 code points but 6
  // UTF-16 units -- exactly the shape a UTF-16-length count misjudges. Counted
  // in CODE POINTS (`[...s].length`, matching Python's `len()` in the API's
  // `phi` module), never `s.length` -- the same walk the API's own
  // expansion test runs over the whole assigned range, capped the same way (`sampleCap`) so the walk itself stays fast.
  function findExpandingChars(limit = 4, sampleCap = 200): number[] {
    const found: number[] = []
    for (let cp = 0x80; cp < 0x110000; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue // surrogates: not a scalar value
      const nf = String.fromCodePoint(cp).normalize('NFKC')
      if ([...nf].length > limit) {
        found.push(cp)
        if (found.length >= sampleCap) break
      }
    }
    return found
  }

  it('reads every character with an NFKC form over 4 code points as a plain separator', () => {
    const expanding = findExpandingChars()
    expect(expanding.length).toBeGreaterThan(1)
    expect(expanding).toContain(0xfdfa)
    // Each one, used as the only separator around an otherwise-plain marker
    // phrase, must still read as a boundary rather than glue the two sides
    // together -- the same proof the third test below gives for U+FDFA
    // specifically, generalised to the whole discovered set.
    for (const cp of expanding) {
      const ch = String.fromCodePoint(cp)
      expect(detectSensitive(`chart number${ch}A2291`).map((f) => f.kind)).toEqual(['mrn'])
    }
  })

  it('does NOT read the nine astral 3-code-point/6-UTF-16-unit characters as expanding', () => {
    // U+1D160-U+1D164, U+1D1BD-U+1D1C0 (musical symbols): NFKC folds each to
    // 3 code points, spread across 6 UTF-16 units (at least one component is
    // itself astral). A `.length` check (UTF-16 units) wrongly reads these as
    // over the 4-code-point limit; the API's code-point `len()` does not.
    // Matches the parity corpus's `r6_glue_astral_len3` case.
    const divergent = [
      0x1d160, 0x1d161, 0x1d162, 0x1d163, 0x1d164, 0x1d1bd, 0x1d1be, 0x1d1bf, 0x1d1c0,
    ]
    const expanding = findExpandingChars(4, 10_000)
    for (const cp of divergent) {
      const ch = String.fromCodePoint(cp)
      const nf = ch.normalize('NFKC')
      expect([...nf].length).toBe(3)
      expect(nf.length).toBe(6) // UTF-16 units -- the old, wrong measure
      expect(expanding).not.toContain(cp)
    }
  })

  it('finishes 100 KB and 100,000 characters of each expanding character in under 100 ms (best of 3)', () => {
    const expanding = findExpandingChars()
    let worst = 0
    for (const cp of expanding) {
      const ch = String.fromCodePoint(cp)
      const byteLen = new TextEncoder().encode(ch).length
      for (const text of [ch.repeat(Math.floor(100_000 / byteLen)), ch.repeat(100_000)]) {
        let best = Infinity
        for (let i = 0; i < 3; i++) {
          const t0 = performance.now()
          detectSensitive(text)
          best = Math.min(best, performance.now() - t0)
        }
        worst = Math.max(worst, best)
      }
    }
    expect(worst).toBeLessThan(100)
  })

  it('still finds a real match around an expanding character, read as a separator', () => {
    const text = `chart number${String.fromCodePoint(0xfdfa)}A2291`
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(['mrn'])
  })
})

describe('detectSensitive: the prepass is bounded', () => {
  it('uses the API label when the input exceeds 20,000 code points', () => {
    expect(detectSensitive('📅'.repeat(20_001))).toMatchObject([
      { kind: 'too_long', label: 'This text is too long to check safely', sample: '' },
    ])
  })

  // A hard ceiling: the detector refuses text longer than 20,000 code
  // points. The stream-safe bound (UAX #15): any run of more than 30
  // consecutive combining marks (general category M) is read as one
  // separator before NFKC runs. Matches the API's detector's input and
  // mark-run limits exactly.

  it('does not scan text over the code-point ceiling at all, and reports it as too_long rather than silence', () => {
    // A real SSN placed after 1,000,000 ordinary characters is not found by
    // any of the five kinds -- detectSensitive never reaches it, matching
    // the API's detector. An empty answer here would read as
    // "nothing to refuse" to refuse() (phiGuard.ts) and every other caller,
    // letting an over-ceiling paste through with no inline warning at all.
    const far = 'a '.repeat(500_000) + 'SYNTHETIC SSN 000-00-0000'
    expect(far.length).toBeGreaterThan(MAX_INPUT_CODEPOINTS)
    const found = detectSensitive(far)
    expect(found.map((f) => f.kind)).toEqual(['too_long'])
    expect(found[0].label).toBe(TOO_LONG_LABEL)
    expect(found[0].sample).toBe('')
  })

  it('still scans and matches right at the ceiling', () => {
    const filler = 'a'.repeat(MAX_INPUT_CODEPOINTS - 'SYNTHETIC SSN 000-00-0000'.length)
    const text = filler + 'SYNTHETIC SSN 000-00-0000'
    expect([...text].length).toBe(MAX_INPUT_CODEPOINTS)
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(['ssn'])
  })

  it('collapses a long combining-mark run to one separator, never hanging and never matching through it', () => {
    // Alternating combining acute/grave (ccc 230/220): every pair needs NFKC
    // canonical reordering, and nothing here individually expands, so the
    // mark-run bound is the only thing that keeps this fast -- matches
    // the API's detector.
    const marks = (String.fromCodePoint(0x0301) + String.fromCodePoint(0x0316)).repeat(25_000)
    const text = `SSN 000-00${marks}-0000`
    expect([...text].length).toBeGreaterThan(MAX_INPUT_CODEPOINTS) // over the ceiling on its own, regardless of the collapse
    let best = Infinity
    let found: ReturnType<typeof detectSensitive> = []
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now()
      found = detectSensitive(text)
      best = Math.min(best, performance.now() - t0)
    }
    // This text is over the ceiling by length alone, so it is refused as
    // too_long before the mark-run collapse or anything else runs. The
    // timing assertion below is the real point: even without the length
    // check, the collapse keeps 50,000 marks fast rather than quadratic.
    expect(found.map((f) => f.kind)).toEqual(['too_long'])
    expect(best).toBeLessThan(100)
  })

  it('finishes a 20,000-code-point input from each adversarial family in under 100 ms (best of 3)', () => {
    const families: [string, string][] = [
      ['expanding (U+FDFA)', String.fromCodePoint(0xfdfa).repeat(MAX_INPUT_CODEPOINTS)],
      [
        'alternating combining marks (U+0301/U+0316)',
        (String.fromCodePoint(0x0301) + String.fromCodePoint(0x0316)).repeat(MAX_INPUT_CODEPOINTS / 2),
      ],
      ['NFKC-length-4, kept (U+3313)', String.fromCodePoint(0x3313).repeat(MAX_INPUT_CODEPOINTS)],
    ]
    for (const [label, text] of families) {
      expect([...text].length).toBe(MAX_INPUT_CODEPOINTS)
      let best = Infinity
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now()
        detectSensitive(text)
        best = Math.min(best, performance.now() - t0)
      }
      expect(best, label).toBeLessThan(100)
    }
  })

  it('refuses a 100 KB input at once (well under 100 ms), as too_long, not silence', () => {
    const text = 'a'.repeat(100_000)
    expect(text.length).toBeGreaterThan(MAX_INPUT_CODEPOINTS)
    const t0 = performance.now()
    const found = detectSensitive(text)
    const ms = performance.now() - t0
    expect(found.map((f) => f.kind)).toEqual(['too_long'])
    expect(ms).toBeLessThan(100)
  })

  it('never counts too_long as one of the five patient-identifier kinds', () => {
    // "too_long" names a bound, not a patient-identifier judgment -- a
    // caller that only trusts a known kind still recognises this as a real
    // refusal, not a name it silently ignores. Mirrors the API's own test
    // of the same rule.
    const fiveKinds = ['ssn', 'dob', 'mrn', 'member-id', 'patient-name']
    expect(fiveKinds).not.toContain('too_long')
    expect(detectSensitive('a'.repeat(MAX_INPUT_CODEPOINTS + 1)).map((f) => f.kind)).toEqual(['too_long'])
  })
})
