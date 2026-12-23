import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import { DemoApp } from './DemoApp'

// No drawing here: the map is allowed, and what draws it stands aside.
vi.mock('../map/access', async (real) => ({ ...await real<typeof import('../map/access')>(), mapAllowed: () => true, mapDrawable: () => true }))
vi.mock('../map/MapPanel', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('the public demo', () => {
  it('opens on the sample town, and a cleared search stays cleared with the cursor in the box', async () => {
    window.history.replaceState(null, '', '/')
    render(<SettingsProvider><IconSprite /><ToastProvider><DemoApp /></ToastProvider></SettingsProvider>)
    const label = 'Search by specialty, place or plan'
    await waitFor(() => expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe('in Milwaukee'), { timeout: 5000 })
    expect(window.location.search).toBe('?locations=town%3A5507953000')
    const box = screen.getByLabelText(label) as HTMLInputElement
    box.focus()
    fireEvent.change(box, { target: { value: '' } })
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(screen.getByLabelText(label)).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(box.value).toBe('')
  })

  it('carries the warning strip on the map and on every other page, with the map\'s note behind "About this map"', async () => {
    window.history.replaceState(null, '', '/')
    render(<SettingsProvider><IconSprite /><ToastProvider><DemoApp /></ToastProvider></SettingsProvider>)
    await waitFor(() => expect(window.location.search).toBe('?locations=town%3A5507953000'), { timeout: 5000 })
    const strip = screen.getByRole('region', { name: 'About this demo' })
    expect(strip.textContent).toContain('Every office here is fictional. Do not use for referrals.')
    expect(document.documentElement.classList.contains('demo')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Sample data' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Back to the map' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'About this map' }))
    const about = screen.getByRole('dialog', { name: 'About this map' })
    expect(about.textContent).toContain('Every office, phone and fax number here is invented.')
    expect(about.textContent).toContain('ReferralFinderX is a free, open-source referral directory for clinics. It holds offices, never patients.')
    expect(about.textContent).toContain('Made by ')
    // The search page a clinic also has, and back to the map from it.
    fireEvent.click(screen.getByRole('link', { name: 'see it here' }))
    expect(screen.queryByRole('dialog', { name: 'About this map' })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Show map' }, { timeout: 5000 }))
    await waitFor(() => expect(window.location.hash).not.toContain('view=list'))
    fireEvent.click(screen.getByRole('button', { name: 'About this map' }))
    fireEvent.click(screen.getByRole('link', { name: /Explore the full app/ }))
    await waitFor(() => expect(window.location.pathname).toBe('/tickets'), { timeout: 5000 })
    expect(screen.getByRole('region', { name: 'About this demo' }).textContent).toContain('Every office here is fictional.')
    expect(screen.getByRole('link', { name: 'Back to the map' })).toBeTruthy()
  })

  it('plays the tour from Settings, its search steps on the app\'s own page', async () => {
    window.history.replaceState(null, '', '/settings?tab=appearance')
    render(<SettingsProvider><IconSprite /><ToastProvider><DemoApp /></ToastProvider></SettingsProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Replay the tour' }, { timeout: 5000 }))
    await screen.findByRole('dialog', { name: /Welcome to ReferralFinderX/ }, { timeout: 5000 })
    await waitFor(() => expect(window.location.pathname).toBe('/'), { timeout: 5000 })
    // The ordinary directory, with the filters the tour's next steps point at, though a map can be drawn.
    await waitFor(() => expect(document.querySelector('[data-tour="filter-specialty"]')).toBeTruthy(), { timeout: 5000 })
    expect(document.querySelector('[data-tour="side-menu"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back to directory' })).toBeNull()
  })
})
