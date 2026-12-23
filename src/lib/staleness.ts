import { createElement, Fragment } from 'react'
import type { ReactNode } from 'react'
import type { PillIntent } from '../ui/statusIntent'
import { isSystemName } from './systemActor'
import PersonName from '../ui/PersonName'
import { serverDate } from './serverTime'
import { formatDay } from './dates'

/**
 * How much a provider record can still be trusted.
 *
 * A referral directory's failure mode isn't a wrong-looking record, it's a
 * plausible-looking one that stopped being true. Insurance status and phone numbers
 * drift constantly and nothing in the data announces it, so the age of the last
 * human check is shown alongside the record rather than left to be guessed.
 *
 * The thresholds are a starting position, not a clinical standard -- most
 * directories re-attest quarterly, so 90 days is "fine" and 180 is "assume
 * nothing".
 */
const DAY = 24 * 60 * 60 * 1000
export const FRESH_DAYS = 90
export const STALE_DAYS = 180

export interface Staleness {
  /**
   * The pill vocabulary, not the message one: this says what the record
   * reports about itself, exactly as an insurance answer does. Never verified
   * is `unknown` -- nobody has asked -- and the three verified tiers run
   * accepted / pending / declined.
   */
  intent: PillIntent
  label: string
}

export function stalenessOf(verifiedAt: string | null, verifiedBy: string | null): Staleness {
  const { intent, label } = stalenessParts(verifiedAt, verifiedBy)
  return { intent, label }
}

/**
 * The tier, its label and the detail sentence in three parts around the
 * verifier's name (`StalenessDetail`). `person` is empty for a check no person
 * made and for a record nobody has checked: neither sentence names an account.
 */
function stalenessParts(verifiedAt: string | null, verifiedBy: string | null) {
  if (!verifiedAt) {
    return {
      intent: 'unknown' as PillIntent,
      label: 'Never verified',
      // Deliberately not inferred from updated_at: that timestamp moves when
      // someone fixes a typo, which is not evidence anyone rang the office.
      before: 'No one has confirmed this record against the office yet.',
      person: '',
      after: '',
    }
  }

  const then = serverDate(verifiedAt) ?? new Date(Number.NaN)
  const days = Math.floor((Date.now() - then.getTime()) / DAY)
  // An unreadable stamp reads "—", never "Invalid Date".
  const on = formatDay(then)
  // "Checked by <name>", or "Checked" when no person made the check: the line
  // above it (the record foot's stamp) already names who did.
  const person = verifiedBy && !isSystemName(verifiedBy) ? verifiedBy : ''
  const lead = person ? 'Checked by ' : 'Checked'
  const lower = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`

  if (days <= FRESH_DAYS) {
    return { intent: 'accepted' as PillIntent, label: `Verified ${on}`, before: lead, person, after: ` ${relative(days)}.` }
  }
  if (days <= STALE_DAYS) {
    return {
      intent: 'pending' as PillIntent,
      // The word carries the tier, not the color: three tiers that all read
      // "Verified" are only tellable apart by ink, which fails in grayscale
      // and for anyone who does not separate amber from green.
      label: `Reconfirm ${on}`,
      before: `Last ${lower(lead)}`,
      person,
      after: ` ${relative(days)}. Worth reconfirming.`,
    }
  }
  return {
    intent: 'declined' as PillIntent,
    label: `Unconfirmed ${on}`,
    before: `Last ${lower(lead)}`,
    person,
    after: ` ${relative(days)}. Treat insurance status and phone as unconfirmed.`,
  }
}

/**
 * The visible hint under the office record's stamp, "Checked by <PersonName>
 * today.". The caller supplies the paragraph around it.
 */
export function StalenessDetail({ verifiedAt, verifiedBy }: { verifiedAt: string | null; verifiedBy: string | null }): ReactNode {
  const { before, person, after } = stalenessParts(verifiedAt, verifiedBy)
  if (!person) return `${before}${after}`
  return createElement(Fragment, null, before, createElement(PersonName, { name: person }), after)
}

/**
 * The one word that stands beside a record's name, or nothing at all.
 *
 * The header pill is a claim about trust, so it is only ever made when there
 * is something to claim: a record nobody has checked gets no pill, and the
 * footer's verification stamp says "Not yet verified" in the muted ink
 * instead. A pill reading "Unknown" beside a provider's name would look like
 * a status the office gave us, which is the one thing it is not.
 *
 * The word carries the tier and the ink only reinforces it, so the three
 * verified tiers are tellable apart in grayscale.
 */
export function verificationPill(
  verifiedAt: string | null,
  verifiedBy: string | null,
): { intent: PillIntent; word: string } | null {
  if (!verifiedAt) return null
  const { intent } = stalenessOf(verifiedAt, verifiedBy)
  if (intent === 'pending') return { intent, word: 'Reconfirm' }
  if (intent === 'declined') return { intent, word: 'Unconfirmed' }
  return { intent: 'accepted', word: 'Verified' }
}

function relative(days: number): string {
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.round(days / 30)
  if (months < 24) return `${months} month${months === 1 ? '' : 's'} ago`
  return `${Math.round(days / 365)} years ago`
}
