import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import { api } from '../lib/api'
import ShellFixture from './ShellFixture'
import { directoryFixtureApi } from './directoryFixture'

/**
 * `/ui-shell` swaps the directory fixture onto `api` beside the existing one
 * (`Object.assign(api, fixtureApi, directoryFixtureApi)`), and routes
 * `/directory/:kind/:id` the way App.tsx does, so the record pages can be
 * clicked through with no backend.
 * The names asserted are read from the fixture at run time, never written
 * here.
 */

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

function renderShell() {
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

describe('ShellFixture, directory wiring', () => {
  it('installs every directory method of the fixture onto api', () => {
    renderShell()
    for (const key of Object.keys(directoryFixtureApi)) {
      expect(typeof (api as Record<string, unknown>)[key]).toBe('function')
    }
  })

  it('pages the fixture search the way the real api does (rows and totals)', async () => {
    renderShell()
    const page = await api.directorySearch({ specialty: 'Cardiology' })
    expect(page.rows.length).toBeGreaterThan(0)
    expect(page.total).toBe(page.rows.length)
    expect(page.siteTotal).toBeGreaterThan(0)
    const layers = await api.directoryLayerMatches({ specialty: 'Allergy' })
    expect(layers.total).toBe(layers.rows.length)
  })

  it('opens a group record at #/directory/group/:id', async () => {
    const group = await directoryFixtureApi.getDirectoryGroup(10)
    window.location.hash = '#/directory/group/10'
    renderShell()
    expect((await screen.findAllByText(group.name, undefined, { timeout: 3000 })).length).toBeGreaterThan(0)
  })
})
