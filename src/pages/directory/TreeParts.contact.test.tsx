import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { ContactLines } from './TreeParts'

// Directory numbers display in the app's one format (262-555-0123),
// whatever shape they were stored in; stored values never change.

afterEach(cleanup)

describe('ContactLines phone format', () => {
  it('dashes a digits-only phone and fax', () => {
    render(<ContactLines phone="2625550174" fax="2625550175" />)
    expect(screen.getByText('262-555-0174')).toBeInTheDocument()
    expect(screen.getByText('262-555-0175')).toBeInTheDocument()
    expect(screen.queryByText('2625550174')).toBeNull()
  })

  it('leaves an already formatted number alone', () => {
    render(<ContactLines phone="262-555-0172" fax="" />)
    expect(screen.getByText('262-555-0172')).toBeInTheDocument()
  })

  // Each tile is a grid with one shrinkable track,
  // never a bare grid whose auto column a wide child can widen.
  it('lays each tile out on one minmax(0,1fr) track, capped at its box', () => {
    render(<ContactLines phone="2625550174" fax="2625550175" />)
    for (const n of ['262-555-0174', '262-555-0175']) {
      const tile = screen.getByText(n).closest('div') as HTMLElement
      expect(tile.className).toContain('grid-cols-[minmax(0,1fr)]')
      expect(tile.className).toContain('max-w-full')
    }
  })

  it('makes the phone link a 44 px target on phones', () => {
    render(<ContactLines phone="2625550174" fax="" />)
    const a = screen.getByText('262-555-0174').closest('a') as HTMLElement
    expect(a.getAttribute('href')).toBe('tel:+12625550174')
    expect(a.className.split(' ')).toEqual(expect.arrayContaining(['max-[30rem]:min-h-11', 'inline-flex', 'items-center']))
  })
})
