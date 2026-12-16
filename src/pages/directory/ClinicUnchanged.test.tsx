import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CompactGroups from '../search/compact/CompactGroups'
import type { SearchLayout } from '../../lib/uiPrefs'
import { clinicEntries } from './clinicFixture'

/**
 * The data shown is pinned by Search.clinicSameData.test.tsx.
 *
 * This pins the TEXT, not a byte-identical HTML snapshot: the text the compact
 * lists print for a clinic with NO groups (23 offices "on their own"), face by face, in both layouts. Text, not markup:
 * the markup is meant to differ; the words and numbers a person reads are
 * what must not drift by accident. The group-less band, the 23 faces and the
 * absence of any group box are asserted beside the text.
 *
 * A people count of 0 shows nothing: no "0 people work here" on a card, an
 * empty People cell in a row.
 */

vi.mock('../../lib/api', () => ({
  api: { listOffices: vi.fn(() => Promise.resolve({ rows: [], total: 0 })) },
  directoryApiLoaders: {
    loadGroup: () => Promise.reject(new Error('not in this test')),
    loadPlace: () => Promise.reject(new Error('not in this test')),
    loadPerson: () => Promise.reject(new Error('not in this test')),
  },
}))

afterEach(cleanup)

function draw(layout: SearchLayout) {
  render(
    <MemoryRouter>
      <CompactGroups entries={clinicEntries()} searched="Cardiology" layout={layout} />
    </MemoryRouter>,
  )
  const band = document.querySelector('.cr-gband')?.textContent
  const faces = [...document.querySelectorAll('[data-tour="office-card"]')].map((el) => el.textContent)
  return { band, faces }
}

describe('D-B: a clinic with no groups, in the compact lists (text pinned, not markup)', () => {
  it('Cards: one "On their own" band, 23 faces, no group box', () => {
    const { band, faces } = draw('cards')
    expect(document.querySelectorAll('[data-group]').length).toBe(0)
    expect(document.querySelectorAll('.cr-ocard').length).toBe(23)
    expect(band).toMatchInlineSnapshot(`"On their own2323 offices, 23 taking new patients"`)
    expect(faces).toMatchInlineSnapshot(`
      [
        "Sample Clinic 1, SampletonCardiologyCardiologySampleton · 1 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-01New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 1",
        "Sample Clinic 2, SampletonCardiologyCardiologySampleton · 2 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-02New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 2",
        "Sample Clinic 3, SampletonCardiologyCardiologySampleton · 3 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-03New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 3",
        "Sample Clinic 4, SampletonCardiologyCardiologySampleton · 4 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-04New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 4",
        "Sample Clinic 5, SampletonCardiologyCardiologySampleton · 5 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-05New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 5",
        "Sample Clinic 6, SampletonCardiologyCardiologySampleton · 6 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-06New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 6",
        "Sample Clinic 7, SampletonCardiologyCardiologySampleton · 7 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-07New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 7",
        "Sample Clinic 8, SampletonCardiologyCardiologySampleton · 8 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-08New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 8",
        "Sample Clinic 9, SampletonCardiologyCardiologySampleton · 9 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-09New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 9",
        "Sample Clinic 10, SampletonCardiologyCardiologySampleton · 10 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-10New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 10",
        "Sample Clinic 11, SampletonCardiologyCardiologySampleton · 11 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-11New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 11",
        "Sample Clinic 12, SampletonCardiologyCardiologySampleton · 12 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-12New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 12",
        "Sample Clinic 13, SampletonCardiologyCardiologySampleton · 13 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-13New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 13",
        "Sample Clinic 14, SampletonCardiologyCardiologySampleton · 14 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-14New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 14",
        "Sample Clinic 15, SampletonCardiologyCardiologySampleton · 15 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-15New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 15",
        "Sample Clinic 16, SampletonCardiologyCardiologySampleton · 16 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-16New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 16",
        "Sample Clinic 17, SampletonCardiologyCardiologySampleton · 17 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-17New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 17",
        "Sample Clinic 18, SampletonCardiologyCardiologySampleton · 18 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-18New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 18",
        "Sample Clinic 19, SampletonCardiologyCardiologySampleton · 19 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-19New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 19",
        "Sample Clinic 20, SampletonCardiologyCardiologySampleton · 20 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-20New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 20",
        "Sample Clinic 21, SampletonCardiologyCardiologySampleton · 21 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-21New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 21",
        "Sample Clinic 22, SampletonCardiologyCardiologySampleton · 22 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-22New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 22",
        "Sample Clinic 23, SampletonCardiologyCardiologySampleton · 23 Sample StreetFaxFaxNot recordedPhoneCallPhone262-555-23New patients: TakingNot yet verifiedLast checked: Not yet verifiedDetailsHide, Sample Clinic 23",
      ]
    `)
  })

  it('List: one "On their own" band, 23 rows, no group box', () => {
    const { band, faces } = draw('list')
    expect(document.querySelectorAll('[data-group]').length).toBe(0)
    expect(document.querySelectorAll('.cr-orow').length).toBe(23)
    expect(band).toMatchInlineSnapshot(`"On their own2323 offices, 23 taking new patients"`)
    expect(faces).toMatchInlineSnapshot(`
      [
        "Not yet verifiedSample Clinic 1, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-01New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 2, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-02New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 3, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-03New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 4, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-04New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 5, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-05New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 6, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-06New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 7, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-07New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 8, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-08New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 9, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-09New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 10, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-10New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 11, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-11New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 12, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-12New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 13, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-13New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 14, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-14New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 15, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-15New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 16, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-16New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 17, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-17New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 18, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-18New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 19, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-19New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 20, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-20New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 21, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-21New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 22, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-22New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
        "Not yet verifiedSample Clinic 23, SampletonCardiologyCardiology, Cardiology,SampletonNo tagsFaxFaxNot recordedPhPhone262-555-23New patients: TakingAges: not recordedNot recordedAges not recordedInsurance: not recordedNot recordedInsurance not recordedSpanish spoken: not recordedNot recordedSpanish spoken not recordedLast checked: Not yet",
      ]
    `)
  })

  // The card is the design standard's index card -- one column: the name, the specialty before the
  // town, the fax, the phone, the facts and the foot -- and no ages badge is clamped
  // (a long one shows its short form whole).
  it('Cards: one column in the standard\'s order, and no ages badge is clamped', () => {
    draw('cards')
    const tops = [...document.querySelectorAll('.cr-ctop')]
    expect(tops).toHaveLength(23)
    for (const top of tops) {
      expect([...top.children].map((c) => c.className.split(' ')[0])).toEqual(['cr-k-name', 'cr-k-spt', 'cr-k-lines', 'cr-k-facts', 'cr-k-foot'])
    }
    for (const chip of document.querySelectorAll('.cr-k-age .cr-age')) {
      expect(chip.querySelector('[aria-hidden="true"]')?.className ?? '').not.toContain('line-clamp')
    }
  })
})
