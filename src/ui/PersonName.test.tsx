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

  it.each([
    'ReferralFinderX (automatic)', 'ReferralFinderX data hygiene engine', 'Data hygiene engine', 'Harvest pipeline',
  ])('prints "%s" as the one name for what the app does by itself', (name) => {
    const { container } = render(<PersonName name={name} />)
    expect(container.textContent).toBe('ReferralFinderX (automatic)')
  })

  it('reads the name a person once shared with it', () => {
    const { container } = render(<PersonName name="Dana and Rosa Whitmore and Data hygiene engine" />)
    expect(container.textContent).toBe('Dana and Rosa Whitmore and ReferralFinderX (automatic)')
  })

  it('prints a person\'s name as sent, whatever it is close to', () => {
    for (const name of ['Corvale', 'Dr. Data hygiene engine', 'Dana and Rosa Whitmore']) {
      const { container, unmount } = render(<PersonName name={name} />)
      expect(container.textContent).toBe(name)
      unmount()
    }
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
