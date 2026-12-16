import { describe, expect, it, vi } from 'vitest'

/* Guides is in the side menu under Help
   and settings, and so in Go to a page (which lists NAV) -- for every level,
   and never in a phone-bar slot (the account menu carries it on a phone). */
describe('NAV, Guides (open-guides)', () => {
  it('is in the side menu, first under Help and settings, for every level', async () => {
    vi.resetModules()
    const { NAV, DOCS_ROUTE, GUIDES_LABEL } = await import('./navEntries')
    const guides = NAV.find((e) => e.to === DOCS_ROUTE)
    expect(guides).toMatchObject({ to: '/docs', label: 'Guides', group: 'help' })
    expect(GUIDES_LABEL).toBe('Guides')
    expect(guides?.min).toBeUndefined()
    expect(NAV.filter((e) => e.group === 'help').map((e) => e.label)).toEqual(['Guides', 'Settings', 'Advanced settings'])
  })

  it('takes no phone-bar slot: the bar stays at four, and the account menu carries Guides', async () => {
    vi.resetModules()
    const { PHONE_NAV, PHONE_BAR_MAX, OFF_PHONE_BAR } = await import('./navEntries')
    expect(PHONE_NAV.some((e) => e.to === '/docs')).toBe(false)
    expect(PHONE_NAV.length).toBeLessThanOrEqual(PHONE_BAR_MAX)
    expect(OFF_PHONE_BAR.some((e) => e.to === '/docs')).toBe(true)
  })

  it('names the shelf "Guides" in the top bar, and a guide by its own title under it', async () => {
    vi.resetModules()
    const { breadcrumbFor } = await import('./navEntries')
    expect(breadcrumbFor('/docs')).toEqual({ title: 'Guides' })
    expect(breadcrumbFor('/docs/searching', () => 'Searching the directory')).toEqual({ section: 'Guides', title: 'Searching the directory' })
    // Refused or unknown: plain "Guides", which the shell draws as the h1
    // over the refusal -- naming nothing it refused.
    expect(breadcrumbFor('/docs/master-teams', () => undefined)).toEqual({ title: 'Guides' })
    expect(breadcrumbFor('/docs/searching')).toEqual({ title: 'Guides' })
  })
})
