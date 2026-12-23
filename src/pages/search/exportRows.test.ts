import { describe, expect, it } from 'vitest'
import {
  exportCsvText, listExportRows, nodeExportRow, officeExportRow, treeExportRows,
} from './exportRows'
import type { DirectoryEntry, OfficeNode } from '../../lib/directory'
import type { Office } from '../../lib/types'
import { plainAnswer } from '../../lib/plainAnswers'

const office = (over: Partial<Office> = {}): Office => ({
  id: 11,
  provider_name: 'Hollowmere Cancer Center',
  specialty: 'Hematology',
  subspecialty: '',
  location: 'Waukesha',
  region: '',
  phone: '262-555-0140',
  fax: '',
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: false,
  closure: null,
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00',
  ...over,
})

const two = [
  { name: 'Hematology', main: true },
  { name: 'Oncology', main: false },
]

const node = (over: Partial<OfficeNode> = {}): OfficeNode => ({
  id: 11,
  name: 'Hollowmere Cancer Center',
  practice: null,
  specialty: 'Hematology',
  phone: '',
  fax: '',
  website: '',
  new_patients: 'accepted',
  is_closed: false,
  verified_at: null,
  match: null,
  context: false,
  location: 'Waukesha',
  address_line: '',
  own_address: false,
  people: [],
  people_count: 0,
  ...over,
})

describe('exportRows specialties', () => {
  it('an office filed under two specialties exports "Hematology; Oncology"', () => {
    expect(officeExportRow(office({ specialties: two }), '').specialty).toBe('Hematology; Oncology')
  })

  it('an office with only its specialty text exports that text, as today', () => {
    expect(officeExportRow(office(), '').specialty).toBe('Hematology')
  })

  it('a seeded office with no text of its own exports the derived specialty', () => {
    const seeded = office({ specialty: '', derived: { specialty: 'Oncology', town: 'Waukesha', region: '' } })
    expect(officeExportRow(seeded, '').specialty).toBe('Oncology')
    expect(officeExportRow(seeded, '').location).toBe('Waukesha')
  })

  it('a directory node filed under two specialties exports "Hematology; Oncology"', () => {
    expect(nodeExportRow(node({ specialties: two }), '').specialty).toBe('Hematology; Oncology')
    expect(nodeExportRow(node(), '').specialty).toBe('Hematology')
  })

  it('a held office keeps today\u2019s bytes: an untrimmed text, the derived value for a whitespace-only one', () => {
    expect(officeExportRow(office({ specialty: 'Cardiology ' }), '').specialty).toBe('Cardiology ')
    const blank = office({ specialty: '  ', derived: { specialty: 'Cardiology', town: 'Waukesha', region: '' } })
    expect(officeExportRow(blank, '').specialty).toBe('Cardiology')
  })

  it('a held node keeps today\u2019s expression verbatim, even whitespace-only', () => {
    expect(nodeExportRow(node({ specialty: '  ' }), '').specialty).toBe('  ')
  })

  it('the header is unchanged', () => {
    const csv = exportCsvText([officeExportRow(office({ specialties: two }), '')])
    const [header, line] = csv.split('\n')
    expect(header).toBe(
      'Office Name,Specialty,Subspecialty,Location,Region,Phone,New Patients,Ages seen,Spanish,Why listed',
    )
    expect(line).toContain('"Hematology; Oncology"')
  })
})

describe('new patients', () => {
  it('says the word the list says, in every view', () => {
    const word = (over: Partial<Office>) => officeExportRow(office(over), '').newPatients
    expect(word({ new_patients: 'accepted' })).toBe('Taking')
    expect(word({ new_patients: 'declined' })).toBe('Not taking')
    expect(word({ new_patients: 'unknown' })).toBe('Not sure')
    expect(word({ new_patients: 'accepted', is_closed: true })).toBe('Closed')
    expect(nodeExportRow(node({ new_patients: 'declined' }), '').newPatients).toBe('Not taking')
    expect(nodeExportRow(node({ new_patients: '' }), '').newPatients).toBe('Not sure')
  })

  it('is read back as the same answer when the file is loaded as a list', () => {
    const answers = ['accepted', 'declined', 'unknown'].map((a) => plainAnswer(officeExportRow(office({ new_patients: a as Office['new_patients'] }), '').newPatients, 'new_patients'))
    expect(answers).toEqual(['Y', 'N', 'U'])
  })
})

describe('a search by plan', () => {
  const plans = { names: ['Medicare', '=Plan, "Plus"'], fromList: new Set(['Medicare']) }
  const held = office({ insurance: { Medicare: 'accepted', '=Plan, "Plus"': 'unknown' } })
  const cells = (text: string) => text.split('\n').map((line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]))

  it('gives each picked plan a column with the row’s own words, its name kept as text', () => {
    const [header, one, none] = cells(exportCsvText(listExportRows([held, office()], [], '', plans), plans.names))
    expect(header.slice(6, 10)).toEqual(['New Patients', 'Medicare', '\'=Plan, ""Plus""', 'Ages seen'])
    expect(one.slice(7, 9)).toEqual(['Accepts', 'Not sure'])
    expect(none).toHaveLength(header.length)
    expect(none[7]).toBe('Not yet checked')
  })

  it('adds no column when no plan is picked', () => {
    expect(exportCsvText(listExportRows([held], [], '')).split('\n')[0])
      .toBe('Office Name,Specialty,Subspecialty,Location,Region,Phone,New Patients,Ages seen,Spanish,Why listed')
  })

  it('reads By group’s answers beside its list, and says so where there is none', () => {
    const entry = { kind: 'group', practice_matches: [], group: null, places: [], offices: [node(), node({ id: 12 }), node({ id: 13, context: true })] } as unknown as DirectoryEntry
    const rows = treeExportRows([entry], '', plans, new Map([[11, held]]))
    expect(rows.map((r) => r.plans)).toEqual([['Accepts', 'Not sure'], ['Not recorded', 'Not recorded'], []])
  })
})
