import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { SettingsProvider } from '../../lib/SettingsProvider'
import { IconSprite } from '../../ui/Icon'
import { ToastProvider } from '../../ui/Toast'
import ShellFixture from '../../dev/ShellFixture'

/**
 * The first-click test: three people new to the app (Lite, Basic, Master), told nothing, at 1024x768,
 * 1280x960 and phone width, do: report a wrong fax from an office page;
 * find its answer; find the team's new tickets; move a ticket (Advanced) or
 * send it up (Basic); see what changed after a ceiling drop. The bar: every
 * task's first click is right.
 *
 * Run here as the automatable half: the real shell and pages on the
 * `/ui-shell` fixture (no backend, no sign-in), and for each task, person
 * and viewport, the one control a first click must land on is on screen by
 * its plain name -- not folded into a More menu, not behind the account
 * menu, not a second step. The human half (three people, told nothing) is a
 * manual check.
 */

const VIEWPORTS = [
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1280x960', width: 1280, height: 960 },
  { name: 'phone 390x844', width: 390, height: 844 },
] as const

type Person = 'lite' | 'staff' | 'steward' | 'owner'

function stubViewport(width: number, height: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= width : false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}

function openShell(route: string, person: Person) {
  window.location.hash = route
  render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
  fireEvent.change(screen.getByLabelText('Level'), { target: { value: person } })
}

/** A control a first click can land on: in the page, not inside a closed
 *  menu (a closed Popover renders nothing, so presence is the test). */
const header = () => document.querySelector('header') as HTMLElement
const mainNav = () => screen.getByRole('navigation', { name: 'Main' })

beforeEach(() => {
  localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  cleanup()
  window.location.hash = ''
})

describe.each(VIEWPORTS)('the first-click test at $name', ({ width, height }) => {
  beforeEach(() => stubViewport(width, height))

  it.each(['lite', 'staff', 'owner'] as Person[])('%s: report a wrong fax from an office page', async (person) => {
    openShell('#/offices/1', person)
    const button = await screen.findByRole('button', { name: 'Report a problem with this office' }, { timeout: 3000 })
    fireEvent.click(button)
    // The one click opened the drawer linked to the office, asking what is wrong.
    expect(await screen.findByRole('radiogroup', { name: "What's wrong?" })).toBeInTheDocument()
  })

  it.each(['lite', 'staff', 'owner'] as Person[])('%s: find the answer to a ticket they raised', async (person) => {
    openShell('#/', person)
    const link = within(mainNav()).getByRole('link', { name: /^Tickets/ })
    expect(link).toHaveAttribute('href', '/tickets')
    // The bell is the other right first click: it sits in the top bar, and
    // its sentence is the answer itself -- no search, no second guess.
    fireEvent.click(within(header()).getByRole('button', { name: /^Notifications/ }))
    const bell = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(await within(bell).findByText('Priya Ashdown (Referrals) replied on #45', {}, { timeout: 3000 }))
      .toBeInTheDocument()
  })

  it.each(['staff', 'owner'] as Person[])('%s: find the team\'s new tickets', async (person) => {
    openShell('#/', person)
    fireEvent.click(within(mainNav()).getByRole('link', { name: /^Tickets/ }))
    // Landed: the team's queue is on screen by its name, with its count -- a
    // view pill at every width (the row wraps on a phone; no select).
    expect(await screen.findByRole('tab', { name: /^Referrals · \d+ new$/ }, { timeout: 3000 })).toBeInTheDocument()
  })

  it('Basic: send a ticket up to Master triage', async () => {
    openShell('#/tickets/fx-ticket-43', 'staff')
    const bar = await screen.findByRole('group', { name: 'Actions' }, { timeout: 3000 })
    expect(within(bar).getByRole('button', { name: 'Send to Master triage' })).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: 'Move to another team' })).toBeNull()
  })

  it('Advanced: move a ticket to another team', async () => {
    openShell('#/tickets/fx-ticket-43', 'steward')
    const bar = await screen.findByRole('group', { name: 'Actions' }, { timeout: 3000 })
    expect(within(bar).getByRole('button', { name: 'Move to another team' })).toBeInTheDocument()
  })

  it.each(['lite', 'staff'] as Person[])('%s: see what changed after a ceiling drop', async (person) => {
    openShell('#/', person)
    fireEvent.click(within(header()).getByRole('button', { name: /^Notifications/ }))
    const bell = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(await within(bell).findByText("Site A front desk's access level changed. You work as Lite.", {}, { timeout: 3000 }))
      .toBeInTheDocument()
  })
})
