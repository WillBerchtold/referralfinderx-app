import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import BootScreen from './BootScreen'
import FirstBootClaim from './FirstBootClaim'
import { resetFirstBootForTests } from './bootClock'
import { fillContactEmail, stripHtmlComments } from '../../vite.plugins.ts'
import { DEFAULT_CONTACT_EMAIL } from '../lib/contactEmail'

/**
 * The loading screen says "Still not
 * loading? Email <address>", the address a real mailto link,
 * once the wait has taken a moment -- on the pre-React screen in index.html
 * and on React's own, which must read the same.
 */

// VITE_CONTACT_EMAIL is not set in tests, so both screens show the placeholder.
const EMAIL = DEFAULT_CONTACT_EMAIL
const LINE = `Still not loading? Email ${EMAIL}`
const HREF = `mailto:${EMAIL}`

const NOW = Date.UTC(2026, 9, 12, 0, 0, 0)

/** The page began `ms` ago, as `performance.timeOrigin` reports it. */
function pageBeganAgo(ms: number) {
  Object.defineProperty(performance, 'timeOrigin', { value: NOW - ms, configurable: true })
}

describe('React\'s loading screen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    resetFirstBootForTests()
    pageBeganAgo(0)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    Reflect.deleteProperty(performance, 'timeOrigin')
  })

  it('shows no line at first, then the waking line and the mail link together', () => {
    const { container } = render(<BootScreen />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.querySelector('.boot__help')).not.toBeNull() // reserved, empty
    act(() => { vi.advanceTimersByTime(5_000) })
    const link = screen.getByRole('link', { name: EMAIL })
    expect(link).toHaveAttribute('href', HREF)
    expect(container.querySelector('.boot__help')?.textContent).toBe(LINE)
    expect(screen.getByText(/The first visit of the day takes longer/)).toBeInTheDocument()
  })

  it('shows the address set in VITE_CONTACT_EMAIL instead of the placeholder', () => {
    vi.stubEnv('VITE_CONTACT_EMAIL', 'help@example.org')
    try {
      render(<BootScreen />)
      act(() => { vi.advanceTimersByTime(5_000) })
      expect(screen.getByRole('link', { name: 'help@example.org' })).toHaveAttribute('href', 'mailto:help@example.org')
      expect(screen.queryByText(EMAIL)).toBeNull()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('keeps the link when the wait turns into "reload the page"', () => {
    render(<BootScreen />)
    act(() => { vi.advanceTimersByTime(46_000) })
    expect(screen.getByText(/reload the page/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EMAIL })).toHaveAttribute('href', HREF)
  })

  describe('on a slow load (the page began before React mounted)', () => {
    it('the first BootScreen keeps the lines the HTML screen was already showing', () => {
      pageBeganAgo(7_000) // the bundle took 7 s to arrive; the HTML lines appeared at 5 s
      const { container } = render(<BootScreen />)
      expect(container.querySelector('.boot__help')?.textContent).toBe(LINE)
      expect(screen.getByText(/The first visit of the day takes longer/)).toBeInTheDocument()
    })

    it('counts on from the start of the page, not from the mount', () => {
      pageBeganAgo(43_500)
      render(<BootScreen />)
      expect(screen.queryByText(/reload the page/)).toBeNull()
      act(() => { vi.advanceTimersByTime(2_000) }) // 45.5 s since the page began, 2 s since the mount
      expect(screen.getByText(/reload the page/)).toBeInTheDocument()
    })

    it('does the same under StrictMode\'s double render', () => {
      pageBeganAgo(7_000)
      const { container } = render(<StrictMode><BootScreen /></StrictMode>)
      expect(container.querySelector('.boot__help')?.textContent).toBe(LINE)
    })

    it('a later BootScreen starts again from its own mount', () => {
      pageBeganAgo(30_000)
      // The app root's claim runs after the page's first commit (App renders FirstBootClaim).
      const first = render(<><FirstBootClaim /><BootScreen /></>)
      expect(first.container.querySelector('.boot__help')?.textContent).toBe(LINE)
      first.unmount()
      const { container } = render(<BootScreen label="Signing you in" />)
      expect(container.querySelector('.boot__help')?.textContent).toBe('')
      expect(screen.queryByRole('link')).toBeNull()
      act(() => { vi.advanceTimersByTime(5_000) })
      expect(container.querySelector('.boot__help')?.textContent).toBe(LINE)
    })

    it('a second BootScreen on screen with the first also starts from its own mount', () => {
      pageBeganAgo(30_000)
      const first = render(<><FirstBootClaim /><BootScreen /></>)
      const second = render(<BootScreen />)
      expect(first.container.querySelector('.boot__help')?.textContent).toBe(LINE)
      expect(second.container.querySelector('.boot__help')?.textContent).toBe('')
    })

    it('an unusable page start (in the future, or missing) falls back to the mount', () => {
      pageBeganAgo(-60_000)
      const { container } = render(<BootScreen />)
      expect(container.querySelector('.boot__help')?.textContent).toBe('')
    })
  })
})

describe('the pre-React screen in index.html', () => {
  // Through a parameter, so the bundler does not turn the path into an asset URL.
  const fromDisk = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8')
  const source = fromDisk('../../index.html')
  // As served with VITE_CONTACT_EMAIL unset (the contactEmail plugin in vite.plugins.ts).
  const html = fillContactEmail(source, EMAIL)

  it('carries the same line, the address a mailto link, revealed after the same delay', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const help = doc.querySelector('.boot .boot__help')
    expect(help?.classList.contains('boot__slow')).toBe(true)
    expect(help?.textContent?.replace(/\s+/g, ' ').trim()).toBe(LINE)
    const links = doc.querySelectorAll('.boot a')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe(HREF)
    expect(links[0].textContent).toBe(EMAIL)
  })

  it('names no address in the source: the build fills the placeholder from VITE_CONTACT_EMAIL', () => {
    expect(source.match(/%CONTACT_EMAIL%/g)).toHaveLength(2)
    expect(source).not.toMatch(/mailto:[^%]/)
    const served = fillContactEmail(source, 'help@example.org')
    expect(served).toContain('<a href="mailto:help@example.org">help@example.org</a>')
    expect(served).not.toContain('%CONTACT_EMAIL%')
  })

  it('serves no HTML comment and keeps the boot script byte for byte', () => {
    const served = stripHtmlComments(html)
    expect(served).not.toContain('<!--')
    const scripts = (s: string) => [...s.matchAll(/<script\b[\s\S]*?<\/script>/gi)].map((m) => m[0])
    expect(scripts(served)).toEqual(scripts(html))
    expect(scripts(html).length).toBeGreaterThan(0)
    // The link survives the strip.
    expect(served).toContain(`<a href="${HREF}">${EMAIL}</a>`)
  })
})
