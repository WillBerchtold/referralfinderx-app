import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import TagOrigins from './TagOrigins'
import type { InheritedTag } from '../../lib/directory'

afterEach(cleanup)

const tag = (origins: InheritedTag['origins']): InheritedTag => ({
  tag: { id: 1, type: 'service', name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' },
  origins,
})

describe('TagOrigins', () => {
  it('prints the chip label', () => {
    render(<TagOrigins tag={tag([{ level: 'office', people: 0, names: [], source_url: 'x' }])} />)
    expect(screen.getByText('Echocardiography (Echo)')).toBeInTheDocument()
  })

  it('reads a single origin sentence', () => {
    render(<TagOrigins tag={tag([{ level: 'person', people: 1, names: ['Jon K. Lambroven'], source_url: '' }])} />)
    expect(screen.getByText('From Jon K. Lambroven')).toBeInTheDocument()
  })

  it('joins two origins with a middot', () => {
    render(
      <TagOrigins
        tag={tag([
          { level: 'office', people: 0, names: [], source_url: 'x' },
          { level: 'person', people: 2, names: ['Charnwell', 'Lambroven'], source_url: '' },
        ])}
      />,
    )
    expect(screen.getByText('Listed for this office · From 2 people here: Charnwell, Lambroven')).toBeInTheDocument()
  })

  it('renders cleanly with no source address: no link, no arrow, no address, whether or not an older API sent one', () => {
    const sent = 'https://figmoor.example/services/echo'
    for (const origins of [
      [{ level: 'office' as const, people: 0, names: [] }, { level: 'person' as const, people: 1, names: ['Jon K. Lambroven'] }],
      [{ level: 'place' as const, people: 0, names: [], source_url: sent }, { level: 'group' as const, people: 0, names: [], source_url: sent }],
    ]) {
      const { container } = render(<TagOrigins tag={tag(origins)} />)
      expect(container.querySelector('a')).toBeNull()
      expect(container.innerHTML).not.toMatch(/figmoor|example|https?:|↗|href/)
      const line = container.querySelector('.byline')
      expect(line?.textContent?.trim()).toBeTruthy()
      expect(line?.textContent).not.toMatch(/·\s*·|^\s*·|·\s*$/)
      cleanup()
    }
  })

  it("draws the tag in its kind's own shape and colour", () => {
    const { container } = render(<TagOrigins tag={tag([])} />)
    const pill = container.querySelector('.tag')
    expect(pill).toHaveClass('k-serv')
    expect(pill?.querySelector('.shape')).not.toBeNull()
  })

  it('outlines the searched label in the accent, never a status colour', () => {
    const { container } = render(<TagOrigins tag={tag([])} matchesSearch />)
    expect(container.querySelector('.tag')?.className).toContain('outline-[var(--ds-color-accent)]')
    expect(screen.getByText(', the label you searched')).toHaveClass('sr-only')
  })

  it('prints no origin line when there are no origins', () => {
    const { container } = render(<TagOrigins tag={tag([])} />)
    expect(container.querySelector('.byline')).toBeNull()
  })
})
