import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { DocsManifest } from '../lib/docs'
import { resetPrefQueueForTests } from '../lib/uiPrefs'
import { SettingsProvider } from '../lib/SettingsProvider'
import AppearanceTab from '../pages/settings/AppearanceTab'
import HowDoI, { HowDoILinks } from './HowDoI'

/**
 * The "How do I…?" link,
 * its account switch, the level filter and the tour rule.
 *
 * The manifest is a fixture (ids that are not in the published bundle), so the
 * a rewrite of the published manifest cannot move these tests.
 */

const FIXTURE_MANIFEST: DocsManifest = vi.hoisted(() => ({
  bundleVersion: 1,
  edition: 'fixture',
  whatsNew: { lines: [], link: null },
  entries: [
    { id: 'fx-search', kind: 'jobaid', title: 'Fixture: finding an office', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/fx-search' },
    { id: 'fx-columns', kind: 'jobaid', title: 'Fixture: choosing the columns that show beside every office in the results', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/fx-columns' },
    { id: 'fx-verify', kind: 'jobaid', title: 'Fixture: marking a record verified', answers: '', minLevel: 'basic', updated: false, checked: true, to: '/docs/fx-verify' },
    { id: 'fx-review', kind: 'jobaid', title: 'Fixture: reviewing requests', answers: '', minLevel: 'advanced', updated: false, checked: true, to: '/docs/fx-review' },
    { id: 'fx-no-page', kind: 'jobaid', title: 'Fixture: no reader page', answers: '', minLevel: 'lite', updated: false, checked: true },
    // Not yet through the claim check: its body is only the "being rewritten" pointer.
    { id: 'fx-unchecked', kind: 'jobaid', title: 'Fixture: an aid being rewritten', answers: '', minLevel: 'lite', updated: false, to: '/docs/fx-unchecked' },
    { id: 'fx-unchecked-false', kind: 'jobaid', title: 'Fixture: an aid that failed the check', answers: '', minLevel: 'lite', updated: false, checked: false, to: '/docs/fx-unchecked-false' },
    // A chapter, not a job aid: the link opens job aids only.
    { id: 'fx-chapter', kind: 'chapter', title: 'Fixture: a guide chapter', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/fx-chapter' },
  ],
}) satisfies DocsManifest)

vi.mock('../lib/docsSource', () => ({ DOCS_MANIFEST: FIXTURE_MANIFEST }))

const updateMe = vi.fn()
vi.mock('../lib/api', () => ({
  api: {
    updateMe: (...a: unknown[]) => updateMe(...a),
  },
}))

interface FakeProfile {
  id: string
  org?: { code: string }
  role: 'lite' | 'staff' | 'steward' | 'owner'
  acting_role?: 'lite' | 'staff' | 'steward' | 'owner'
  ui_prefs: Record<string, unknown> | null
}
let profile: FakeProfile = { id: 'u1', role: 'lite', ui_prefs: {} }
const refreshProfile = vi.fn()
vi.mock('../auth/AuthProvider', async () => {
  const access = await vi.importActual<typeof import('../auth/authAccess')>('../auth/authAccess')
  return { ...access, useAuth: () => ({ profile, refreshProfile }) }
})
vi.mock('../auth/authAccess', async () => {
  const actual = await vi.importActual<typeof import('../auth/authAccess')>('../auth/authAccess')
  return { ...actual, useAuth: () => ({ profile, refreshProfile }) }
})

const toast = vi.fn()
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  resetPrefQueueForTests()
  profile = { id: 'u1', role: 'lite', ui_prefs: {} }
  delete document.documentElement.dataset.touring
})

function renderLink(ids: string[], at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <HowDoI ids={ids} />
    </MemoryRouter>,
  )
}

