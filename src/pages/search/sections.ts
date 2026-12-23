import { matchedOffices, type DirectoryEntry, type OfficeNode } from '../../lib/directory'
import { confirmed } from '../../map/directory'
import { confirmedHeading, unconfirmedLine } from '../../map/words'
import type { AgeMatch, Office } from '../../lib/types'
import { tierDivider, type AgeQuery } from './age'

/**
 * The age sections both result views share: while a
 * patient's age is searched, the results read in sections -- confirmed for
 * this age first, then each "not sure" tier, then "call to check" -- each
 * under one `SectionHeader`. Every office puts each office in its own
 * section; By group puts each group in the section of its best-matching
 * office. With no age, there are no sections.
 */

/** The server's tier order (as the API's own tests pin it):
 *  the first is the best match. */
export const AGE_TIER_ORDER: readonly AgeMatch[] = [
  'match', 'likely', 'partial', 'via_clinician', 'clinician_conflict', 'not_recorded', 'marked_not_pediatric',
]

/** The status colour a section's dot takes (the spec's `.status` tones). */
export type SectionTone = 'ok' | 'warn' | 'no' | 'unknown'

export interface AgeSection {
  /** One key per heading: the words themselves (the two "likely" marks read
   *  differently, so they are two sections). */
  key: string
  label: string
  tone: SectionTone
  /** Place in `AGE_TIER_ORDER`; lower reads first. */
  rank: number
  /** What the section is about, for its mark: a patient's age unless it says a plan. */
  about?: 'plan'
}

/** The first section's heading: the one tier the divider list leaves blank. */
export const CONFIRMED_LABEL = 'Confirmed for this age'
/** Offices the one `/offices` join did not reach (past its first 1000),
 *  in words a clinic user understands. */
export const UNREAD_LABEL = "We couldn't check ages for these"

const TONE: Record<AgeMatch, SectionTone> = {
  match: 'ok',
  likely: 'warn',
  partial: 'warn',
  via_clinician: 'warn',
  clinician_conflict: 'warn',
  not_recorded: 'unknown',
  marked_not_pediatric: 'no',
}

/**
 * Tiers whose office ages sentence carries no recorded range, only the
 * office's mark or its absence ("Sees children · ages not confirmed", "Ages
 * not recorded", the not-pediatric mark): under that tier's own heading the
 * pill says the heading again in other words. Every other tier's sentence is
 * a real range ("Ages 0 to 17") and adds something.
 */
const SAYS_ONLY_THE_SECTION: ReadonlySet<AgeMatch> = new Set<AgeMatch>(['likely', 'not_recorded', 'marked_not_pediatric'])

/** True when an office's ages pill would only repeat the heading it sits
 *  under: its own section is that heading's, and its tier's sentence names
 *  no range. Decided by the tier, never by comparing words. */
export function agesRepeatSection(
  o: Pick<Office, 'age_match'>,
  own: AgeSection | null,
  heading: AgeSection | null,
): boolean {
  return Boolean(own && heading && own.key === heading.key && o.age_match && SAYS_ONLY_THE_SECTION.has(o.age_match))
}

const UNREAD: AgeSection = { key: 'unread', label: UNREAD_LABEL, tone: 'unknown', rank: AGE_TIER_ORDER.length }

/** The section an office sits in while an age is searched; null with no age
 *  (or a row the server sent without a tier). */
export function ageSectionOf(o: Pick<Office, 'age_match' | 'age_match_text'>, ageQuery: AgeQuery | null): AgeSection | null {
  if (!ageQuery || !o.age_match) return null
  const tier = o.age_match
  const label = tier === 'match' ? CONFIRMED_LABEL : tierDivider(tier, o.age_match_text, ageQuery.from >= 216)
  return { key: label, label, tone: TONE[tier], rank: AGE_TIER_ORDER.indexOf(tier) }
}

const tierOf = (o: Office) => (o.age_match ? AGE_TIER_ORDER.indexOf(o.age_match) : -1)

/** Every office with plans picked: the offices confirmed for one of them first, then the rest, as the map's
 *  list has them. Each part keeps the order it came in, and an age searched (`adults`: 18 and over) still leads,
 *  heading by heading: one tier can hold two, and each stays in one piece. */
