import { describe, it, expect } from 'vitest'
import { detectSensitive, MAX_INPUT_CODEPOINTS, TOO_LONG_LABEL } from './sensitiveData'
import { refuse, refusalFromError, STANDING_LINE, type Refusal } from './phiGuard'
import { ApiError } from './api'
import corpus from '../test/phiParityCorpus.json'

/**
 * The parity corpus, the same cases the API's own detector is tested on. Every case
 * here must produce the same rule list as the API's detector does; if one
 * side's pattern moves without the other, this and the API's test both start
 * failing.
 */
const PARITY_CASES: [string, string[]][] = [
  // ssn -- dashes or spaces required, because a bare 9-digit run in a provider
  // directory is far more often a fax or an NPI.
  ['SSN 123-45-6789', ['ssn']],
  ['123 45 6789', ['ssn']],
  ['fax 2625550180 and NPI 123456789', []],
  // dob -- a date alone is ordinary here, so a birth-date word has to sit next
  // to it.
  ['called re: J. Alvarez DOB 4/12/1961', ['dob']],
  ['d.o.b. 04/12/1961', ['dob']],
  ['born on 1/2/70', ['dob']],
  ['re-verify 03/2026', []],
  // mrn
  ['MRN: 88213', ['mrn']],
  ['chart number A2291', ['mrn']],
  ['medical record number 44821', ['mrn']],
  // member-id
  ['member id 9928311', ['member-id']],
  ['subscriber id XZ8823', ['member-id']],
  ['policy number 88123', ['member-id']],
  // patient-name -- the marker word is what makes this safe to flag, and the
  // stop-list keeps ordinary directory phrases out.
  ['patient Alvarez called back', ['patient-name']],
  ['pt. J. Chen needs a referral', ['patient-name']],
  ['client Ramirez', ['patient-name']],
  ['Pedi pt. Only', []],
  ['pt. Referrals go to the front desk', []],
  ['patient portal is down', []],
  ['Patient Access line', []],
  ['new patient forms', []],
  // The ordinary content of a real note, which must stay quiet.
  ['ask for Denise', []],
  ['no longer takes Tarnwell Health', []],
  ['', []],
  ['abc', []],
]

describe('the detector, against the backend parity corpus', () => {
  it.each(PARITY_CASES)('%s -> %j', (text, expected) => {
    expect(detectSensitive(text).map((f) => f.kind)).toEqual(expected)
  })
})

/**
 * Not from the API's file -- this states a required allowance ("a normal date
 * and an office phone pass") as a case the parity corpus above doesn't happen
 * to spell out.
 */
describe('the allowances the order names by name', () => {
  it('lets a normal date through', () => {
    expect(refuse({ field: 'Office hours 9-5, call back 03/14/2026' })).toBeNull()
  })

  it('lets an office phone number through', () => {
    expect(refuse({ field: 'Office phone 262-555-0199' })).toBeNull()
  })
})

/** The SYNTHETIC corpus: each string was verified to trip exactly its one
 *  rule. Used identically on the API side, so a shared case failing here or
 *  there points at the same drift. */
const SYNTHETIC: Record<string, string> = {
  ssn: 'SYNTHETIC SSN 000-00-0000',
  dob: 'SYNTHETIC DOB 01/01/1900',
  mrn: 'SYNTHETIC MRN TEST0000',
  'member-id': 'SYNTHETIC member ID TEST0000',
  'patient-name': 'SYNTHETIC patient Zzsynthetic',
}
const CLEAN = 'SYNTHETIC clean note: call the front desk, re-verify 03/2026, fax 262-555-0199'