describe('HowDoI: on, off, and back on', () => {
  it('is on for an account that never chose (no show_how_do_i key)', () => {
    renderLink(['fx-search'])
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()
  })

  it('renders nothing when the account turned it off', () => {
    profile = { id: 'u1', role: 'lite', ui_prefs: { show_how_do_i: false } }
    const { container } = renderLink(['fx-search', 'fx-columns'])
    expect(container).toBeEmptyDOMElement()
  })

  it('renders when the key is explicitly true', () => {
    profile = { id: 'u1', role: 'lite', ui_prefs: { show_how_do_i: true } }
    renderLink(['fx-search'])
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()
  })

  it('the Appearance switch writes show_how_do_i through PATCH /me; the link hides at once and comes back when ticked again', async () => {
    let resolveSave: (v: unknown) => void = () => {}
    updateMe.mockImplementation(() => new Promise((r) => { resolveSave = r }))
    profile = { id: 'u1', role: 'lite', ui_prefs: { search_layout: 'list' } }
    const page = () => (
      <SettingsProvider>
        <MemoryRouter>
          <HowDoI ids={['fx-search']} />
          <AppearanceTab />
        </MemoryRouter>
      </SettingsProvider>
    )
    const { rerender } = render(page())
    const box = screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' })
    expect(box).toBeChecked()
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()

    // Off: one PATCH /me carrying this key and nothing else (the API merges
    // ui_prefs key by key, so the account's other values are never resent),
    // and the link on the same screen goes before the save returns.
    fireEvent.click(box)
    expect(updateMe).toHaveBeenCalledTimes(1)
    const sent = updateMe.mock.calls[0][0] as { ui_prefs: Record<string, unknown> }
    expect(Object.keys(sent)).toEqual(['ui_prefs'])
    expect(sent.ui_prefs).toEqual({ show_how_do_i: false })
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    expect(box).not.toBeChecked()

    // The save lands and the profile refresh carries the saved value.
    await act(async () => { resolveSave({}) })
    expect(refreshProfile).toHaveBeenCalled()
    profile = { ...profile, ui_prefs: { ...profile.ui_prefs, ...sent.ui_prefs } }
    rerender(page())
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' })).not.toBeChecked()

    // Back on.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' }))
    expect(updateMe).toHaveBeenCalledTimes(2)
    expect((updateMe.mock.calls[1][0] as { ui_prefs: Record<string, unknown> }).ui_prefs).toEqual({
      show_how_do_i: true,
    })
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()
  })

  it('a failed save puts the switch and the link back, and says so', async () => {
    updateMe.mockRejectedValueOnce(new Error('boom'))
    const page = () => (
      <SettingsProvider>
        <MemoryRouter>
          <HowDoI ids={['fx-search']} />
          <AppearanceTab />
        </MemoryRouter>
      </SettingsProvider>
    )
    const { rerender } = render(page())
    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' }))
    })
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'negative', title: 'Could not save your “How do I…?” choice' }))
    // The refresh after the failure re-reads the unchanged account.
    profile = { ...profile, ui_prefs: { ...(profile.ui_prefs ?? {}) } }
    rerender(page())
    expect(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' })).toBeChecked()
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()
  })
})

