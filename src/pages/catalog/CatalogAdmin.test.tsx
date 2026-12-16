import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// The default tab (Insurance) is the only one that touches the
// network on mount, so this is all `lib/api` needs for most cases below; the
// Specialties and Subspecialties cases add their two lists.
const { listInsurancePlans, listInsurancePlansAll, listSpecialties, listSubspecialties } = vi.hoisted(() => ({
  listInsurancePlans: vi.fn(),
  listInsurancePlansAll: vi.fn(),
  listSpecialties: vi.fn(),
  listSubspecialties: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return {
    // Any other read a tab makes on open waits for ever: these cases read the
    // page's own parts (the link, the tab bar), not the tab's rows.
    api: new Proxy(
      { listInsurancePlans, listInsurancePlansAll, listSpecialties, listSubspecialties } as Record<string, unknown>,
      { get: (t, k: string) => (k in t ? t[k] : vi.fn(() => new Promise(() => {}))) },
    ),
    ApiError: actual.ApiError,
  }
})
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

// The "How do I…?" link is the real one. The manifest is a
// fixture of the Advanced aids this screen names, so the published bundle
// cannot move these tests; `profile` is the signed-in account.
const { MANIFEST, account } = vi.hoisted(() => {
  const aid = (id: string, title: string, minLevel: 'lite' | 'basic' | 'advanced' | 'master' = 'advanced') =>
    ({ id, kind: 'jobaid', title, answers: '', minLevel, updated: false, checked: true, to: `/docs/${id}` })
  return {
    MANIFEST: {
      bundleVersion: 1,
      edition: 'fixture',
      whatsNew: { lines: [], link: null },
      entries: [
        aid('stewardship', 'Looking after the directory'),
        aid('insurance-and-columns', 'Insurance and custom fields'),
        aid('specialty-catalog', 'Specialties and subspecialties'),
        aid('locations-and-quality', 'Towns, counties and data quality'),
        aid('reviewing-closures', 'Reviewing closed offices'),
        aid('history-and-undo', 'Undo history'),
        aid('master-dashboard', 'The Master dashboard', 'master'),
      ],
    },
    account: { current: { id: 'u1', role: 'steward', ui_prefs: {} } as {
      id: string
      role: 'lite' | 'staff' | 'steward' | 'owner'
      ui_prefs: Record<string, unknown> | null
    } },
  }
})
vi.mock('../../lib/docsSource', () => ({ DOCS_MANIFEST: MANIFEST }))
vi.mock('../../auth/AuthProvider', async () => {
  const access = await vi.importActual<typeof import('../../auth/authAccess')>('../../auth/authAccess')
  return { ...access, useAuth: () => ({ profile: account.current, refreshProfile: vi.fn() }) }
})
vi.mock('../../auth/authAccess', async () => {
  const actual = await vi.importActual<typeof import('../../auth/authAccess')>('../../auth/authAccess')
  return { ...actual, useAuth: () => ({ profile: account.current, refreshProfile: vi.fn() }) }
})

beforeEach(() => {
  listInsurancePlans.mockReset()
  listInsurancePlans.mockResolvedValue([])
  listInsurancePlansAll.mockReset()
  listInsurancePlansAll.mockResolvedValue([])
  listSpecialties.mockReset()
  listSpecialties.mockResolvedValue([])
  listSubspecialties.mockReset()
  listSubspecialties.mockResolvedValue([])
  account.current = { id: 'u1', role: 'steward', ui_prefs: {} }
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function renderCatalogAdmin(initialEntry = '/catalog') {
  const { default: CatalogAdmin } = await import('./CatalogAdmin')
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CatalogAdmin />
    </MemoryRouter>,
  )
}

// The chosen tab's content sits in its
// own Panel, the tab's intro line its first line, as Settings does; and a
// network failure never prints the browser's own words.
describe('CatalogAdmin, the tab content surface', () => {
  it('puts the Insurance list in a panel headed with its name, the intro its lead', async () => {
    vi.resetModules()
    const { container } = await renderCatalogAdmin('/catalog?tab=insurance')
    const panel = container.querySelector('[role=tabpanel] > .panel') as HTMLElement
    expect(panel).not.toBeNull()
    expect(panel.querySelector('h2')?.textContent).toBe('Insurance plans')
    expect(panel.textContent).toMatch(/The insurers your offices can accept, with their lines\./)
  })

  it('a failed read on Insurance says so in plain words, not "Failed to fetch"', async () => {
    listInsurancePlansAll.mockRejectedValue(new TypeError('Failed to fetch'))
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=insurance')
    expect(await screen.findByText("Couldn't load the insurers. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('Failed to fetch')).toBeNull()
  })
})

// Under a 21rem bar (360, 390 with 125 % text) the eight tabs wrap as
// content-width pills, as Master settings does, not one full-width pill per
// row filling the whole first screen.
describe('CatalogAdmin tab bar', () => {
  it('wraps as content-width pills on the narrowest bar, never one pill per row', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    const holder = screen.getByRole('tablist').parentElement as HTMLElement
    expect(holder.className).toContain('@max-[21rem]:[&>[role=tablist]]:flex')
    expect(holder.className).not.toContain('grid-cols-1')
  })
})

// At 390 with 125 % text the intro could break as "...from Undo / history.",
// splitting the tab's name. The name is kept whole and the line wraps
// balanced, so no word sits alone at its end.
describe('CatalogAdmin intro', () => {
  it('keeps "Undo history" together and wraps the intro balanced', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    const name = screen.getByText('Undo history', { selector: 'p > span' })
    expect(name).toHaveClass('whitespace-nowrap')
    const intro = name.parentElement as HTMLElement
    // Balanced, not pretty: pretty leaves "field
    // cannot." alone on the second line at 1280.
    expect(intro.className).toContain('[text-wrap:balance]')
    expect(intro.className).not.toContain('[text-wrap:pretty]')
    // One line at 1920: the two sentences
    // need 67em at the 15 size (measured 1005 px), so the cap is 68em, not 44em.
    expect(intro.className.split(' ')).toContain('max-w-[68em]')
    expect(intro.textContent).toBe(
      'Manage the lists everyone picks from. A rename, merge, removal or addition from the standard list can be undone ' +
        'in Undo history for 7 days; adding one entry or removing a custom field cannot.',
    )
    expect(intro.textContent).not.toMatch(/undo any change/i)
  })
})

// One "How do I…?" for the whole
// screen, and it follows the tab. The stewardship aid is on the landing tab
// only. The aids are Advanced: a Basic account sees no link.
describe('CatalogAdmin, Your areas tab (GEOGRAPHY)', () => {
  it('is labelled Your areas, and Towns and counties is gone', async () => {
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=areas')
    expect(screen.getByRole('tab', { name: 'Your areas', selected: true })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Towns and counties' })).not.toBeInTheDocument()
  })

  it('a bookmarked ?tab=locations link lands on Your areas', async () => {
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=locations')
    expect(screen.getByRole('tab', { name: 'Your areas', selected: true })).toBeInTheDocument()
  })
})

describe('CatalogAdmin, "How do I…?"', () => {
  const linkTo = (id: string) =>
    screen.getAllByRole('link', { name: 'How do I…?' }).find((a) => a.getAttribute('href') === `/docs/${id}`)

  it.each([
    ['custom', 'insurance-and-columns'],
    ['areas', 'locations-and-quality'],
    ['locations', 'locations-and-quality'],
    ['quality', 'locations-and-quality'],
    ['closed', 'reviewing-closures'],
    ['history', 'history-and-undo'],
  ])('on the %s tab it opens %s, and only that', async (tab, id) => {
    vi.resetModules()
    await renderCatalogAdmin(`/catalog?tab=${tab}`)
    expect(screen.getAllByRole('link', { name: 'How do I…?' })).toHaveLength(1)
    expect(linkTo(id)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'How do I…?' })).toBeNull()
  })

  it('sits on the intro line\'s first baseline, and pulls its bottom margin in where it drops below the text', async () => {
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=closed')
    const link = screen.getByRole('link', { name: 'How do I…?' })
    const row = link.closest('div.flex') as HTMLElement
    expect(row.className).toContain('items-baseline')
    expect(row.className).not.toContain('items-center')
    expect(link.className).toContain('-mb-2')
    expect(link.className).toContain('max-[30rem]:min-h-[var(--ds-size-touch)]')
  })

  it('the landing tab offers the stewardship aid beside the insurance one, as a short list', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    // Not a link: two aids open a list of their titles.
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /How do I…\?/ }))
    const list = await screen.findByRole('dialog', { name: 'How do I…?' })
    const hrefs = within(list).getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/docs/insurance-and-columns', '/docs/stewardship'])
  })

  it('the stewardship aid is not offered on any other tab', async () => {
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=custom')
    expect(linkTo('stewardship')).toBeUndefined()
  })

  it('follows the tab when the tab changes', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    fireEvent.click(screen.getByRole('tab', { name: 'Closed offices' }))
    await waitFor(() => expect(linkTo('reviewing-closures')).toBeDefined())
    expect(screen.queryByRole('button', { name: /How do I…\?/ })).toBeNull()
  })

  it('shows nothing to a Basic account (every aid here is Advanced) or when the switch is off', async () => {
    account.current = { id: 'u2', role: 'staff', ui_prefs: {} }
    vi.resetModules()
    const basic = await renderCatalogAdmin('/catalog?tab=closed')
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
    basic.unmount()

    account.current = { id: 'u1', role: 'steward', ui_prefs: { show_how_do_i: false } }
    vi.resetModules()
    await renderCatalogAdmin('/catalog?tab=closed')
    expect(screen.queryByRole('link', { name: 'How do I…?' })).toBeNull()
  })
})

