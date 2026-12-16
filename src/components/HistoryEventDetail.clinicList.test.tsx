import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HistoryEventDetail from './HistoryEventDetail'
import type { HistoryChange, HistoryEvent } from '../lib/types'

// The history detail of an office added from the clinic's own
// list reads its children and Spanish marks in the office card's plain words, never the stored codes ("Pediatric
// unknown", "Spanish spoken accepted"). Every name here is fictional.

afterEach(cleanup)

const change = (field: string, after: string, current: string | null = null): HistoryChange =>
  ({ field, kind: 'field', after, current, still_applies: current === null ? null : current === after })

const listRow = (changes: HistoryChange[], type = 'clinic_list'): HistoryEvent => ({
  id: 'list-1', change_type: type as HistoryEvent['change_type'], outcome: 'applied',
  submitted_at: '2026-10-18T12:00:00Z', decided_at: '2026-10-18T12:00:00Z', submitted_by: '', decided_by: null,
  summary: 'Added from your list',
  offices: [{ id: 7, provider_name: 'Quiet Cove Pediatrics', location: 'Twin Lakes' }], office_count: 1,
  changes, sites: [], closure: null, rejection_reason: '',
})

const rows = () => [...document.querySelectorAll('li')].map((li) => {
  const [label, value] = li.querySelectorAll(':scope > span')
  return [label?.textContent, value?.textContent]
})

describe('a list-added office\'s history detail', () => {
  it('children and Spanish read Yes or Not recorded, under plain names', () => {
    render(<MemoryRouter><HistoryEventDetail event={listRow([
      change('provider_name', 'Quiet Cove Pediatrics'), change('pedi', 'accepted'), change('spanish', 'unknown'),
    ])} /></MemoryRouter>)
    expect(rows()).toEqual([
      ['Office name', 'Quiet Cove Pediatrics'], ['Sees children', 'Yes'], ['Spanish spoken', 'Not recorded'],
    ])
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/Pediatric(?!s)|unknown|accepted|declined/)
  })

  it('the other way round, and a "No"', () => {
    render(<MemoryRouter><HistoryEventDetail event={listRow([
      change('pedi', 'unknown'), change('spanish', 'accepted'), change('new_patients', 'declined'),
    ])} /></MemoryRouter>)
    expect(rows()).toEqual([['Sees children', 'Not recorded'], ['Spanish spoken', 'Yes'], ['New patients', 'No']])
  })

  it('what the field says now is in the same words', () => {
    render(<MemoryRouter><HistoryEventDetail event={listRow([change('spanish', 'unknown', 'accepted')])} /></MemoryRouter>)
    expect(document.body.textContent).toContain('now Yes')
    expect(document.body.textContent).not.toMatch(/unknown|accepted/)
  })

  it('another change type reads as before', () => {
    render(<MemoryRouter><HistoryEventDetail event={listRow([change('spanish', 'Yes')], 'update')} /></MemoryRouter>)
    expect(rows()).toEqual([['Spanish spoken', 'Yes']])
  })
})