export function confirmedFirst(offices: readonly Office[], plans: readonly string[], adults = false): Office[] {
  if (!plans.length) return [...offices]
  const heading = (o: Office) => tierDivider(o.age_match, o.age_match_text, adults)
  const headings = [...new Set(offices.map(heading))]
  const place = new Map(offices.map((o) => [o, headings.indexOf(heading(o))]))
  return [...offices].sort((a, b) => tierOf(a) - tierOf(b) || place.get(a)! - place.get(b)! || Number(confirmed(b, plans)) - Number(confirmed(a, plans)))
}

/** The section an office sits in while plans are picked and no age is. */
export function planSectionOf(o: Office, plans: readonly string[]): AgeSection {
  const known = confirmed(o, plans)
  const label = known ? confirmedHeading(plans) : unconfirmedLine(plans)
  return { key: label, label, tone: known ? 'ok' : 'unknown', rank: known ? 0 : 1, about: 'plan' }
}

export interface Section<T> {
  /** Null: the rows read with no heading (no age searched). */
  section: AgeSection | null
  rows: T[]
}

/**
 * Every office: consecutive runs of rows sharing one section. The server has
 * already put the rows in tier order, so each heading is drawn once, before
 * its run.
 */
export function sectionRuns<T>(rows: readonly T[], sectionOf: (row: T) => AgeSection | null): Section<T>[] {
  const runs: Section<T>[] = []
  for (const row of rows) {
    const section = sectionOf(row)
    const last = runs[runs.length - 1]
    if (last && (last.section?.key ?? '') === (section?.key ?? '')) last.rows.push(row)
    else runs.push({ section, rows: [row] })
  }
  return runs
}

/** Where a section stands in the whole list, and how many it holds there. */
export interface SectionPlace {
  /** 1-based. */
  index: number
  count: number
}

/** The sections of a whole list, by their key: what a page of it says about the ones it shows. */
export function sectionPlaces<T>(rows: readonly T[], sectionOf: (row: T) => AgeSection | null): Map<string, SectionPlace> {
  return new Map(sectionRuns(rows, sectionOf).flatMap(({ section, rows: held }, i) => (section ? [[section.key, { index: i + 1, count: held.length }]] : [])))
}

/** Every matched office in a By group entry (places, then the group's
 *  offices with no place, or the lone office). */
export function entryOffices(entry: DirectoryEntry): OfficeNode[] {
  if (entry.kind === 'office') return entry.office ? [entry.office] : []
  return [...entry.places.flatMap((p) => matchedOffices(p.offices)), ...matchedOffices(entry.offices ?? [])]
}

/**
 * By group: each entry in the section of its best-matching office (the
 * lowest tier among its offices the `/offices` join carries), the sections
 * in tier order and the entries in the server's order inside each. An entry
 * none of whose offices the join reached reads last, under its own heading.
 * One section with no heading when no age is searched, or while the join is
 * still out (`facts` null) -- the sections land with it.
 */
export function groupSections(
  entries: readonly DirectoryEntry[],
  facts: Map<number, Office> | null,
  sectionOf: ((o: Office) => AgeSection | null) | undefined,
): Section<DirectoryEntry>[] {
  if (!sectionOf || !facts) return [{ section: null, rows: [...entries] }]
  const byKey = new Map<string, Section<DirectoryEntry>>()
  let anySection = false
  for (const entry of entries) {
    let best: AgeSection | null = null
    for (const node of entryOffices(entry)) {
      const joined = facts.get(node.id)
      const s = joined ? sectionOf(joined) : null
      if (s) anySection = true
      if (s && (best === null || s.rank < best.rank)) best = s
    }
    const section = best ?? UNREAD
    const bucket = byKey.get(section.key)
    if (bucket) bucket.rows.push(entry)
    else byKey.set(section.key, { section, rows: [entry] })
  }
  // No age searched (every office reads null): no headings at all.
  if (!anySection) return [{ section: null, rows: [...entries] }]
  // A stable sort: two sections of one rank keep the order they first appear in.
  return [...byKey.values()].sort((a, b) => a.section!.rank - b.section!.rank)
}
