import { describe, expect, it } from 'vitest'
import {
  exportCsvText, nodeExportRow, officeExportRow,
} from './exportRows'
import type { OfficeNode } from '../../lib/directory'
import type { Office } from '../../lib/types'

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
