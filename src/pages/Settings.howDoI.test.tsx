import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { DocsManifest } from '../lib/docs'
import type { CurrentUser, Role, SavedFilter } from '../lib/types'

/**
 * Settings' one "How do I…?"
 * (settings, my-teams; on Account, security-overview too),
 * and the Saved searches tab's first line (rename or delete here; save a new
 * one with Save this search on Search; no Update on this tab).
 *
 * The manifest is a fixture with every aid checked, so these tests do not
 * move when the bundle's claim-check flags do (an aid such as
 * security-overview may still be being rewritten in the published bundle).
 */

const h = vi.hoisted(() => ({
  shown: true,
  manifest: {
    bundleVersion: 1,
    edition: 'fixture',
    whatsNew: { lines: [], link: null },
    entries: [
      { id: 'settings', kind: 'jobaid', title: 'Settings, appearance and your account', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/settings' },
      { id: 'my-teams', kind: 'jobaid', title: 'Your teams and the level you work at', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/my-teams' },
      { id: 'security-overview', kind: 'jobaid', title: 'Protecting your account and who to ask', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/security-overview' },
      { id: 'saved-filters', kind: 'jobaid', title: 'Saving the searches you repeat', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/saved-filters' },
    ],
  },
  filters: [] as unknown[],
}))

vi.mock('../lib/docsSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/docsSource')>()),
  DOCS_MANIFEST: h.manifest as unknown as DocsManifest,
}))
vi.mock('../lib/uiPrefs', () => ({ useShowHowDoI: () => ({ shown: h.shown, setShown: vi.fn() }) }))
vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      listSavedFilters: vi.fn(() => Promise.resolve(h.filters)),
    },
  }
})
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('./settings/AppearanceTab', () => ({ default: () => <p>Appearance panel</p> }))
vi.mock('./settings/AccountTab', () => ({ default: () => <p>Account panel</p> }))
vi.mock('./settings/NotesTab', () => ({ default: () => <p>Notes panel</p> }))
vi.mock('./settings/MyTeamsTab', () => ({ default: () => <p>My teams panel</p> }))

const base: AuthState = {
  session: {} as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

async function renderAt(url: string, role: Role, { inShell = false }: { inShell?: boolean } = {}) {
  const { default: Settings } = await import('./Settings')
  const profile: CurrentUser = {
    id: 'u-1', username: 'ben', email: null, display_name: 'Ben', role,
    tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
  }
  // `inShell`: the shell's column, as AppShell draws it -- its title row
  // (`.page-head`) first, then the page.
  return render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter initialEntries={[url]}>
        {inShell ? (
          <main>
            <div className="page-head"><h1 className="page-title">Settings</h1></div>
            <Settings />
          </main>
        ) : <Settings />}
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

/** The titles the one link lists, in order. */
function listed(): string[] {
  const links = screen.getAllByText('How do I…?')
  expect(links).toHaveLength(1)
  fireEvent.click(links[0])
  const list = screen.getByRole('dialog', { name: 'How do I…?' })
  return within(list).getAllByRole('link').map((a) => a.textContent ?? '')
}

afterEach(() => {
  cleanup()
  h.shown = true
  h.filters = []
})

describe('Settings: one "How do I…?"', () => {
  it('lists settings and my teams', async () => {
    await renderAt('/settings', 'lite')
    expect(listed()).toEqual(['Settings, appearance and your account', 'Your teams and the level you work at'])
  })

  it('on the Account tab, adds the security overview after settings', async () => {
    await renderAt('/settings?tab=account', 'lite')
    expect(listed()).toEqual([
      'Settings, appearance and your account', 'Protecting your account and who to ask', 'Your teams and the level you work at',
    ])
  })

  it('on Saved searches, lists the saved-filters aid first', async () => {
    await renderAt('/settings?tab=filters', 'lite')
    expect(listed()).toEqual([
      'Saving the searches you repeat', 'Settings, appearance and your account', 'Your teams and the level you work at',
    ])
  })

  it("rides on the shell's title row, never a row of its own between the title and the tabs", async () => {
    const { container } = await renderAt('/settings', 'staff', { inShell: true })
    const head = container.querySelector('.page-head') as HTMLElement
    const link = within(head).getByText('How do I…?').closest('[data-how-do-i]') as HTMLElement
    const aside = link.closest('[data-head-aside]') as HTMLElement
    expect(aside.parentElement).toBe(head)
    // After the title; on a phone on its own line, at the start.
    expect(head.querySelector('h1')!.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aside.className).toContain('max-[47.5rem]:basis-full')
    // Beside the title at a desk, never at
    // the row's end, where a standing notice docks and would push the title
    // down under an empty band; so its list opens from its start.
    expect(aside.className.split(' ')).toContain('me-auto')
    expect(aside.className).not.toMatch(/justify-end|ms-auto|ml-auto/)
    // One link, and nothing left over the tabs in the page itself.
    expect(screen.getAllByText('How do I…?')).toHaveLength(1)
    expect(container.querySelector('.page')!.firstElementChild).toBe(screen.getByRole('tablist').closest('.page > *'))
  })

  it('sits before the tab row, and is gone with its line when the links are off', async () => {
    await renderAt('/settings', 'staff')
    const link = screen.getByText('How do I…?').closest('[data-how-do-i]') as HTMLElement
    const tabs = screen.getByRole('tablist')
    expect(link.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    cleanup()
    h.shown = false
    const again = await renderAt('/settings', 'staff')
    expect(again.queryByText('How do I…?')).toBeNull()
    // Its line is left empty, and an empty line does not draw (`empty:hidden`).
    const line = again.container.querySelector('.page > div:first-child') as HTMLElement
    expect(line).toBeEmptyDOMElement()
    expect(line.className).toContain('empty:hidden')
  })
})

describe('Settings → Saved searches: rename or delete here', () => {
  const saved: SavedFilter = {
    id: 5, name: 'Cardiology in Waukesha', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z',
    filters: { specialty: ['Cardiology'], locations: ['Waukesha'] },
  } as unknown as SavedFilter

  it('says rename or delete here, and save a new one with Save this search on Search', async () => {
    h.filters = [saved]
    await renderAt('/settings?tab=filters', 'lite')
    await screen.findByText('Cardiology in Waukesha')
    const line = screen.getByText(/your saved searches here/)
    expect(line.textContent).toBe('Rename or delete your saved searches here; save a new one with Save this search on Search.')
    expect(line.textContent).not.toMatch(/update/i)
    expect(line.textContent).not.toMatch(/the Saved button/)
    expect(within(line).getByText('Save this search').tagName).toBe('STRONG')
  })

  it('offers Rename and Delete on a row, and no Update (no current search here)', async () => {
    h.filters = [saved]
    await renderAt('/settings?tab=filters', 'lite')
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Cardiology in Waukesha' }))
    expect(screen.getByText('Rename')).toBeInTheDocument()
    expect(screen.getByText('Delete…')).toBeInTheDocument()
    expect(screen.queryByText(/Update to/)).toBeNull()
  })

  it('with nothing saved, points at Save this search', async () => {
    await renderAt('/settings?tab=filters', 'lite')
    expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument()
    const words = screen.getByText(/Set up the filters you reach for most/)
    expect(words.textContent).toBe('Set up the filters you reach for most on Search, then save them with Save this search.')
  })
})
