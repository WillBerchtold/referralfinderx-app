import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { DirectoryEntry, OfficeNode, PlaceNode } from '../lib/directory'

// "Suggest a change for these 12 offices": which
// offices each level holds, and the one read for "every office". Every name
// here is synthetic.

const { directorySearch } = vi.hoisted(() => ({ directorySearch: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { directorySearch } }))

import {
  groupRecordScope, groupScope, loadNodeOffices, officeScope, placeRecordScope, scopeCount,
} from './bulkScope'

const office = (id: number, practiceId: number | null, over: Partial<OfficeNode> = {}): OfficeNode => ({
  id, name: `Office ${id}`, practice: practiceId ? { id: practiceId, name: `Practice ${practiceId}` } : null,
  specialty: 'Sample Specialty', phone: '262-555-0100', fax: '', website: '', new_patients: 'accepted',
  is_closed: false, verified_at: null, match: null, context: false, location: 'Sample Town', address_line: '',
  own_address: false, people: [], people_count: 0, ...over,
})
const place = (id: number, town: string, offices: OfficeNode[]): PlaceNode => ({
  id, name: '', kind: 'building', address_line: '1 Sample Street', town, state: 'WI', postal_code: '', website: '',
  match: null, context_total: 0, offices,
})
const entry = (groupId: number, places: PlaceNode[], direct: OfficeNode[] = []): DirectoryEntry => ({
  kind: 'group', best_tier: 0, office_matches: 0,
  group: { id: groupId, name: `Sample Group ${groupId}`, kind: 'health_system', website: '', matched_alias: null, match: null, context_total: 0 },
  practice_matches: [], places, offices: direct, office: null,
})

const tree = entry(1, [
  place(10, 'North Sample', [office(101, 7), office(102, 8), office(199, null, { context: true })]),
  place(11, 'South Sample', [office(103, 7)]),
], [office(104, 7)])

beforeEach(() => directorySearch.mockReset())

describe('scopes from the search tree', () => {
  it('a group holds every matched office under it, never a context office', () => {
    const scope = groupScope(tree, 'Sample Specialty', null)
    expect(scope.matched!.map((o) => o.id)).toEqual([101, 102, 103, 104])
    expect(scope.matched![0].town).toBe('North Sample')
    expect(scopeCount(scope)).toBe(4)
    expect(directorySearch).not.toHaveBeenCalled()
  })

  it('one office on its own: the scope is the one office, no read and no choice', () => {
    const row = {
      id: 201, provider_name: 'Lone Clinic 201', specialty: 'Cardiology', subspecialty: '', location: 'Twin Lakes',
      region: '', phone: '', fax: '', website: '', booking_delay: '', new_patients: 'accepted', spanish: '',
      notes: '', is_closed: false,
    }
    const scope = officeScope({ row, node: null, town: 'Twin Lakes' } as never, '', null)!
    expect(scope.level).toBe('office')
    expect(scope.name).toBe('Lone Clinic 201')
    expect(scope.matched!.map((o) => o.id)).toEqual([201])
    expect(scope.total).toBe(1)
    expect(scope.all).toBeNull()
    expect(scope.loadAll).toBeNull()
    expect(scopeCount(scope)).toBe(1)
  })

  it('one office on its own reads a node through the town and the join', () => {
    const facts = new Map([[104, { id: 104, provider_name: 'Office 104', spanish: 'accepted' } as never]])
    const scope = officeScope({ row: null, node: office(104, 7), town: '' } as never, 'Sample Specialty', facts)!
    expect(scope.matched).toHaveLength(1)
    expect(scope.matched![0].town).toBe('Sample Town')
    expect(scope.matched![0].known.spanish).toBe('accepted')
    expect(scope.searched).toBe('Sample Specialty')
  })

  it('one office on its own is null with neither a node nor a row', () => {
    expect(officeScope({ row: null, node: null, town: '' } as never, '', null)).toBeNull()
  })

  it('uses the search join for current values where it has the office', () => {
    const row = { id: 101, provider_name: 'Office 101', spanish: 'accepted', insurance: { 'Sample Plan': 'declined' }, location: 'North Sample' }
    const facts = new Map([[101, row as never]])
    const scope = groupScope(tree, '', facts)
    expect(scope.matched![0].known.spanish).toBe('accepted')
    expect(scope.matched![0].insurance).toEqual({ 'Sample Plan': 'declined' })
    // Not in the join: only what the tree itself carries is known.
    expect(scope.matched![1].known.spanish).toBeUndefined()
    expect(scope.matched![1].known.phone).toBe('262-555-0100')
  })
})

describe('every office under a group or practice: one read', () => {
  it('asks the directory once by name and keeps only the node, by id', async () => {
    directorySearch.mockResolvedValue({
      rows: [tree, entry(2, [place(20, 'Elsewhere', [office(201, 7)])])], total: 2, siteTotal: 5,
    })
    const all = await loadNodeOffices('group', 1, 'Sample Group 1')
    expect(directorySearch).toHaveBeenCalledTimes(1)
    expect(directorySearch).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Sample Group 1', search_field: 'provider_name', include_closed: true,
    }))
    expect(directorySearch.mock.calls[0][0].specialty).toBeUndefined()
    expect(all.map((o) => o.id)).toEqual([101, 102, 103, 104])
  })

  it('a practice keeps its offices from every entry the name found', async () => {
    directorySearch.mockResolvedValue({
      rows: [tree, entry(2, [place(20, 'Elsewhere', [office(201, 7), office(202, 9)])])], total: 2, siteTotal: 6,
    })
    const all = await loadNodeOffices('practice', 7, 'Practice 7')
    expect(all.map((o) => o.id)).toEqual([101, 103, 104, 201])
  })
})

describe('scopes from a record page', () => {
  it('a group record counts its offices only when every place is listed', () => {
    const base = { id: 1, name: 'Sample Group 1', kind: 'independent', website: '', verified_at: null, aliases: [], practices: [], tags: [] }
    const places = [3, 4].map((n, i) => ({ id: i, name: '', kind: 'site', address_line: '', town: 'T', state: '', postal_code: '', office_count: n }))
    expect(groupRecordScope({ ...base, places, places_total: 2 }).total).toBe(7)
    expect(groupRecordScope({ ...base, places, places_total: 9 }).total).toBeNull()
    expect(groupRecordScope({ ...base, places, places_total: 2 }).matched).toBeNull()
  })

  it('a place record already holds every office', () => {
    const scope = placeRecordScope({
      id: 10, name: '', kind: 'building', address_line: '', town: 'North Sample', state: '', postal_code: '',
      website: '', verified_at: null, group: { id: 1, name: 'G' }, tags: [],
      offices: [{ id: 101, name: 'Office 101', practice: null, specialty: '', phone: '', fax: '', website: '', new_patients: '', is_closed: false, verified_at: null, contact_lines: [], people: [], people_count: 0, tags: [] }],
    })
    expect(scope.all!.map((o) => o.id)).toEqual([101])
    expect(scope.loadAll).toBeNull()
  })
})
