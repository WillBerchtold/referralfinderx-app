import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import {
  answerWord, columnDef, columnsForUser, columnWidth, officeSpecialty, optionalColumnsFor,
  pickerColumns, tableNeedRem, visibleColumnDefs,
} from './columns'
import { fieldLabel } from './history'
import { FORMAT_LABEL } from './listColumns'
import type { Office, OfficeGroup } from './types'

// The directory's column vocabulary: six defaults with Phone in and Spanish out,
// New before Pedi across the grid, and a phone number that cannot wrap.

afterEach(cleanup)

// The column vocabulary is under test, not the account-preference hook; its
// import chain reaches the sign-in client, which needs no environment here.
vi.mock('./uiPrefs', () => ({ useUiPref: vi.fn() }))

describe('the default columns', () => {
  it('gives an account with no saved picks exactly the sanctioned six, in order', () => {
    expect(columnsForUser(undefined)).toEqual([
      'provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi',
    ])
  })
})

describe('visibleColumnDefs', () => {
  it('prints New before Pedi whatever order they were picked in, and an insurance column last', () => {
    const keys = visibleColumnDefs(
      ['pedi', 'insurance:Ashcombe Health', 'new_patients', 'provider_name'],
      ['Ashcombe Health'],
    ).map((c) => c.key)

    expect(keys).toEqual(['provider_name', 'new_patients', 'pedi', 'insurance:Ashcombe Health'])
  })
})

describe('the opt-in picker', () => {
  it('offers Spanish, and no longer offers Phone -- Phone is a default now', () => {
    const keys = optionalColumnsFor([]).map((c) => c.key)

    expect(keys).toContain('spanish')
    expect(keys).not.toContain('phone')
  })
})

describe('columnWidth', () => {
  it('keeps the same width strings', () => {
    expect(columnWidth('specialty')).toBe('10rem')
    expect(columnWidth('insurance:Ashcombe Health')).toBe('7rem')
  })
})

describe('tableNeedRem', () => {
  it('sums the sanctioned six columns plus the picker cell, the name floor and the panel edges', () => {
    const defs = visibleColumnDefs(columnsForUser(undefined), [])
    // Specialty 10 + Town 8.5 + Phone 8.5 + New 6 + Ages seen 9 = 42
    // (provider_name has no declared width -- it's the floor, not a summed
    // column), plus the 2.5rem picker cell, plus NAME_MIN_REM 10, plus
    // PANEL_EDGE_REM 0.25. Ages seen is 9rem, not the old Pedi pill's 6: its
    // cell is a sentence ("Children under 18"), not a one-word status.
    expect(tableNeedRem(defs)).toBe(54.75)
  })
})

describe('the phone cell', () => {
  it('sets the number in tabular figures and will not let it wrap', () => {
    render(createElement(
      'div',
      null,
      columnDef('phone').render({ phone: '(262) 555-0110' } as Office),
    ))

    const cell = screen.getByText('262-555-0110')
    expect(cell).toHaveClass('num')
    expect(cell).toHaveClass('whitespace-nowrap')
  })
})

// The Ages column replaces Pedi and keeps the column key `pedi`, labeled
// "Ages seen", with no sort key. Saved column picks and the default and print
// orders carry over unchanged: the key stays `pedi` in the defaults and the
// print order, and a saved pick of `pedi` still shows the column.
describe('the Ages column', () => {
  it('keeps the key pedi in the defaults and in the print order', () => {
    expect(columnsForUser(undefined)).toContain('pedi')
    expect(visibleColumnDefs(columnsForUser(undefined), []).map((c) => c.key)).toEqual([
      'provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi',
    ])
  })

  it('is labelled "Ages seen" and has no sort key, grouped or not', () => {
    const def = columnDef('pedi')
    expect(def.label).toBe('Ages seen')
    expect(def.sortKey).toBeUndefined()
    expect(def.groupSortKey).toBeUndefined()
  })

  it('shows for a saved pick of pedi, with nothing stored mapped', () => {
    const saved = columnsForUser({ ui_prefs: { search_columns: ['provider_name', 'pedi', 'spanish'] } })
    expect(saved).toContain('pedi')
    const defs = visibleColumnDefs(saved, [])
    expect(defs.map((c) => c.key)).toEqual(['provider_name', 'pedi', 'spanish'])
    expect(defs[1].label).toBe('Ages seen')
  })

  it("renders the server's cell sentence, not the Pedi mark", () => {
    render(createElement('div', null, columnDef('pedi').render({
      pedi: 'accepted', ages_text: 'Children under 3 · Adults 65 and over',
    } as Office)))
    expect(screen.getByText('Children under 3 · Adults 65 and over')).toBeInTheDocument()
    expect(screen.queryByText('accepted')).toBeNull()
  })

  it('reads "Ages not recorded", muted, when the server sent no sentence', () => {
    render(createElement('div', null, columnDef('pedi').render({ pedi: 'unknown' } as Office)))
    expect(screen.getByText('Ages not recorded')).toHaveClass('text-[var(--muted)]')
  })

  it('adds the search row label under the text while an age is searched', () => {
    render(createElement('div', null, columnDef('pedi').render({
      ages_text: 'Birth through 18', age_match: 'partial', age_match_text: 'Sees part of this age group',
    } as Office)))
    expect(screen.getByText('Birth through 18')).toBeInTheDocument()
    expect(screen.getByText('Sees part of this age group')).toBeInTheDocument()
  })

  it("marks clinicians' ranges with a person glyph whose tooltip names them", () => {
    render(createElement('div', null, columnDef('pedi').render({
      ages_text: 'Clinicians: Ages 16 and up',
      clinician_age_ranges: [{
        provider_id: 9, full_name: 'Dr. Sample Person',
        ranges: [{ min_age_months: 192, under_age_months: null, program: null, origin: '', text: 'Ages 16 and up' }],
      }],
    } as Office)))
    expect(screen.getByText('Clinicians: Ages 16 and up')).toBeInTheDocument()
    expect(screen.getByLabelText("From clinicians' pages: Dr. Sample Person, Ages 16 and up")).toBeInTheDocument()
  })

  it('folds a group to its shared text, or Varies where the sites differ', () => {
    const group = (over: Partial<OfficeGroup>) => ({ varies: [], sites: [], ...over }) as unknown as OfficeGroup
    const { unmount } = render(createElement('div', null, columnDef('pedi').renderGroup(group({ ages_text: 'Adults 18 and over' }))))
    expect(screen.getByText('Adults 18 and over')).toBeInTheDocument()
    unmount()
    render(createElement('div', null, columnDef('pedi').renderGroup(group({
      ages_text: 'Varies by location', varies: ['age_ranges'],
    }))))
    expect(screen.getByText('Varies')).toBeInTheDocument()
  })
})

