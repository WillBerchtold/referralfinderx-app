import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Appearance } from '../../lib/themes'
import { useAppearancePref, useShowHowDoI } from '../../lib/uiPrefs'
import AppearanceTab from './AppearanceTab'

const setAppearance = vi.fn()
const setShown = vi.fn()

vi.mock('../../lib/uiPrefs', () => ({
  useAppearancePref: vi.fn(),
  useShowHowDoI: vi.fn(),
}))

vi.mock('../../lib/SettingsProvider', () => ({
  useSettings: vi.fn(() => ({ density: 'comfortable', fontBold: false, zoom: 100, update: vi.fn() })),
}))

vi.mock('../../components/TutorialHost', () => ({
  useTutorial: vi.fn(() => ({ replay: vi.fn(), available: false })),
}))

/** Renders the tab with the account's appearance a test cares about. */
function renderTab(appearance: Appearance, showHowDoI = true) {
  vi.mocked(useAppearancePref).mockReturnValue({ value: appearance, set: setAppearance })
  vi.mocked(useShowHowDoI).mockReturnValue({ shown: showHowDoI, setShown })
  return render(<AppearanceTab />)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AppearanceTab', () => {
  it('renders the appearance radiogroup with the current choice checked', () => {
    renderTab('dark')

    const appearanceGroup = screen.getByRole('radiogroup', { name: 'Appearance' })
    within(appearanceGroup).getByRole('radio', { name: 'Light' })
    within(appearanceGroup).getByRole('radio', { name: 'Same as computer' })
    expect(within(appearanceGroup).getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
  })

  it('calls the appearance setter when a different segment is chosen', () => {
    renderTab('dark')

    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    expect(setAppearance).toHaveBeenCalledWith('light')
  })

  // There is no top-rail navigation, so this tab has no Navigation setting --
  // no control, no preview, no word of it in the storage panel.
  it('offers no Navigation choice', () => {
    renderTab('dark')

    expect(screen.queryByRole('radiogroup', { name: 'Navigation' })).toBeNull()
    expect(screen.queryByText('Navigation')).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Top rail' })).toBeNull()
    expect(screen.queryByText(/navigation/i)).toBeNull()
  })

  it('shows a live appearance preview per option, scoped light/dark/light, always with the side menu', () => {
    renderTab('dark')

    const appearanceGroup = screen.getByRole('radiogroup', { name: 'Appearance' })
    const previews = (appearanceGroup.parentElement as HTMLElement).querySelectorAll('[data-theme-scope]')

    expect(Array.from(previews).map((el) => el.getAttribute('data-theme-scope'))).toEqual(['light', 'dark', 'light'])
    expect(Array.from(previews).map((el) => el.getAttribute('data-selected'))).toEqual(['false', 'true', 'false'])
    previews.forEach((el) => expect(el).toHaveAttribute('data-nav', 'side'))
    // Every preview on the tab is the side menu now.
    document.querySelectorAll('[data-nav]').forEach((el) => expect(el).toHaveAttribute('data-nav', 'side'))
  })

  // Text size / bold text: the zoom control is named for what it
  // does, and the bold checkbox drops "UI" from its label.
  it('labels the zoom control "Text size" and the bold checkbox "Bold text"', () => {
    renderTab('dark')

    expect(screen.getByLabelText('Text size')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Bold text' })).toBeInTheDocument()
    expect(screen.queryByText('Zoom / scale')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Bold UI text' })).toBeNull()
  })

  it('says "Computer" under the third frame on a phone, so the three captions keep one line', () => {
    renderTab('dark')
    const caps = [...document.querySelectorAll('figure figcaption')]
    expect(caps).toHaveLength(3)
    const full = within(caps[2] as HTMLElement).getByText('Same as computer')
    expect(full.className).toContain('@max-[30rem]:hidden')
    const short = within(caps[2] as HTMLElement).getByText('Computer')
    expect(short.className).toContain('@max-[30rem]:inline')
    expect(short.className).toContain('whitespace-nowrap')
    // The control above keeps the full words.
    expect(screen.getAllByRole('radio', { name: 'Same as computer' }).length).toBeGreaterThan(0)
  })

  // Per-control storage tags: each control that persists says where,
  // rather than one panel-wide "saved to..." meta a reader has to match back
  // to four different controls by hand.
  it('tags each control with where it is saved, not with one panel-wide meta', () => {
    renderTab('dark')

    // Account-scoped: Appearance, and the "How do I…?" switch, whose hint
    // starts with the same words.
    expect(screen.getAllByText('Saved to your account.')).toHaveLength(1)
    expect(screen.getByText('Saved to your account. Turn this off when you know the screens.')).toBeInTheDocument()
    // Browser-scoped: Density, Text size, Bold text.
    expect(screen.getAllByText('Only on this computer.')).toHaveLength(3)
    // The old panel-wide storage explainer is gone.
    expect(screen.queryByText('Where these are stored')).toBeNull()
    expect(screen.queryByText(/saved to this browser, applied every session/)).toBeNull()
  })

  // The switch for the "How do I…?" links, in its own
  // panel under "The tour", with the ruled label and hint.
  it('offers the "How do I…?" switch under the tour panel, on when the account never turned it off', () => {
    renderTab('dark')

    const box = screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' })
    expect(box).toBeChecked()
    expect(box).toHaveAccessibleDescription('Saved to your account. Turn this off when you know the screens.')
    const headings = screen.getAllByText(/^(The tour|Help on each page)$/).map((el) => el.textContent)
    expect(headings).toEqual(['The tour', 'Help on each page'])
  })

  it('puts the box on the label\'s first line when the label wraps (top-aligned, not centred between lines)', () => {
    renderTab('dark')
    const label = screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' }).closest('label')
    expect(label?.className).toContain('!items-start')
    expect(label?.className).toContain('[&>span:first-child]:mt-0.5')
  })

  it('shows the switch off for an account that turned it off', () => {
    renderTab('dark', false)
    expect(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' })).not.toBeChecked()
  })

  it('unticking and ticking the switch calls the account setter each way', () => {
    renderTab('dark', true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' }))
    expect(setShown).toHaveBeenLastCalledWith(false)

    cleanup()
    renderTab('dark', false)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show “How do I…?” on each page' }))
    expect(setShown).toHaveBeenLastCalledWith(true)
  })

  // Search has no grouping switch ("Show results": By group / Every office),
  // so this tab has no Results panel.
  it('has no Results panel and no "Group by practice" checkbox', () => {
    renderTab('dark')

    expect(screen.queryByText('Results')).toBeNull()
    expect(screen.queryByText('Group by practice')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Collapse a practice to one row' })).toBeNull()
    expect(screen.queryByText(/practice/i)).toBeNull()
  })
})
