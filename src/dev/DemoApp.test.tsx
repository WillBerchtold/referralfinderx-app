import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import { DemoApp } from './ShellFixture'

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
})
