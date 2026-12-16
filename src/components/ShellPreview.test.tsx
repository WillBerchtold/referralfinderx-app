import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ShellPreview from './ShellPreview'

afterEach(cleanup)

describe('ShellPreview, the Appearance card', () => {
  it('draws the new frame: the filed tab, the fax line and square dots, from the standard\'s tokens', () => {
    const { container } = render(<ShellPreview appearance="dark" navigation="side" selected />)
    const card = container.firstElementChild as HTMLElement
    expect(card).toHaveAttribute('aria-hidden', 'true')
    expect(card).toHaveAttribute('data-theme-scope', 'dark')
    expect(card).toHaveAttribute('data-selected', 'true')
    // The filed tab: the page's own ground (rail-on) with the green edge on the rail side.
    const tab = card.querySelector('[data-preview="filed-tab"]') as HTMLElement
    expect(tab.className).toContain('bg-[var(--ds-color-rail-on)]')
    expect(tab.className).toContain('var(--ds-color-accent)')
    // The fax header line over the page, with its hairline under it.
    const line = card.querySelector('[data-preview="faxline"]') as HTMLElement
    expect(line.className).toContain('border-b')
    // Square dots, never round ones.
    const html = card.outerHTML
    expect(html).not.toContain('--r-pill')
    expect(html).not.toContain('--ds-radius-pill')
    expect(html).toContain('rounded-[var(--ds-radius-xs)]')
  })

  it('reads only --ds-* tokens, none of the retired names', () => {
    const { container } = render(<ShellPreview appearance="light" navigation="side" />)
    const html = (container.firstElementChild as HTMLElement).outerHTML
    const names = Array.from(html.matchAll(/var\((--[a-z0-9-]+)\)/g)).map((m) => m[1])
    expect(names.length).toBeGreaterThan(10)
    for (const name of names) expect(name, name).toMatch(/^--ds-/)
  })
})
