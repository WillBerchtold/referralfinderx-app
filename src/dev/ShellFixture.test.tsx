import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import ShellFixture from './ShellFixture'

const start = window.location.href
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', start)
})

function renderShell() {
  // map=0: the organization without the map, so Search is the directory these
  // cases read (the map page has its own tests in src/map).
  const url = new URL(window.location.href)
  url.searchParams.set('map', '0')
  window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

// Mocks nothing -- the fixture (src/dev/fixtureData.ts, fixtureApi.ts) is the
// mock. This exercises the real AppShell, Search and ReviewQueue against it.
describe('ShellFixture', () => {
  // Both tests mount the real AppShell (Search, ReviewQueue, the command
  // palette) rather than a shallow stub, so they take real work to settle --
  // the default 5000ms test timeout leaves no margin on a machine running
  // several other test processes at once and flakes under that load alone
  // (observed: "Test timed out in 5000ms" with no assertion failure). 15000ms
  // gives headroom without hiding a real hang -- a genuinely broken mount
  // still fails, just later.
  it('mounts the real shell, filter bar and updates queue against fixture data', async () => {
    renderShell()

    /* The tests have no matchMedia, and useMediaQuery answers false without one
       (src/lib/useMediaQuery.ts), so every breakpoint reads narrow: this is the
       phone chrome, whose single Main landmark is the bottom destination bar.
       Its labels are the short ones -- "Search", not "Search & Browse". */
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByText('Search')).toBeInTheDocument()
    expect(within(nav).getByText('Updates')).toBeInTheDocument()
    expect(within(nav).getByText('Settings')).toBeInTheDocument()

    // Nothing loads until a filter applies (see Search.tsx) --
    // this is the default state of / with no query string.
    expect(await screen.findByText('Pick a specialty to start, or open Recent or Saved.')).toBeInTheDocument()

    fireEvent.click(within(nav).getByText('Updates'))

    // The approved bulk update across all seven Orrisvale PT sites: titled
    // by the shared practice name, with the sentence beneath it naming the
    // count in words. Both the desktop table row and the mobile card render
    // this pair, hence findAllByText rather than findByText. The queue shows
    // 25 requests a page, newest first, and
    // this one was sent on 10 Sep: page forward to it with the shared pager
    // (an 18 Sep request across three of its sites comes first).
    const queue = () => screen.getByRole('list', { name: 'Submitted change requests' })
    await screen.findByRole('list', { name: 'Submitted change requests' })
    for (let page = 0; page < 40 && within(queue()).queryAllByText(/across seven locations/).length === 0; page++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    }
    expect((await screen.findAllByText('Orrisvale Physical Therapy')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/across seven locations/)).length).toBeGreaterThan(0)
  }, 15000)

  // The fixture gates Updates and data
  // and Directory history as App.tsx does, so a Lite or Basic capture shows
  // the refusal the real app shows.
  it('refuses Updates and data to Lite and Directory history to Basic, as the app does', async () => {
    const before = window.location.href
    try {
      window.history.replaceState(null, '', '/ui-shell?role=lite#/requests')
      renderShell()
      expect(await screen.findByText('This page needs Basic access')).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Submitted change requests' })).toBeNull()
      cleanup()

      window.history.replaceState(null, '', '/ui-shell?role=staff#/history')
      renderShell()
      expect(await screen.findByText('This page needs Advanced access')).toBeInTheDocument()
      cleanup()

      window.history.replaceState(null, '', '/ui-shell?role=staff#/requests')
      renderShell()
      expect(await screen.findByText('Nothing suggested yet')).toBeInTheDocument()
    } finally {
      window.history.replaceState(null, '', before)
    }
  }, 15000)

  // This test can take about 8.5 s under a full-suite load: 8000 ms waits run out, while it passes alone. Its waits and the test get the under-load allowance; no
  // other timeout in this file moves.
  it('opens the command palette with Ctrl K, finds a provider by name, and opens its record', async () => {
    renderShell()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Search or jump' }, { timeout: 20000 })

    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'kestrow' } })
    // "kestrow" also matches Kestrow Dermatology's two sites, which sort
    // ahead of Kestrow Regional Breast Health alphabetically -- hover picks the
    // right row out of the three before Enter runs it.
    // Enter only once the hovered row is the cursor's row: the provider rows
    // arrive after a debounce and a lookup, and under the full run's load the
    // list can still be settling when the row first appears.
    await waitFor(() => {
      const option = screen.getByRole('option', { name: /^Kestrow Regional Breast Health/ })
      if (option.getAttribute('aria-selected') !== 'true') fireEvent.mouseEnter(option)
      expect(option).toHaveAttribute('aria-selected', 'true')
    }, { timeout: 20000 })
    fireEvent.keyDown(dialog, { key: 'Enter' })

    // The tests have no matchMedia (see the first test), so every breakpoint
    // reads narrow and the record lands in the non-modal Drawer rather than
    // docked beside the results.
    expect(await screen.findByRole('dialog', { name: 'Kestrow Regional Breast Health' }, { timeout: 20000 })).toBeInTheDocument()
  }, 40000)
})
