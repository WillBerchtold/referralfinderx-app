import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import { ROLE_LABEL } from '../lib/roles'
import type { Role } from '../lib/types'
import ShellFixture from './ShellFixture'

/**
 * The role walk in `/ui-shell`. The fixture gates `/master-dashboard` (Master) as
 * App.tsx does, so the dashboard's Tour panel shows for Master only; every
 * lower level gets the real refusal instead.
 */

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

function openAt(role: Role, hash: string) {
  window.history.replaceState(null, '', `/ui-shell?role=${role}${hash}`)
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

const refusal = (min: Role) => `This page needs ${ROLE_LABEL[min]} access`
/** A panel's own heading (each panel titles itself with an h3). */
const panel = (name: string) => screen.queryByRole('heading', { name })
const findPanel = (name: string) => screen.findByRole('heading', { name }, { timeout: 5000 })

describe('ShellFixture role walk: Master dashboard (Tour) is Master only', () => {
  for (const role of ['lite', 'staff', 'steward'] as const) {
    it(`${ROLE_LABEL[role]} gets the refusal and no Tour panel`, async () => {
      openAt(role, '#/master-dashboard')
      expect(await screen.findByText(refusal('owner'))).toBeInTheDocument()
      expect(panel('Tour')).not.toBeInTheDocument()
    })
  }

  it('Master sees the Tour panel', async () => {
    openAt('owner', '#/master-dashboard')
    expect(await findPanel('Tour')).toBeInTheDocument()
    expect(screen.queryByText(refusal('owner'))).not.toBeInTheDocument()
  })
})

/* Master settings is gated Master only, as
   App.tsx gates it, so an Advanced walk shows the refusal, not Add a user. */
describe('ShellFixture role walk: Master settings is Master only', () => {
  for (const role of ['lite', 'staff', 'steward'] as const) {
    it(`${ROLE_LABEL[role]} gets the refusal and no Add a user panel`, async () => {
      openAt(role, '#/master?tab=users')
      expect(await screen.findByText(refusal('owner'))).toBeInTheDocument()
      expect(panel('Add a user')).not.toBeInTheDocument()
    })
  }

  it('Master sees Add a user', async () => {
    openAt('owner', '#/master?tab=users')
    expect(await findPanel('Add a user')).toBeInTheDocument()
    expect(screen.queryByText(refusal('owner'))).not.toBeInTheDocument()
  })
})

/* A click inside the fixture moves the address
   bar's fragment with it, as the real BrowserRouter moves the path, so the
   refusal's "Back to Guides" visibly lands on #/docs. */
describe('ShellFixture keeps the fragment on the current route', () => {
  it("the refusal's Back to Guides moves the fragment to #/docs", async () => {
    openAt('steward', '#/docs/master-people')
    expect(await screen.findByText(refusal('owner'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Back to Guides' }))
    await waitFor(() => expect(window.location.hash).toBe('#/docs'))
    expect(window.location.search).toBe('?role=steward')
    expect(screen.queryByText(refusal('owner'))).not.toBeInTheDocument()
  })
})
