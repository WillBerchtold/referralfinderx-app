import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { DocsManifest } from '../lib/docs'
import OfficeDetailPanel from './OfficeDetailPanel'
import { AskOrReportContext } from '../lib/tickets'

/**
 * The record's one "How do I…?", the last thing on its actions row, filtered
 * by level; and "Usually referred
 * by a specialist (...)", read quietly under what the office does and as the
 * quiet second line of a Suggest a change specialty option.
 *
 * The manifest is a fixture (every aid checked), so the tests do not move with
 * the bundle's claim-check flags. The router is real: the link is a Link.
 */

const NOTE = 'Usually referred by a specialist (ophthalmology or neurology)'

const h = vi.hoisted(() => ({
  role: 'lite' as 'lite' | 'staff',
  office: {} as Record<string, unknown>,
  specialties: [] as unknown[],
  manifest: {
    bundleVersion: 1,
    edition: 'fixture',
    whatsNew: { lines: [], link: null },
    entries: [
      { id: 'reading-a-record', kind: 'jobaid', title: 'Reading an office record', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/reading-a-record' },
      { id: 'is-this-current', kind: 'jobaid', title: 'Checking whether a record is current', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/is-this-current' },
      { id: 'report-a-problem', kind: 'jobaid', title: 'Reporting a problem with an office', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/report-a-problem' },
      { id: 'proposals', kind: 'jobaid', title: 'How your changes reach the directory', answers: '', minLevel: 'basic', updated: false, checked: true, to: '/docs/proposals' },
      { id: 'marking-verified', kind: 'jobaid', title: 'Marking a record verified', answers: '', minLevel: 'basic', updated: false, checked: true, to: '/docs/marking-verified' },
      { id: 'group-suggest', kind: 'jobaid', title: 'Changing every office in a group', answers: '', minLevel: 'basic', updated: false, checked: true, to: '/docs/group-suggest' },
    ],
  },
}))

const baseOffice = {
  id: 7, provider_name: 'Sample Eye Center', location: 'Twin Lakes', region: 'Kenosha', insurance: {},
  specialty: 'Cardiology', specialties: [{ name: 'Cardiology', main: true }], subspecialty: '',
  phone: '2625550100', fax: '2625550101', website: '', notes: '', is_closed: false, closure: null,
  new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown', booking_delay: '', custom: {},
  verified_at: null, verified_by: null, updated_at: null, created_at: '2026-01-01T00:00:00Z',
}

vi.mock('../lib/docsSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/docsSource')>()),
  DOCS_MANIFEST: h.manifest as unknown as DocsManifest,
}))
vi.mock('../lib/uiPrefs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/uiPrefs')>()),
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
}))
vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(h.office)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve(h.specialties)),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    suggestVocabulary: vi.fn(() => Promise.resolve([])),
    getOfficeDirectory: vi.fn(() => Promise.resolve(null)),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => {
  const RANK = { lite: 0, staff: 1, steward: 2, owner: 3 } as const
  return {
    useAuth: () => ({ profile: { id: 'u-1', role: h.role, acting_role: h.role, display_name: 'Sample Viewer', ui_prefs: {} } }),
    hasRole: (_p: unknown, min: keyof typeof RANK) => RANK[h.role] >= RANK[min],
  }
})

afterEach(() => {
  cleanup()
  h.role = 'lite'
  h.office = baseOffice
  h.specialties = []
})
h.office = baseOffice

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AskOrReportContext.Provider value={{ open: vi.fn() }}>
        <OfficeDetailPanel officeId={7} />
      </AskOrReportContext.Provider>
    </MemoryRouter>,
  )
}

async function recordLinks(): Promise<string[]> {
  const row = await waitFor(() => {
    const r = document.querySelector<HTMLElement>('[data-tour="record-actions"]')
    expect(r).not.toBeNull()
    return r!
  })
  const links = within(row).getAllByText('How do I…?')
  expect(links).toHaveLength(1)
  expect(screen.getAllByText('How do I…?')).toHaveLength(1)
  const link = links[0].closest('[data-how-do-i]') as HTMLElement
  // The last thing on the row.
  expect(row.lastElementChild?.contains(link)).toBe(true)
  fireEvent.click(link)
  return within(screen.getByRole('dialog', { name: 'How do I…?' })).getAllByRole('link').map((a) => a.textContent ?? '')
}

