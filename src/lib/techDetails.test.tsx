import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { browserFromAgent, osFromAgent, pagePath, readTechDetails, techLines, type TechDetails } from './techDetails'
import TechDetailsNote from '../components/TechDetailsNote'

/**
 * The reader returns exactly
 * the allowlisted keys (client hints first, then the user agent; no query in the page), the note shows them as
 * plain words, collapsed, and nothing is written to the computer. Every value here is synthetic.
 */

afterEach(() => cleanup())

const KEYS = ['app_version', 'appearance', 'browser', 'navigation', 'os', 'page', 'pixel_ratio', 'screen_h',
  'screen_w', 'window_h', 'window_w']

const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'

function fakeWindow(nav: Record<string, unknown>, extra: Record<string, unknown> = {}): Window {
  return {
    navigator: nav, screen: { width: 1280, height: 1024 }, innerWidth: 1263, innerHeight: 881,
    devicePixelRatio: 1.25, document, ...extra,
  } as unknown as Window
}

describe('the reader', () => {
  it('returns exactly the allowlisted keys, the browser from client hints', () => {
    const win = fakeWindow({
      userAgent: WIN_UA,
      userAgentData: { platform: 'Windows', brands: [
        { brand: 'Not)A;Brand', version: '99' }, { brand: 'Google Chrome', version: '156' }, { brand: 'Chromium', version: '156' },
      ] },
    })
    const d = readTechDetails('/catalog', { appearance: 'dark', navigation: 'side' }, win)
    expect(Object.keys(d).sort()).toEqual(KEYS)
    expect(d).toMatchObject({
      browser: 'Chrome 156', os: 'Windows', screen_w: 1280, screen_h: 1024, window_w: 1263, window_h: 881,
      pixel_ratio: 1.25, appearance: 'dark', navigation: 'side', page: '/catalog',
    })
    expect(d.app_version).toMatch(/^[A-Za-z0-9 ._()/:;,+-]{1,64}$/)
  })

  it('falls back to the user agent without client hints', () => {
    const d = readTechDetails('/', { appearance: 'light', navigation: 'top' }, fakeWindow({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
    }))
    expect(d.browser).toBe('Safari 18')
    expect(d.os).toBe('macOS')
  })

  it('names the common browsers and systems from the user agent', () => {
    expect(browserFromAgent(WIN_UA)).toBe('Chrome 156')
    expect(browserFromAgent(`${WIN_UA} Edg/156.0.0.0`)).toBe('Edge 156')
    expect(browserFromAgent('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('Firefox 140')
    expect(osFromAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iOS')
    expect(osFromAgent('Mozilla/5.0 (Linux; Android 15)')).toBe('Android')
  })

  it('keeps the page path only: no query, no fragment, nothing odd', () => {
    expect(pagePath('/offices/abc-1?q=Jane%20Doe#top')).toBe('/offices/abc-1')
    expect(pagePath('/a b')).toBeUndefined()
    expect(pagePath('catalog')).toBeUndefined()
  })

  it('leaves out a size or ratio it cannot read', () => {
    const d = readTechDetails('/', {}, fakeWindow({ userAgent: '' }, { screen: undefined, devicePixelRatio: NaN }))
    expect(d).not.toHaveProperty('screen_w')
    expect(d).not.toHaveProperty('pixel_ratio')
    expect(d).not.toHaveProperty('browser')
  })

  it('writes nothing to the computer', () => {
    const before = { local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }
    readTechDetails('/catalog', { appearance: 'dark', navigation: 'side' }, fakeWindow({ userAgent: WIN_UA }))
    expect({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }).toEqual(before)
  })
})

const NOTE: TechDetails = {
  browser: 'Chrome 156', os: 'Windows', screen_w: 1280, screen_h: 1024, window_w: 1263, window_h: 881,
  pixel_ratio: 1.25, appearance: 'dark', navigation: 'side', page: '/catalog', app_version: '1.0.0 (index-Ab1.js)',
}

describe('the note', () => {
  it('is collapsed under its plain title and shows every value as words when opened', () => {
    render(<TechDetailsNote details={NOTE} />)
    const toggle = screen.getByRole('button', { name: 'Technical details sent with this ticket' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('1280 × 1024')).toBeNull()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    for (const [term, value] of techLines(NOTE)) {
      expect(screen.getByText(term)).toBeInTheDocument()
      expect(screen.getByText(value)).toBeInTheDocument()
    }
    expect(screen.getByText('Chrome 156 on Windows')).toBeInTheDocument()
    expect(screen.getByText('1263 × 881')).toBeInTheDocument()
    expect(screen.getByText('1.25 (zoom and display scaling)')).toBeInTheDocument()
    expect(screen.getByText('dark appearance, side navigation')).toBeInTheDocument()
  })

  it('shows markup-shaped values as text, never as markup', () => {
    const { container } = render(<TechDetailsNote details={{ page: '/x', browser: '<b>Bold</b>' }} />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('<b>Bold</b>')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })

  it('shows nothing for no note', () => {
    const { container } = render(<TechDetailsNote details={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