describe('HowDoI: one aid, several aids', () => {
  it('one readable id is a link straight to /docs/<id>, with the exact words', () => {
    renderLink(['fx-search'])
    const link = screen.getByRole('link', { name: 'How do I…?' })
    expect(link).toHaveAttribute('href', '/docs/fx-search')
    expect(link).toHaveTextContent(/^How do I…\?$/)
    expect(link.textContent).not.toContain('...')
    expect(link).toHaveAttribute('title', 'Fixture: finding an office')
  })

  it('several ids are a button opening a list of their titles, each a link', () => {
    renderLink(['fx-search', 'fx-columns'])
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    const button = screen.getByRole('button', { name: 'How do I…?' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('dialog', { name: 'How do I…?' })
    const links = within(list).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      'Fixture: finding an office',
      'Fixture: choosing the columns that show beside every office in the results',
    ])
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/docs/fx-search', '/docs/fx-columns'])
  })

  it('keyboard: opens on Enter/Space (a real button), arrows move, Esc closes and returns focus', () => {
    renderLink(['fx-search', 'fx-columns'])
    const button = screen.getByRole('button', { name: 'How do I…?' })
    expect(button.tagName).toBe('BUTTON')
    button.focus()
    // A native button turns Enter and Space into a click; jsdom does not
    // synthesize that, so the click stands in for both keys.
    fireEvent.click(button)
    const links = within(screen.getByRole('dialog', { name: 'How do I…?' })).getAllByRole('link')
    expect(document.activeElement).toBe(links[0])
    fireEvent.keyDown(links[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(links[1])
    fireEvent.keyDown(links[1], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(links[0])
    fireEvent.keyDown(links[0], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(links[1])
    fireEvent.keyDown(links[1], { key: 'Home' })
    expect(document.activeElement).toBe(links[0])
    fireEvent.keyDown(links[0], { key: 'End' })
    expect(document.activeElement).toBe(links[1])
    fireEvent.keyDown(links[1], { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'How do I…?' })).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('closes on a click outside, and when one of its links is followed', () => {
    renderLink(['fx-search', 'fx-columns'])
    const button = screen.getByRole('button', { name: 'How do I…?' })
    fireEvent.click(button)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog', { name: 'How do I…?' })).toBeNull()
    fireEvent.click(button)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'How do I…?' })).getAllByRole('link')[1])
    expect(screen.queryByRole('dialog', { name: 'How do I…?' })).toBeNull()
  })

  /*
   * The flip is measured on the open list (jsdom lays nothing out, so the
   * list's height and the link's place are given): a list that wraps taller
   * than a row-per-aid guess, and the phone tab bar, both count.
   */
  function openAt(button: HTMLElement, top: number, listHeight: number) {
    const rect = { top, bottom: top + 24, left: 20, right: 120, width: 100, height: 24, x: 20, y: top, toJSON: () => ({}) }
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(rect as DOMRect)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(listHeight)
    fireEvent.click(button)
    return screen.getByRole('dialog', { name: 'How do I…?' })
  }

  it('opens upwards when the open list does not fit below and there is more room above; the chevron follows', () => {
    renderLink(['fx-search', 'fx-columns'])
    const button = screen.getByRole('button', { name: 'How do I…?' })
    const chevron = () => button.querySelectorAll('svg')[1]?.outerHTML ?? ''
    const closedChevron = chevron()

    // Low on the screen: up, and the chevron turns to point at the list.
    expect(openAt(button, window.innerHeight - 30, 180).className).toContain('bottom-full')
    expect(chevron()).not.toBe(closedChevron)
    fireEvent.click(button)
    expect(chevron()).toBe(closedChevron)

    // High on the screen: down, chevron down.
    expect(openAt(button, 40, 180).className).not.toContain('bottom-full')
    expect(chevron()).toBe(closedChevron)
    fireEvent.click(button)
  })

  it('counts the list as drawn: 200 px of room below and a 250 px list (wrapped titles) opens upwards', () => {
    renderLink(['fx-search', 'fx-columns'])
    const button = screen.getByRole('button', { name: 'How do I…?' })
    // Bottom of the link 200 px above the foot. A row-per-aid guess (two aids,
    // 120 px) would open down and run off the screen.
    expect(openAt(button, window.innerHeight - 224, 250).className).toContain('bottom-full')
    fireEvent.click(button)
    // The same place with a short list: down.
    expect(openAt(button, window.innerHeight - 224, 150).className).not.toContain('bottom-full')
  })

  it('stops at the phone tab bar, not at the foot of the screen', () => {
    const bar = document.createElement('nav')
    bar.className = 'tabbar'
    document.body.appendChild(bar)
    try {
      renderLink(['fx-search', 'fx-columns'])
      const button = screen.getByRole('button', { name: 'How do I…?' })
      // 120 px to the foot of the screen, a 100 px list: it would fit below
      // with no bar ...
      expect(openAt(button, window.innerHeight - 144, 100).className).not.toContain('bottom-full')
      fireEvent.click(button)
      // ... but the 64 px bar leaves 56 px, so it opens upwards.
      const barTop = window.innerHeight - 64
      vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ top: barTop, bottom: window.innerHeight, left: 0, right: 390, width: 390, height: 64, x: 0, y: barTop, toJSON: () => ({}) } as DOMRect)
      expect(openAt(button, window.innerHeight - 144, 100).className).toContain('bottom-full')
    } finally {
      bar.remove()
    }
  })

  it('an unknown id, or an entry with no reader page, is left out (never a dead link)', () => {
    renderLink(['fx-missing', 'fx-no-page', 'fx-search'])
    expect(screen.getByRole('link', { name: 'How do I…?' })).toHaveAttribute('href', '/docs/fx-search')
    cleanup()
    const { container } = renderLink(['fx-missing', 'fx-no-page'])
    expect(container).toBeEmptyDOMElement()
  })

  it('opens checked job aids only: an aid not through the claim check, or a chapter, is left out', () => {
    renderLink(['fx-unchecked', 'fx-chapter', 'fx-search', 'fx-unchecked-false'])
    expect(screen.getByRole('link', { name: 'How do I…?' })).toHaveAttribute('href', '/docs/fx-search')
    expect(document.body.textContent).not.toContain('being rewritten')
    expect(document.body.innerHTML).not.toContain('fx-chapter')
    cleanup()
    const { container } = renderLink(['fx-unchecked', 'fx-chapter', 'fx-unchecked-false'])
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the screen\'s order and lists an id given twice once', () => {
    renderLink(['fx-columns', 'fx-search', 'fx-columns'])
    fireEvent.click(screen.getByRole('button', { name: 'How do I…?' }))
    const hrefs = within(screen.getByRole('dialog', { name: 'How do I…?' })).getAllByRole('link').map((l) => l.getAttribute('href'))
    expect(hrefs).toEqual(['/docs/fx-columns', '/docs/fx-search'])
  })
})

