import { describe, expect, it } from 'vitest'
import { detailLines, eventWords } from './logWords'

describe('detailLines: the daily check', () => {
  it('leaves out the Field line when Where already names the thing', () => {
    const lines = detailLines({ source: 'ticket_messages.body', field: 'body', rules: ['dob'] }, undefined, 'phi.swept')
    expect(lines.map((l) => l.label)).not.toContain('Field')
    expect(lines.find((l) => l.label === 'Where')?.value).toBe('A ticket message')
  })

  it('does the same for a personal note', () => {
    const lines = detailLines({ source: 'personal_notes.text', field: 'text' }, undefined, 'phi.swept')
    expect(lines).toEqual([{ label: 'Where', value: 'A personal note' }])
  })

  it('keeps the Field line when the source is one it cannot name', () => {
    const lines = detailLines({ source: 'mystery_table.col', field: 'col' }, undefined, 'phi.swept')
    expect(lines.map((l) => l.label)).toContain('Field')
  })

  it('keeps the Field line when Where names only the record, not the detail', () => {
    // Table-level words: "A closed office's details" and "An earlier version of an office"
    // say which record, and Field is the one line saying which detail.
    const closure = detailLines({ source: 'office_closures', field: 'reason' }, undefined, 'phi.swept')
    expect(closure).toEqual([
      { label: 'Where', value: 'A closed office’s details' },
      { label: 'Field', value: 'Reason' },
    ])
    const snapshot = detailLines({ source: 'snapshots.data', field: 'data' }, undefined, 'phi.swept')
    expect(snapshot.find((l) => l.label === 'Where')?.value).toBe('An earlier version of an office')
    expect(snapshot.map((l) => l.label)).toContain('Field')
  })

  it('still drops Field when Where is a rule-style key the words name', () => {
    const lines = detailLines({ source: 'ticket_message', field: 'body' }, undefined, 'phi.swept')
    expect(lines).toEqual([{ label: 'Where', value: 'A ticket message' }])
  })

  it('keeps a field line on every other event', () => {
    const lines = detailLines({ source: 'offices.notes', field: 'notes' }, undefined, 'office.updated')
    expect(lines.map((l) => l.label)).toContain('Field')
  })
})

describe('eventWords: a request to add a name', () => {
  it('reads as what the person did', () => {
    expect(eventWords('ticket.sent_to_vendor')).toBe('Asked for a name to be added')
  })
})
