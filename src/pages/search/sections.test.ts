import { describe, expect, it } from 'vitest'
import type { DirectoryEntry, OfficeNode } from '../../lib/directory'
import type { AgeMatch, Office } from '../../lib/types'
import {
  AGE_TIER_ORDER, CONFIRMED_LABEL, UNREAD_LABEL, ageSectionOf, confirmedFirst, entryOffices, groupSections, planSectionOf, sectionPlaces, sectionRuns,
} from './sections'

// Lane AG: the age sections Every office and By group share. Synthetic ids only.

const child = { from: 0, under: 216, label: 'Child (under 18)' }
const adult = { from: 216, label: 'Adult (18 and over)' }

const row = (id: number, age_match: AgeMatch | null, age_match_text: string | null = null) =>
  ({ id, age_match, age_match_text }) as Office

const node = (id: number, context = false) => ({ id, context }) as OfficeNode
const group = (id: number, officeIds: number[]): DirectoryEntry => ({
  kind: 'group', best_tier: 0, office_matches: officeIds.length,
  group: { id, name: `Group ${id}`, kind: '', website: '', matched_alias: null, match: null, context_total: 0 },
  practice_matches: [],
  places: [{
    id, name: '', kind: '', address_line: '', town: '', state: '', postal_code: '', website: '', match: null, context_total: 0,
    offices: officeIds.map((o) => node(o)),
  }],
  offices: [],
  office: null,
})
const lone = (id: number): DirectoryEntry => ({
  kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], offices: [], office: node(id),
})

