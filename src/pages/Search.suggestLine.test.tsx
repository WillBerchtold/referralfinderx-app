import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import AppShell from '../components/AppShell'
import { SettingsProvider } from '../lib/SettingsProvider'
import type { CurrentUser, Office, OfficeFilters } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import Search from './Search'

/**
 * The fax header line while Suggest a change is open from the Search drawer: the real shell, the real Search page and
 * the real office panel, so the line is said and handed back as it is in the app. Every name and number is invented.
 */

const office = (id: number): Office => ({
  id, provider_name: `Sample Clinic ${id}`, specialty: 'Cardiology', subspecialty: '', location: 'Twin Lakes', region: 'Kenosha',
  phone: '2625550100', fax: `262555010${id}`, new_patients: 'accepted', pedi: 'unknown', spanish: 'unknown', booking_delay: '',
  notes: '', website: '', is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
}) as unknown as Office

const { api } = vi.hoisted(() => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 2 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [], legacy: {} })),
    listOffices: vi.fn(),
    directorySearch: vi.fn(() => Promise.resolve({ rows: [], total: 0, siteTotal: 0 })),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    directoryFilterCounts: vi.fn(() => Promise.resolve(null)),
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    getNotes: vi.fn(() => Promise.resolve([])),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
}))
vi.mock('../lib/api', () => ({
  api,
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
  ApiError: class ApiError extends Error {},
  MFA_REQUIRED_EVENT: 'rfx:mfa-required',
}))

const profile = {
  id: 'suggest-line-test', username: 'lena', email: null, display_name: 'Lena Sample', role: 'staff',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z', disabled_at: null, ui_prefs: { search_group_by: 'none' }, created_at: '2025-06-01T09:00:00Z',
} as unknown as CurrentUser

const authState: AuthState = {
  session: {} as Session, profile, loading: false, unprovisioned: false, passwordRecovery: false, clearPasswordRecovery: () => {},
  setupLinkError: null, aal: { current: 'aal2', next: 'aal2' }, refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

/** A way off the page that the form does not close first, as the browser's Back is. */
function Leave() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate('/elsewhere')}>leave</button>
}

function openAt(path: string) {
  return render(
    <SettingsProvider>
      <ToastProvider>
        <AuthContext.Provider value={authState}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={<><Leave /><AppShell /></>}>
                <Route path="/" element={<Search />} />
                <Route path="*" element={<p>A page that says nothing</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </SettingsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  // A computer's width: every min-width the app asks for is met, no max-width is.
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width'), media: query, onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  api.listOffices.mockImplementation(() => Promise.resolve({ rows: [office(1), office(2)], total: 2 }))
  api.getOffice.mockImplementation((id: number) => Promise.resolve(office(id)))
})
afterEach(() => cleanup())

/** The header line as it reads: "Cardiology, taking new patients or not recorded · 2 offices". */
const line = () => ['.busyw', '.fw', '.fc']
  .map((part) => document.querySelector(`header .faxline ${part}`)?.textContent)
  .filter(Boolean).join(' · ')
const lineReads = (words: string) => waitFor(() => expect(line()).toBe(words))
/** The office's record is on the page, whole: its own fax number tells it from the record before it. */
const drawn = (id: number) => waitFor(() => (
  expect(document.querySelector('[data-callout="record-body"][data-drawn]')).toHaveTextContent(`262-555-010${id}`)
))

async function suggestOn(id: number) {
  fireEvent.click((await screen.findAllByText(`Sample Clinic ${id}`))[0])
  await drawn(id)
  fireEvent.click(screen.getByRole('button', { name: 'Suggest a change' }))
  await screen.findByRole('button', { name: 'Cancel' })
}

describe('the header line while Suggest a change is open from the Search drawer', () => {
  it('names the office and counts the changes, gives the search back on Cancel, and names the next office', async () => {
    openAt('/?specialty=Cardiology')
    await lineReads('Cardiology, taking new patients or not recorded · 2 offices')
    await suggestOn(1)
    await lineReads('Suggest a change: Sample Clinic 1, Twin Lakes · 0 changes')
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '262-555-0111' } })
    await lineReads('Suggest a change: Sample Clinic 1, Twin Lakes · 1 change')
    fireEvent.change(screen.getByLabelText('Fax'), { target: { value: '262-555-0112' } })
    await lineReads('Suggest a change: Sample Clinic 1, Twin Lakes · 2 changes')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await lineReads('Cardiology, taking new patients or not recorded · 2 offices')
    await suggestOn(2)
    await lineReads('Suggest a change: Sample Clinic 2, Twin Lakes · 0 changes')
  })

  it('keeps the office when a search answers under the form, and shows that answer on Cancel', async () => {
    openAt('/?specialty=Cardiology')
    await lineReads('Cardiology, taking new patients or not recorded · 2 offices')
    fireEvent.click((await screen.findAllByText('Sample Clinic 1'))[0])
    await drawn(1)
    let answer = (_page: { rows: Office[]; total: number }) => {}
    api.listOffices.mockImplementation((f: OfficeFilters) => (
      f.name_exact ? Promise.resolve({ rows: [], total: 0 }) : new Promise((resolve) => { answer = resolve })
    ))
    fireEvent.click(screen.getByRole('button', { name: /^Spanish/ }))
    await lineReads('Searching… · Cardiology, taking new patients or not recorded, Spanish spoken')
    await suggestOn(1)
    await lineReads('Suggest a change: Sample Clinic 1, Twin Lakes · 0 changes')
    await act(async () => { answer({ rows: [office(1)], total: 1 }) })
    // The answer is on the page, under the form.
    await waitFor(() => expect(screen.queryAllByText('Sample Clinic 2')).toHaveLength(0))
    expect(line()).toBe('Suggest a change: Sample Clinic 1, Twin Lakes · 0 changes')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await lineReads('Cardiology, taking new patients or not recorded, Spanish spoken · 1 office')
  })

  it('leaves nothing of the search or the form on the next page', async () => {
    openAt('/?specialty=Cardiology')
    await lineReads('Cardiology, taking new patients or not recorded · 2 offices')
    await suggestOn(1)
    await lineReads('Suggest a change: Sample Clinic 1, Twin Lakes · 0 changes')
    fireEvent.click(screen.getByRole('button', { name: 'leave' }))
    await screen.findByText('A page that says nothing')
    await lineReads('')
  })
})