// Plain answer words beside the status dot, one name
// per thing ("Office", never "Provider name"), and where each column lands on
// an "Every office" card.
describe('the answer words', () => {
  it('says Taking / Not taking / Not sure for new patients', () => {
    expect(answerWord('new_patients', 'accepted')).toBe('Taking')
    expect(answerWord('new_patients', 'declined')).toBe('Not taking')
    expect(answerWord('new_patients', 'unknown')).toBe('Not sure')
  })

  it('says Yes / No / Not sure for Spanish and Accepts / Doesn’t accept / Not sure for a plan', () => {
    expect(['accepted', 'declined', 'unknown'].map((v) => answerWord('spanish', v))).toEqual(['Yes', 'No', 'Not sure'])
    expect(['accepted', 'declined', 'unknown'].map((v) => answerWord('insurance', v)))
      .toEqual(['Accepts', 'Doesn’t accept', 'Not sure'])
  })

  it('reads anything it does not know as Not sure', () => {
    expect(answerWord('new_patients', '')).toBe('Not sure')
    expect(answerWord('spanish', undefined)).toBe('Not sure')
  })

  it('draws the words in the status pills, never the stored code', () => {
    render(createElement('div', null,
      columnDef('new_patients').render({ new_patients: 'declined' } as Office),
      columnDef('spanish').render({ spanish: 'accepted' } as Office),
      columnDef('insurance:Ashcombe Health').render({ insurance: {} } as unknown as Office),
    ))
    expect(screen.getByText('Not taking')).toHaveClass('status', 'no')
    expect(screen.getByText('Yes')).toHaveClass('status', 'ok')
    expect(screen.getByText('Not sure')).toHaveClass('status')
    expect(screen.queryByText('declined')).toBeNull()
    expect(screen.queryByText('accepted')).toBeNull()
  })
})

describe('the column names (one name each)', () => {
  it('calls the name column Office and the answer New patients; a plan column is the plan', () => {
    expect(columnDef('provider_name').label).toBe('Office')
    expect(columnDef('new_patients').label).toBe('New patients')
    expect(columnDef('insurance:Ashcombe Health').label).toBe('Ashcombe Health')
  })

  it('calls the wait "Wait time" in the results, the forms, the history and the spreadsheet load', () => {
    expect(columnDef('booking_delay').label).toBe('Wait time')
    expect(fieldLabel('booking_delay')).toBe('Wait time')
    expect(FORMAT_LABEL.waitTime).toBe('Wait time')
  })

  it('shows the wait for a column choice saved before it had this name: the choice keeps the key', () => {
    const saved = columnsForUser({ ui_prefs: { search_columns: ['provider_name', 'booking_delay'] } })
    const defs = visibleColumnDefs(saved, [])
    expect(defs.map((c) => [c.key, c.label])).toEqual([['provider_name', 'Office'], ['booking_delay', 'Wait time']])
    expect(defs[1].render({ booking_delay: '2 to 3 weeks' } as Office)).toBe('2 to 3 weeks')
  })
})

describe('pickerColumns', () => {
  it('lists every field once, in the card order, and a plan only while the search is filtered to it', () => {
    const none = pickerColumns([])
    expect(none.fields.map((c) => c.key)).toEqual([
      'provider_name', 'specialty', 'subspecialty', 'location', 'phone', 'fax', 'website', 'booking_delay',
      'new_patients', 'pedi', 'spanish', 'verified_at',
    ])
    expect(none.plans).toEqual([])
    expect(pickerColumns(['Ashcombe Health', 'Tarnwell Health']).plans.map((c) => c.key)).toEqual(['insurance:Ashcombe Health', 'insurance:Tarnwell Health'])
  })
})

describe('the office card’s sub line (.o-sub)', () => {
  const o = (over: Record<string, unknown>) => ({ specialty: 'Cardiology', derived: null, ...over }) as unknown as Office

  it('a held office (no list) reads as before: untrimmed, or the derived value for a blank text', () => {
    // Today's shownValue returns the text untrimmed.
    expect(officeSpecialty(o({ specialty: 'Cardiology ' }))).toBe('Cardiology ')
    // An all-spaces text falls back to the derived value.
    expect(officeSpecialty(o({ specialty: '  ', derived: { specialty: 'Cardiology', town: '', region: '' } }))).toBe(
      'Cardiology',
    )
  })
})
