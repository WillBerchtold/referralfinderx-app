import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { api } from '../lib/api'
import type { CurrentUser, UiPrefs } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import TutorialHost from './TutorialHost'

/**
 * The alternative mode: with `TOUR_MODE` set to
 * `skippable`, the tour is still offered at the first sign-in, but Skip
 * ends it for good -- there is no Pause.
 */
vi.mock('../lib/tutorial', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/tutorial')>()),
  TOUR_MODE: 'skippable',
}))

const profile: CurrentUser = {
  id: 'p', username: 'pat', email: null, display_name: 'Pat Sample', role: 'lite', acting_role: 'lite',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  ui_prefs: { search_columns: ['fax'] },
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TutorialHost, skippable', () => {
  it('offers the tour with Skip, and Skip ends it for good', async () => {
    const updateMe = vi.spyOn(api, 'updateMe').mockResolvedValue(profile)
    const auth = {
      session: null, profile, loading: false, unprovisioned: false, passwordRecovery: false,
      clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
      refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
    } as AuthState
    render(
      <ToastProvider>
        <AuthContext.Provider value={auth}>
          <MemoryRouter><TutorialHost><p>app</p></TutorialHost></MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Welcome to ReferralFinderX' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Skip the tour' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => {
      const sent = updateMe.mock.calls.map((c) => (c[0] as { ui_prefs?: UiPrefs }).ui_prefs).filter(Boolean) as UiPrefs[]
      expect(sent.at(-1)?.tour).toMatchObject({ skipped: true, chapter: null })
      // The tour key alone; the saved columns stay on the account (the API
      // merges ui_prefs key by key).
      expect(Object.keys(sent.at(-1) ?? {})).toEqual(['tour'])
    })
    // The tour sends nothing but its own place.
    expect(updateMe).not.toHaveBeenCalledWith({ tutorial_dismissed: true })
  })
})