describe('ageSectionOf', () => {
  it('has no section without an age, or on a row with no tier', () => {
    expect(ageSectionOf(row(1, 'match'), null)).toBeNull()
    expect(ageSectionOf(row(1, null), child)).toBeNull()
  })

  it('names the matches, and reads the plan wording for every other tier, in tier order', () => {
    const got = AGE_TIER_ORDER.map((t) => ageSectionOf(row(1, t, 'Sees children · ages not confirmed'), child)!)
    expect(got.map((s) => s.label)).toEqual([
      CONFIRMED_LABEL,
      'Sees children, ages not confirmed',
      'Sees part of this age group',
      'A clinician here sees this age. Confirm with the office.',
      'A clinician here sees this age; the office lists different ages',
      'Ages not recorded, call to check',
      "Doesn't see children (ages not confirmed)",
    ])
    expect(got.map((s) => s.rank)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(got.map((s) => s.tone)).toEqual(['ok', 'warn', 'warn', 'warn', 'warn', 'unknown', 'no'])
  })

  it("reads the adult mark on an adult query when the row's own label gives none", () => {
    expect(ageSectionOf(row(1, 'likely'), adult)!.label).toBe('Does not see children, ages not confirmed')
  })
})

describe('sectionRuns (Every office)', () => {
  it('groups consecutive rows by section, one heading per run', () => {
    const rows = [row(1, 'match'), row(2, 'match'), row(3, 'partial'), row(4, 'not_recorded')]
    const runs = sectionRuns(rows, (r) => ageSectionOf(r, child))
    expect(runs.map((r) => [r.section?.label, r.rows.map((x) => x.id)])).toEqual([
      [CONFIRMED_LABEL, [1, 2]],
      ['Sees part of this age group', [3]],
      ['Ages not recorded, call to check', [4]],
    ])
  })

  it('is one run with no section when no age is searched', () => {
    const runs = sectionRuns([row(1, null), row(2, null)], () => null)
    expect(runs).toEqual([{ section: null, rows: [row(1, null), row(2, null)] }])
  })
})

describe('groupSections (By group)', () => {
  const sectionOf = (o: Office) => ageSectionOf(o, child)
  const facts = (rows: Office[]) => new Map(rows.map((r) => [r.id, r]))

  it("puts each entry in its best office's section, sections in tier order, entries in server order", () => {
    const entries = [group(1, [10, 11]), group(2, [20]), lone(30), group(3, [40])]
    const out = groupSections(entries, facts([
      row(10, 'not_recorded'), row(11, 'partial'),
      row(20, 'match'),
      row(30, 'partial'),
      row(40, 'match'),
    ]), sectionOf)
    expect(out.map((s) => [s.section!.label, s.rows.map((e) => e.group?.id ?? e.office!.id)])).toEqual([
      [CONFIRMED_LABEL, [2, 3]],
      ['Sees part of this age group', [1, 30]],
    ])
  })

  it('reads an entry the join did not reach last, under its own heading', () => {
    const out = groupSections([group(1, [99]), group(2, [20])], facts([row(20, 'likely')]), sectionOf)
    expect(out.map((s) => s.section!.label)).toEqual(['Sees children, ages not confirmed', UNREAD_LABEL])
    expect(UNREAD_LABEL).toBe("We couldn't check ages for these")
    expect(out[1].section!.tone).toBe('unknown')
  })

  it('has no sections with no age, or while the join is still out', () => {
    const entries = [group(1, [10]), group(2, [20])]
    expect(groupSections(entries, null, sectionOf)).toEqual([{ section: null, rows: entries }])
    expect(groupSections(entries, facts([row(10, 'match')]), undefined)).toEqual([{ section: null, rows: entries }])
    expect(groupSections(entries, facts([row(10, null), row(20, null)]), sectionOf)).toEqual([{ section: null, rows: entries }])
  })

  it("counts only an entry's matched offices, never a phone-only context office", () => {
    const entry = group(1, [10])
    entry.places[0].offices.push(node(11, true))
    expect(entryOffices(entry).map((o) => o.id)).toEqual([10])
    const out = groupSections([entry], facts([row(10, 'partial'), row(11, 'match')]), sectionOf)
    expect(out[0].section!.label).toBe('Sees part of this age group')
  })
})

describe('plans picked in Every office', () => {
  const row = (id: number, answer: 'accepted' | 'unknown', extra: Partial<Office> = {}) =>
    ({ id, insurance: { Medicare: answer }, ...extra }) as unknown as Office

  it('puts the offices confirmed for a plan first and keeps the order inside each part', () => {
    const list = [row(1, 'unknown'), row(2, 'accepted'), row(3, 'unknown'), row(4, 'accepted')]
    expect(confirmedFirst(list, ['Medicare']).map((o) => o.id)).toEqual([2, 4, 1, 3])
    expect(confirmedFirst(list, []).map((o) => o.id)).toEqual([1, 2, 3, 4])
  })

  it('lets a searched age lead', () => {
    const list = [row(1, 'unknown', { age_match: 'match' }), row(2, 'accepted', { age_match: 'match' }), row(3, 'accepted', { age_match: 'not_recorded' })]
    expect(confirmedFirst(list, ['Medicare']).map((o) => o.id)).toEqual([2, 1, 3])
  })

  it('keeps each age heading in one piece, where one tier has two', () => {
    const sees = 'Sees children · ages not confirmed', not = 'Does not see children · ages not confirmed'
    const list = [[sees, 'unknown'], [not, 'accepted'], [sees, 'accepted'], [not, 'unknown']].map(([age_match_text, answer], i) =>
      row(i + 1, answer as 'accepted', { age_match: 'likely', age_match_text }))
    const ordered = confirmedFirst(list, ['Medicare'])
    expect(ordered.map((o) => o.id)).toEqual([3, 1, 2, 4])
    const sections = sectionPlaces(ordered, (o) => ageSectionOf(o, child))
    expect([...sections]).toEqual([['Sees children, ages not confirmed', { index: 1, count: 2 }], ['Does not see children, ages not confirmed', { index: 2, count: 2 }]])
  })

  it('names the two parts as the map does', () => {
    expect(planSectionOf(row(1, 'accepted'), ['Medicare'])).toMatchObject({ label: 'Confirmed for Medicare', tone: 'ok' })
    expect(planSectionOf(row(1, 'unknown'), ['Medicare'])).toMatchObject({ label: 'Not confirmed for Medicare', tone: 'unknown' })
    expect(planSectionOf(row(1, 'unknown'), ['Medicare', 'Medicaid', 'Tarnwell']).label).toBe('Not confirmed for any of these plans')
  })
})
