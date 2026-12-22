import { ENGINE_NAME, isSystemName } from '../../../lib/systemActor'
import { formatDay } from '../../../lib/dates'
import { NOT_YET_CHECKED } from '../../../lib/fromListPlans'
import type { CompactOffice } from '../../../lib/compactResults'
import { showsMain, specialtyList } from '../../../lib/specialtyNames'
import type { InsuranceStatus, SpecialtyName } from '../../../lib/types'
import type { SealKind } from '../../../ui/VerificationStamp'

/* The words behind the Referral desk row's facts, kept
   apart from the parts (faceParts.tsx) that draw them. */

/** The seal a check earns, the way VerificationStamp picks it: no date is
 *  the empty outline, the engine (under either name) the rosette, a person
 *  the team tick. A date with no verifier named earns neither (null). */
export function sealKindOf(verifiedAt: string | null, verifiedBy: string | null): SealKind | null {
  if (!verifiedAt) return 'off'
  if (!verifiedBy) return null
  return isSystemName(verifiedBy) ? 'engine' : 'team'
}

/** The seal's own words: its hover text and its name for a screen reader. */
export function checkedWords(verifiedAt: string | null, verifiedBy: string | null): string {
  const day = formatDay(verifiedAt, { empty: '' })
  if (!day) return 'Not yet verified'
  if (!verifiedBy) return `Checked ${day}`
  return isSystemName(verifiedBy)
    ? `Verified ${day} by the ${ENGINE_NAME}`
    : `Checked ${day} by your team: ${verifiedBy}`
}

/** Each searched plan with the office's answer in words, in the order picked: "Accepts", "Does not accept", "Not sure". */
export function planAnswers(
  insurance: Record<string, InsuranceStatus>,
  plans: readonly string[],
  fromList: ReadonlySet<string> = new Set(),
): { plan: string; answer: InsuranceStatus; word: string }[] {
  return plans.map((plan) => {
    const answer = insurance[plan] ?? 'unknown'
    const word = answer === 'accepted' ? 'Accepts' : answer === 'declined' ? 'Does not accept'
      : insurance[plan] === undefined && fromList.has(plan) ? NOT_YET_CHECKED : 'Not sure'
    return { plan, answer, word }
  })
}

/**
 * The searched plans' answer, or how many plans the office takes when no plan is searched.
 * `fromList` is the set of plans picked from the standard
 * list: one of those with no answer for this office reads "Not yet checked"
 * where any other missing answer keeps "Not sure".
 */
export function insuranceFact(
  insurance: Record<string, InsuranceStatus> | null,
  plans: readonly string[],
  fromList: ReadonlySet<string> = new Set(),
): { word: string; tone: 'ok' | 'no' | 'unk'; title: string } | null {
  if (!insurance) return null
  if (plans.length > 0) {
    const answers = planAnswers(insurance, plans, fromList)
    const title = answers.map((a) => `${a.plan}: ${a.word}`).join('; ')
    if (answers.some((a) => a.answer === 'accepted')) return { word: 'Accepts', tone: 'ok', title }
    const open = answers.filter((a) => a.answer === 'unknown')
    if (open.length === 0) return { word: 'Does not accept', tone: 'no', title }
    // Not sure unless every plan still open was never checked.
    return { word: open.every((a) => a.word === NOT_YET_CHECKED) ? NOT_YET_CHECKED : 'Not sure', tone: 'unk', title }
  }
  const all = Object.values(insurance)
  if (all.length === 0) return { word: 'Not recorded', tone: 'unk', title: 'No plans recorded' }
  const taken = all.filter((a) => a === 'accepted').length
  // Nothing answered at all is not "0 plans" (that reads as "accepts none"):
  // it is not sure yet, as the record's "none confirmed yet" says.
  if (taken === 0 && all.every((a) => a === 'unknown')) {
    return { word: 'Not sure', tone: 'unk', title: `None of the ${all.length} plans on file is confirmed yet` }
  }
  return {
    word: `${taken} ${taken === 1 ? 'plan' : 'plans'}`,
    tone: taken > 0 ? 'ok' : 'unk',
    title: `Accepts ${taken} of the ${all.length} plans on file`,
  }
}


/**
 * A group row's Last checked: the oldest check across the sites the
 * search matched, and null the moment one of them was never verified -- a
 * group is only as fresh as its stalest office (the rule `/offices/groups`
 * already keeps for `verified_at`). Never the most recent, and never a seal:
 * it names no one. `null` with no site at all.
 */
export function oldestCheck(sites: readonly { verified_at: string | null }[]): { at: string | null } | null {
  if (sites.length === 0) return null
  let oldest: { at: string; time: number } | null = null
  for (const s of sites) {
    const time = s.verified_at ? Date.parse(s.verified_at) : Number.NaN
    if (Number.isNaN(time)) return { at: null }
    if (!oldest || time < oldest.time) oldest = { at: s.verified_at as string, time }
  }
  return { at: oldest ? oldest.at : null }
}

/** "Oldest site checked 2 Oct 2026", or "Oldest site not yet verified". */
export function oldestWords(check: { at: string | null }): string {
  const day = formatDay(check.at, { empty: '' })
  return day ? `Oldest site checked ${day}` : 'Oldest site not yet verified'
}

/**
 * The specialties a face shows -- the office's own list as the results
 * model built it, or, for a face built by hand from its node or row, that
 * source's list or specialty text. Never empty while the office says one.
 */
export function faceSpecialties(office: Pick<CompactOffice, 'specialties' | 'node' | 'row'>): SpecialtyName[] {
  if (office.specialties.length > 0) return office.specialties
  return specialtyList(office.node ?? office.row ?? {})
}

/** The specialties' hover words, the main one marked from two names (as SpecialtyLine titles it). */
export function specialtyTitle(list: readonly SpecialtyName[]): string {
  const ordered = [...list].sort((a, b) => Number(b.main) - Number(a.main))
  const mark = showsMain(ordered)
  return ordered.map((s) => (mark && s.main ? `${s.name} (main)` : s.name)).join(', ')
}