describe('the record: one "How do I…?" on the actions row (place-record)', () => {
  it('lists the Lite aids for Lite, in order', async () => {
    renderPanel()
    expect(await recordLinks()).toEqual([
      'Reading an office record', 'Checking whether a record is current', 'Reporting a problem with an office',
    ])
  })

  it('adds the Basic aids for Basic, in the set order', async () => {
    h.role = 'staff'
    renderPanel()
    expect(await recordLinks()).toEqual([
      'Reading an office record', 'Checking whether a record is current', 'Reporting a problem with an office',
      'How your changes reach the directory', 'Marking a record verified', 'Changing every office in a group',
    ])
  })
})

describe('the record: "Usually referred by a specialist"', () => {
  const marked = { value: 'Neuro-ophthalmology', count: 1, id: 41, specialist_referred: { referred_by: 'ophthalmology or neurology', note: NOTE } }

  it('says the note quietly under what the office does, for a marked specialty', async () => {
    h.office = { ...baseOffice, specialty: 'Neuro-ophthalmology', specialties: [{ name: 'Neuro-ophthalmology', main: true }] }
    h.specialties = [{ value: 'Cardiology', count: 4 }, marked]
    renderPanel()
    const line = await screen.findByText(NOTE)
    expect(line).toHaveAttribute('data-specialist-note')
    expect(line.closest('[data-specialist-notes]')?.className).toContain('text-[var(--ds-color-muted)]')
    expect(line.closest('[data-specialist-notes]')?.className).toContain('text-[length:var(--fs-14)]')
    expect(line.querySelector('svg')).toBeNull()
    // Inside the record's head (above its green rule),
    // directly after the specialty line, not a detached line under it.
    const head = line.closest('[data-record-head]') as HTMLElement
    expect(head).not.toBeNull()
    const meta = head.querySelector('[data-record-meta]')!.closest('p') as HTMLElement
    expect(meta.nextElementSibling).toBe(line.closest('[data-specialist-notes]'))
    expect(document.querySelectorAll('[data-specialist-note]')).toHaveLength(1)
  })

  it('names the specialty when the record reads more than one, and matches a tag too', async () => {
    h.office = { ...baseOffice, specialty: 'Ophthalmology', specialties: [{ name: 'Ophthalmology', main: true }], subspecialty: 'Neuro-ophthalmology' }
    h.specialties = [marked]
    renderPanel()
    expect(await screen.findByText(`Neuro-ophthalmology: ${NOTE}`)).toBeInTheDocument()
  })

  it('gives a marked option its note as the quiet second line in Suggest a change', async () => {
    h.role = 'staff'
    h.specialties = [{ value: 'Cardiology', count: 4 }, marked]
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    const box = await waitFor(() => {
      const el = document.querySelector<HTMLInputElement>('[aria-labelledby="ed-specialty"] input, input[aria-labelledby="ed-specialty"]')
      expect(el).not.toBeNull()
      return el!
    })
    fireEvent.focus(box)
    fireEvent.change(box, { target: { value: 'Neuro' } })
    const hint = await screen.findByText(NOTE, { selector: '.ohint' })
    expect(hint.className).toContain('text-[var(--ds-color-muted)]')
    expect(hint.closest('[role="option"]')?.textContent).toContain('Neuro-ophthalmology')
  })

  it('says nothing for a specialty the API did not mark', async () => {
    h.specialties = [{ value: 'Cardiology', count: 4, specialist_referred: null }]
    renderPanel()
    await screen.findByText('Sample Eye Center')
    await waitFor(() => expect(document.querySelector('[data-tour="record-actions"]')).not.toBeNull())
    expect(document.querySelector('[data-specialist-notes]')).toBeNull()
  })
})
