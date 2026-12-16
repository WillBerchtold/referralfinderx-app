import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import PersonName, { PersonLine } from './PersonName'

// The one component every visible "who did this" name goes through.

afterEach(cleanup)

describe('PersonName', () => {
  it('renders the plain name', () => {
    const { container } = render(<PersonName name="Dana Whitmore" />)
    expect(screen.getByText('Dana Whitmore')).toBeInTheDocument()
    expect(container.textContent).toBe('Dana Whitmore')
  })

  it('renders the fallback for an empty name', () => {
    render(<PersonName name={null} fallback="someone no longer listed" />)
    expect(screen.getByText('someone no longer listed')).toBeInTheDocument()
  })

  it('uses the caller-supplied fallback text', () => {
    render(<PersonName name="" fallback="an unnamed reviewer" />)
    expect(screen.getByText('an unnamed reviewer')).toBeInTheDocument()
  })

  it('prints the data hygiene engine under its own name', () => {
    const { container } = render(<PersonName name="ReferralFinderX data hygiene engine" />)
    expect(screen.getByText('ReferralFinderX data hygiene engine')).toBeInTheDocument()
    expect(container.textContent).toBe('ReferralFinderX data hygiene engine')
  })

  it('prints the engine\'s old name "Harvest pipeline" as its new one', () => {
    const { container } = render(<PersonName name="Harvest pipeline" />)
    expect(container.textContent).toBe('ReferralFinderX data hygiene engine')
  })

  it('prints a person who shares a tool\'s name ("Corvale") as sent: only the engine is renamed', () => {
    render(<PersonName name="Corvale" />)
    expect(screen.getByText('Corvale')).toBeInTheDocument()
  })

  it('lets the name truncate', () => {
    render(<PersonName name="Dana Whitmore" />)
    const nameSpan = screen.getByText('Dana Whitmore')
    expect(nameSpan.className).toMatch(/truncate/)
    expect(nameSpan.className).toMatch(/min-w-0/)
  })
})

describe('PersonLine', () => {
  it('wraps its segments in an inline-flex, wrapping row', () => {
    render(
      <PersonLine>
        <span>Submitted by {'Dana Whitmore'}</span>
        <span>Decided by {'Jordan P.'}</span>
      </PersonLine>,
    )
    expect(screen.getByText(/Submitted by/)).toBeInTheDocument()
    expect(screen.getByText(/Decided by/)).toBeInTheDocument()
  })

  it('is a single inline-flex wrapper around whatever segments it is given', () => {
    const { container } = render(
      <PersonLine>
        <span>one</span>
        <span>two</span>
      </PersonLine>,
    )
    const root = container.firstElementChild
    expect(root?.className).toMatch(/inline-flex/)
    expect(root?.className).toMatch(/flex-wrap/)
    expect(root?.children.length).toBe(2)
  })
})
