import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { api } from '../lib/api'
import type { CurrentUser, UiPrefs } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import TutorialHost from './TutorialHost'
import { useTutorial } from './tutorialContext'

/**
 * When the tour runs and what it saves:
 * required once for a new person, Pause keeps the place in `ui_prefs.tour`
 * merged with the rest of the saved prefs, Finish ends it for good, and
 * Replay opens it from the start or from a chapter.
 */

const profile = (extra: Partial<CurrentUser> = {}): CurrentUser => ({
  id: 'p', username: 'pat', email: null, display_name: 'Pat Sample', role: 'lite', acting_role: 'lite',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  ui_prefs: { search_columns: ['fax'], search_group_by: 'practice' },
  ...extra,
})

function ReplayButton({ chapter }: { chapter?: string }) {
  const { replay, available, chapters } = useTutorial()
  return (
    <>
      <p data-testid="chapters">{chapters.map((c) => c.id).join(',')}</p>
      <button type="button" disabled={!available} onClick={() => replay(chapter)}>replay</button>
    </>
  )
}

function renderHost(p: CurrentUser | null, chapter?: string) {
  const auth: AuthState = {
    session: { user: { last_sign_in_at: '2026-09-28T08:00:00Z' } } as unknown as Session,
    profile: p, loading: false, unprovisioned: false, passwordRecovery: false,
    clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
    refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
  }
  return render(
    <ToastProvider>
      <AuthContext.Provider value={auth}>
        <MemoryRouter>
          <TutorialHost><ReplayButton chapter={chapter} /></TutorialHost>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

let updateMe: ReturnType<typeof vi.spyOn>
const sentPrefs = (): UiPrefs[] => updateMe.mock.calls
  .map((c: unknown[]) => (c[0] as { ui_prefs?: UiPrefs }).ui_prefs)
  .filter(Boolean) as UiPrefs[]

beforeEach(() => {
  updateMe = vi.spyOn(api, 'updateMe').mockResolvedValue(profile())
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TutorialHost', () => {
  it('opens the tour for a new person at the first step, with Pause and no Skip', async () => {
    renderHost(profile())
    expect(await screen.findByRole('heading', { name: 'Welcome to ReferralFinderX' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Skip the tour' })).toBeNull()
  })

  it('saves the place on Pause into ui_prefs, sending the tour key alone so every other saved preference stays', async () => {
    renderHost(profile())
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(sentPrefs().some((p) => p.tour?.paused_at)).toBe(true))
    const last = sentPrefs().at(-1)!
    // The API merges ui_prefs key by key, so the
    // other saved preferences stay on the account without being resent.
    expect(Object.keys(last)).toEqual(['tour'])
    expect(last.tour).toMatchObject({ chapter: 'start' })
    expect(typeof last.tour?.paused_at).toBe('string')
  })

  it('comes back where it was paused at the next sign-in', async () => {
    renderHost(profile({
      tutorial_dismissed_at: '2026-09-20T00:00:00Z',
      ui_prefs: { tour: { chapter: 'help', paused_at: '2026-09-27T10:00:00Z' } },
    }))
    // Help and tickets' first step (its button isn't on this bare page, so
    // the step skips once its wait is up; its words show only once found).
    expect(await screen.findByText('Help and tickets. Step 1 of 3: Ask or report')).toBeInTheDocument()
  })

  it('comes back at the chapter an old saved id now maps to', async () => {
    renderHost(profile({
      role: 'owner', acting_role: 'owner',
      ui_prefs: { tour: { chapter: 'master', paused_at: '2026-09-27T10:00:00Z' } },
    }))
    // The dashboard opens on its period (What needs you, hands-on, comes second).
    expect(await screen.findByText(/^The dashboard\. Step 1 of \d: A longer view$/)).toBeInTheDocument()
  })

  it('stays closed for the rest of the sign-in it was paused in', async () => {
    renderHost(profile({ ui_prefs: { tour: { chapter: 'settings', paused_at: '2026-09-28T09:00:00Z' } } }))
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('never opens by itself once finished, and with no profile never at all', async () => {
    renderHost(profile({ ui_prefs: { tour: { finished_at: '2026-09-01T00:00:00Z' } } }))
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
    renderHost(null)
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('records the finish for good, in the tour key alone, with no old flag sent', async () => {
    renderHost(profile({ ui_prefs: { search_columns: ['fax'], tour: { chapter: 'finish' } } }))
    // The finish card: centered, nothing lit, Finish in place of Next.
    expect(await screen.findByRole('heading', { name: 'You have seen it all' })).toBeInTheDocument()
    const finish = await screen.findByRole('button', { name: 'Finish' }, { timeout: 4000 })
    fireEvent.click(finish)
    await waitFor(() => expect(sentPrefs().some((p) => p.tour?.finished_at)).toBe(true))
    const done = sentPrefs().find((p) => p.tour?.finished_at)!
    // The tour key alone; the saved columns stay on the account (key-by-key merge).
    expect(Object.keys(done)).toEqual(['tour'])
    expect(done.tour).toMatchObject({ chapter: null, paused_at: null })
    // The tour sends nothing but its own place.
    expect(updateMe).not.toHaveBeenCalledWith({ tutorial_dismissed: true })
  })

  it('replays from a chosen chapter, and a finished person’s replay saves nothing', async () => {
    renderHost(profile({ ui_prefs: { tour: { finished_at: '2026-09-01T00:00:00Z' } } }), 'saved')
    // The chapter order; the finish card is no place to start a replay from.
    expect(screen.getByTestId('chapters')).toHaveTextContent(/^start,search,record,groups,results,saved,help,settings$/)
    fireEvent.click(screen.getByRole('button', { name: 'replay' }))
    expect(await screen.findByText('Saved searches. Step 1 of 2: Save this search')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(updateMe).not.toHaveBeenCalled()
  })
})