// There are no Specialties and Subspecialties tabs. The standard lists are fixed; a name is added by asking, from the
// picker. A bookmark to either tab lands on Insurance.
describe('CatalogAdmin: no specialty or subspecialty tabs', () => {
  it('lists six tabs, none of them Specialties or Subspecialties', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Insurance', 'Custom fields', 'Your areas', 'Data quality', 'Closed offices', 'Undo history',
    ])
    expect(screen.queryByRole('tab', { name: 'Specialties' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Subspecialties' })).toBeNull()
  })

  it.each(['specialties', 'subspecialties'])('a bookmarked ?tab=%s lands on Insurance and reads no specialty list', async (tab) => {
    vi.resetModules()
    listSpecialties.mockClear()
    listSubspecialties.mockClear()
    await renderCatalogAdmin(`/catalog?tab=${tab}`)
    expect(screen.getByRole('tab', { name: 'Insurance', selected: true })).toBeInTheDocument()
    expect(listSpecialties).not.toHaveBeenCalled()
    expect(listSubspecialties).not.toHaveBeenCalled()
  })

  it('the tab bar sets its balanced rows from how many tabs there are, not from a fixed count', async () => {
    vi.resetModules()
    await renderCatalogAdmin()
    const holder = screen.getByRole('tablist').parentElement as HTMLElement
    expect(holder.className).toContain('var(--tabs-cols)')
    const page = screen.getByRole('tablist').closest('.page') as HTMLElement
    expect(page.style.getPropertyValue('--tabs-cols')).toBe(String(Math.ceil(screen.getAllByRole('tab').length / 2)))
  })
})