describe('HowDoI: the viewer level', () => {
  it('Lite never sees a Basic title: the list drops it, and one Lite aid left is a plain link', () => {
    renderLink(['fx-search', 'fx-verify'])
    expect(screen.queryByRole('button', { name: 'How do I…?' })).toBeNull()
    const link = screen.getByRole('link', { name: 'How do I…?' })
    expect(link).toHaveAttribute('href', '/docs/fx-search')
    expect(document.body.textContent).not.toContain('marking a record verified')
    expect(document.body.innerHTML).not.toContain('fx-verify')
  })

  it('renders nothing when every aid is above the viewer', () => {
    const { container } = renderLink(['fx-verify', 'fx-review'])
    expect(container).toBeEmptyDOMElement()
  })

  it('Basic sees the Basic aid and not the Advanced one', () => {
    profile = { id: 'u2', role: 'staff', ui_prefs: {} }
    renderLink(['fx-search', 'fx-verify', 'fx-review'])
    fireEvent.click(screen.getByRole('button', { name: 'How do I…?' }))
    const titles = within(screen.getByRole('dialog', { name: 'How do I…?' })).getAllByRole('link').map((l) => l.textContent)
    expect(titles).toEqual(['Fixture: finding an office', 'Fixture: marking a record verified'])
  })

  it('follows the acting role: an Advanced account its team caps at Lite reads Lite', () => {
    profile = { id: 'u3', role: 'steward', acting_role: 'lite', ui_prefs: {} }
    const { container } = renderLink(['fx-verify', 'fx-review'])
    expect(container).toBeEmptyDOMElement()
  })
})

describe('HowDoI: the tour', () => {
  it('renders nothing while a tour step is on screen, and comes back when the tour ends', async () => {
    document.documentElement.dataset.touring = ''
    renderLink(['fx-search'])
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    await act(async () => {
      delete document.documentElement.dataset.touring
    })
    expect(screen.getByRole('link', { name: 'How do I…?' })).toBeInTheDocument()
    await act(async () => {
      document.documentElement.dataset.touring = ''
    })
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
  })
})

describe('HowDoILinks (the gallery form)', () => {
  it('draws nothing for no aids', () => {
    const { container } = render(<MemoryRouter><HowDoILinks aids={[]} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('HowDoI: placement', () => {
  const one = [{ id: 'fx-search', title: 'Fixture: finding an office', to: '/docs/fx-search' }]

  it('is a 24 target at a desk and the 44 touch target on a phone, wherever it is placed', () => {
    render(<MemoryRouter><HowDoILinks aids={one} /></MemoryRouter>)
    const link = screen.getByRole('link', { name: /How do I…\?/ })
    expect(link.className).toContain('min-h-6')
    expect(link.className).toContain('max-[47.5rem]:min-h-[var(--ds-size-touch)]')
  })

  it('the row look is a menu row: the row classes, the muted 17 icon column, ink words', () => {
    render(<MemoryRouter><HowDoILinks aids={one} look="row" /></MemoryRouter>)
    const link = screen.getByRole('link', { name: /How do I…\?/ })
    expect(link).toHaveClass('opt', 'opt-hover')
    expect(link.className).not.toContain('text-[var(--accent)]')
    expect(link.firstElementChild?.className).toContain('text-[var(--ds-color-muted)]')
    expect(link.lastElementChild?.textContent).toBe('How do I…?')
    expect(link).toHaveAttribute('href', '/docs/fx-search')
  })

  it('a screen link tells the shell it is drawn, and lets go when it goes; a chrome link never does', async () => {
    const { HowDoIScreenContext } = await import('./howDoIScreen')
    const release = vi.fn()
    const claim = vi.fn(() => release)
    const view = (chrome: boolean, ids = ['fx-search']) => (
      <MemoryRouter>
        <HowDoIScreenContext.Provider value={claim}><HowDoI ids={ids} chrome={chrome} /></HowDoIScreenContext.Provider>
      </MemoryRouter>
    )
    const { rerender, unmount } = render(view(false))
    expect(claim).toHaveBeenCalledTimes(1)
    rerender(view(false, ['no-such-aid']))
    expect(release).toHaveBeenCalledTimes(1)
    unmount()
    claim.mockClear()
    render(view(true))
    expect(screen.getByText('How do I…?')).toBeInTheDocument()
    expect(claim).not.toHaveBeenCalled()
  })
})