describe('refuse()', () => {
  it('checks URL text and individual query values as supplied by the caller', () => {
    const link = new URL('https://example.test/?dept=Patient+Portal&note=pt.+Zzsynthetic&ref=000-00-0000')
    expect(refuse({ link: link.href })?.kinds).toEqual(['ssn'])
    expect(refuse({ dept: link.searchParams.get('dept') })).toBeNull()
    expect(refuse({ note: link.searchParams.get('note') })?.kinds).toEqual(['patient-name'])
  })

  it('returns the expected kinds in order for every shared case', () => {
    for (const { id, text, expected } of corpus.cases) {
      const refusal = refuse({ notes: text })
      if (expected.length === 0) expect(refusal, id).toBeNull()
      else expect(refusal?.kinds, id).toEqual(expected)
    }
  })

  it.each(Object.entries(SYNTHETIC))('flags the synthetic %s string with exactly that kind', (kind, text) => {
    const refusal = refuse({ field: text })
    expect(refusal).not.toBeNull()
    expect(refusal!.kinds).toEqual([kind])
  })

  it('passes the synthetic clean note -- a normal date and an office phone number', () => {
    expect(refuse({ field: CLEAN })).toBeNull()
  })

  it('passes an empty, missing or non-string value without throwing', () => {
    expect(refuse({ a: '' })).toBeNull()
    expect(refuse({ a: null })).toBeNull()
    expect(refuse({ a: undefined })).toBeNull()
  })

  it('names the field that refused', () => {
    const refusal = refuse({ notes: CLEAN, reason: SYNTHETIC.ssn })
    expect(refusal).not.toBeNull()
    expect(refusal!.field).toBe('reason')
  })

  it('refuses on the first field to match, in the order given', () => {
    const refusal = refuse({ subject: SYNTHETIC.ssn, body: SYNTHETIC.dob })
    expect(refusal!.field).toBe('subject')
    expect(refusal!.kinds).toEqual(['ssn'])
  })

  it('never includes the matched text in the message', () => {
    const refusal = refuse({ field: SYNTHETIC.ssn })!
    expect(refusal.message).not.toContain('000-00-0000')
    expect(refusal.message).not.toContain(SYNTHETIC.ssn)
  })

  it('builds the message from the label, matching the server’s own wording', () => {
    const refusal = refuse({ field: SYNTHETIC.ssn })!
    expect(refusal.message).toBe(
      'Not saved. This looks like a Social Security number. Take it out and try again.',
    )
  })

  it('names the kind for every rule, never a generic sentence', () => {
    for (const [kind, text] of Object.entries(SYNTHETIC)) {
      const refusal = refuse({ field: text })!
      expect(refusal.message.toLowerCase()).not.toBe('not saved.')
      expect(refusal.kinds).toEqual([kind])
    }
  })

  it('reads a too_long finding as its own sentence, not "This looks like <the bound>."', () => {
    // Length warnings use the label directly.
    const refusal = refuse({ field: 'a'.repeat(MAX_INPUT_CODEPOINTS + 1) })!
    expect(refusal.kinds).toEqual(['too_long'])
    expect(refusal.message).toBe(`Not saved. ${TOO_LONG_LABEL}`)
    expect(refusal.message).not.toContain('This looks like')
  })

  it('joins more than one kind with "and"', () => {
    // patient-name after a dob marker: "patient Zzsynthetic DOB 01/01/1900"
    // trips both dob and patient-name in the browser's rule order.
    const text = 'SYNTHETIC patient Zzsynthetic DOB 01/01/1900'
    const refusal = refuse({ field: text })!
    expect(refusal.kinds).toEqual(['dob', 'patient-name'])
    expect(refusal.message).toContain(' and ')
  })
})

describe('STANDING_LINE', () => {
  it('is the exact sentence the order specifies', () => {
    expect(STANDING_LINE).toBe('Leave out patient names, birth dates and record numbers.')
  })
})

describe('refusalFromError()', () => {
  it('maps a phi_refused ApiError onto a Refusal', () => {
    const err = new ApiError(422, 'Not saved. This looks like a Social Security number. Remove patient identifiers and try again.')
    err.refusal = { field: 'notes', rules: ['ssn'] }
    const refusal = refusalFromError(err)
    expect(refusal).toEqual<Refusal>({
      field: 'notes',
      kinds: ['ssn'],
      message: 'Not saved. This looks like a Social Security number. Remove patient identifiers and try again.',
    })
  })

  it('returns null for an ApiError with no refusal', () => {
    expect(refusalFromError(new ApiError(500, 'Request failed (500)'))).toBeNull()
  })

  it('returns null for a plain Error', () => {
    expect(refusalFromError(new Error('boom'))).toBeNull()
  })

  it('returns null for a non-Error value', () => {
    expect(refusalFromError('nope')).toBeNull()
  })
})
