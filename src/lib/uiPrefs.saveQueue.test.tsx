import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import type { ReactNode } from 'react'
import {
  PREF_SEND_TIMEOUT_MS,
  isRefreshOwedForTests,
  resetPrefQueueForTests,
  useAppearancePref,
  useSearchLayoutPref,
  useSearchViewPref,
} from './uiPrefs'
import { SettingsProvider } from './SettingsProvider'

/**
 * Every preference write goes through
 * one serialized save queue -- a single PATCH /me in flight, a change made
 * meanwhile waiting and then sending the keys still pending, an older send's
 * settle never undoing a newer change.
 *
 * A send carries only the keys still pending, never the rest of the
 * profile -- the API merges `ui_prefs` key by key, so a key saved earlier stays without being resent, and a
 * value this tab read earlier can never overwrite a newer one.
 */

const updateMe = vi.fn()
vi.mock('./api', () => ({ api: { updateMe: (...a: unknown[]) => updateMe(...a) } }))

const refreshProfile = vi.fn()
const toast = vi.fn()
let profile: { id?: string; ui_prefs: Record<string, unknown> } | null = { ui_prefs: {} }
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile, refreshProfile }),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))

function wrapper({ children }: { children: ReactNode }) {
  return <SettingsProvider>{children}</SettingsProvider>
}

/** updateMe bodies in call order. */
function bodies(): Record<string, unknown>[] {
  return updateMe.mock.calls.map((c) => (c[0] as { ui_prefs: Record<string, unknown> }).ui_prefs)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
  profile = { ui_prefs: {} }
  resetPrefQueueForTests()
})

function renderBoth() {
  return renderHook(
    () => ({ layout: useSearchLayoutPref(), view: useSearchViewPref() }),
    { wrapper },
  )
}

describe('the pref save queue', () => {
  it('the race: hold the first updateMe open, change the other key, resolve the first last -- both keys end in the account', async () => {
    const releases: Array<(v: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve)
        }),
    )
    const { result } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    expect(updateMe).toHaveBeenCalledTimes(1)
    act(() => result.current.view.setView('practice'))
    // The second change waits: still only one request in flight.
    expect(updateMe).toHaveBeenCalledTimes(1)

    await act(async () => {
      releases[0]({})
    })
    expect(updateMe).toHaveBeenCalledTimes(2)
    // Each send carries its own key; the API keeps the first while merging the second.
    expect(bodies()[0]).toEqual({ search_layout: 'list' })
    expect(bodies()[1]).toEqual({ search_group_by: 'practice' })

    await act(async () => {
      releases[1]({})
    })
    expect(result.current.layout.layout).toBe('list')
    expect(result.current.view.view).toBe('practice')
  })

  it('a third change while one save is out waits and goes as one save with the latest value', async () => {
    const releases: Array<(v: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve)
        }),
    )
    const { result } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    act(() => result.current.view.setView('organization'))
    expect(updateMe).toHaveBeenCalledTimes(1)

    await act(async () => {
      releases[0]({})
    })
    expect(updateMe).toHaveBeenCalledTimes(2)
    expect(bodies()[1]).toEqual({ search_group_by: 'organization' })

    await act(async () => {
      releases[1]({})
    })
    expect(result.current.view.view).toBe('organization')
  })

  it('a failed older save while a newer change waits rolls nothing back and shows no toast', async () => {
    const releases: Array<(v: unknown) => void> = []
    const rejecters: Array<(e: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          releases.push(resolve)
          rejecters.push(reject)
        }),
    )
    const { result } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    await act(async () => {
      rejecters[0](new Error('boom'))
    })

    // Ignored: nothing rolls back, no toast, and the queued change still sends.
    expect(result.current.layout.layout).toBe('list')
    expect(result.current.view.view).toBe('practice')
    expect(toast).not.toHaveBeenCalled()
    expect(updateMe).toHaveBeenCalledTimes(2)
    // The failed send's key was never saved, so it rides again with the new one.
    expect(bodies()[1]).toEqual({ search_layout: 'list', search_group_by: 'practice' })

    await act(async () => {
      releases[1]({})
    })
    expect(result.current.layout.layout).toBe('list')
    expect(result.current.view.view).toBe('practice')
  })

  it('the latest save failing rolls back only the writes it carried', async () => {
    updateMe.mockResolvedValue({})
    const { result } = renderBoth()

    await act(async () => {
      result.current.layout.setLayout('list')
    })
    expect(result.current.layout.layout).toBe('list')

    updateMe.mockRejectedValueOnce(new Error('boom'))
    await act(async () => {
      result.current.view.setView('practice')
    })
    // The failed write rolls back to the last saved view; the older saved
    // layout is untouched -- it was saved already and was not resent.
    expect(result.current.view.view).toBe('office')
    expect(result.current.layout.layout).toBe('list')
    expect(bodies()[1]).toEqual({ search_group_by: 'practice' })
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save your view' }))
  })

  it('refreshProfile runs once, after the last save, never after a superseded one', async () => {
    const releases: Array<(v: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve)
        }),
    )
    const { result } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    await act(async () => {
      releases[0]({})
    })
    // The older send succeeded but a newer one was already out: no refresh.
    expect(refreshProfile).not.toHaveBeenCalled()

    await act(async () => {
      releases[1]({})
    })
    expect(refreshProfile).toHaveBeenCalledTimes(1)
  })

  it('an unknown stored search_layout is never normalized by saving a different key', async () => {
    updateMe.mockResolvedValue({})
    profile = { ui_prefs: { search_layout: 'masonry', search_group_by: 'practice' } }
    const { result } = renderBoth()
    expect(result.current.layout.layout).toBe('cards')
    await act(async () => {
      result.current.view.setView('office')
    })
    expect(updateMe).toHaveBeenCalledTimes(1)
    // The server's unknown value is not sent at all, so it stays untouched.
    expect(bodies()[0]).toEqual({ search_group_by: 'none' })
    expect(result.current.layout.layout).toBe('cards')
    expect(updateMe).toHaveBeenCalledTimes(1)
  })

  it('a profile that lands while a key is in flight does not flip that key back', async () => {
    const releases: Array<(v: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve)
        }),
    )
    const { result, rerender } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    // A fresh profile lands (no layout saved yet) before the save settles.
    profile = { ui_prefs: {} }
    rerender()
    expect(result.current.layout.layout).toBe('list')

    await act(async () => {
      releases[0]({})
    })
    expect(result.current.layout.layout).toBe('list')
    expect(bodies()[0]).toEqual({ search_layout: 'list' })
  })

  it('the appearance writer goes through the same queue (one request at a time)', async () => {
    const releases: Array<(v: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve)
        }),
    )
    const { result } = renderHook(() => ({ app: useAppearancePref(), layout: useSearchLayoutPref() }), { wrapper })
    const other = result.current.app.value === 'light' ? 'dark' : 'light'

    act(() => result.current.app.set(other))
    expect(updateMe).toHaveBeenCalledTimes(1)
    act(() => result.current.layout.setLayout('list'))
    // The layout change waits behind the appearance save.
    expect(updateMe).toHaveBeenCalledTimes(1)

    await act(async () => {
      releases[0]({})
    })
    expect(updateMe).toHaveBeenCalledTimes(2)
    expect(bodies()[0]).toEqual({ appearance: other })
    expect(bodies()[1]).toEqual({ search_layout: 'list' })

    await act(async () => {
      releases[1]({})
    })
    expect(result.current.app.value).toBe(other)
    expect(result.current.layout.layout).toBe('list')
  })

  it('a save never resends a value this tab read earlier (tour progress saved on another computer stays)', async () => {
    updateMe.mockResolvedValue({})
    // This tab read the account with an old tour place and a column pick.
    profile = { id: 'A', ui_prefs: { tour: { chapter: 'search', paused_at: null }, search_columns: ['phone'] } }
    const { result } = renderBoth()
    await act(async () => {
      result.current.layout.setLayout('list')
    })
    await act(async () => {
      result.current.view.setView('practice')
    })
    // Neither save carries the tour or the columns, so a newer tour place saved
    // from another computer in the meantime is never overwritten.
    expect(bodies()).toEqual([{ search_layout: 'list' }, { search_group_by: 'practice' }])
  })
})

/**
 * Reverse paths: a superseded success whose refresh was skipped must still
 * reach the profile (refresh owed); appearance rollbacks run newest-first;
 * a hung PATCH fails through the normal error path after a timeout; module
 * state is tied to the account id.
 */
describe('reverse paths', () => {
  function renderAll() {
    return renderHook(
      () => ({ layout: useSearchLayoutPref(), view: useSearchViewPref(), app: useAppearancePref() }),
      { wrapper },
    )
  }

  function pendingSends() {
    const releases: Array<(v: unknown) => void> = []
    const rejecters: Array<(e: unknown) => void> = []
    updateMe.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          releases.push(resolve)
          rejecters.push(reject)
        }),
    )
    return { releases, rejecters }
  }

  it('(c) A succeeds while B waits, B fails: A is kept, B rolls back, the owed refresh runs', async () => {
    const { releases, rejecters } = pendingSends()
    const { result } = renderAll()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    await act(async () => {
      releases[0]({})
    })
    // Superseded success: no refresh yet, but the second send went out.
    expect(refreshProfile).not.toHaveBeenCalled()
    expect(isRefreshOwedForTests()).toBe(true)
    expect(updateMe).toHaveBeenCalledTimes(2)

    await act(async () => {
      rejecters[1](new Error('boom'))
    })
    // A kept, B back to the last confirmed value, one toast, and the refresh
    // the superseded success owed finally runs.
    expect(result.current.layout.layout).toBe('list')
    expect(result.current.view.view).toBe('office')
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save your view' }))
    expect(refreshProfile).toHaveBeenCalledTimes(1)
    expect(isRefreshOwedForTests()).toBe(false)
  })

  it('cross-key: superseded success, terminal failure, remount, third write -- the PATCH never sends a stale A', async () => {
    const { releases, rejecters } = pendingSends()
    const { result, unmount } = renderAll()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    await act(async () => {
      releases[0]({})
    })
    await act(async () => {
      rejecters[1](new Error('boom'))
    })
    expect(refreshProfile).toHaveBeenCalledTimes(1)

    // The profile never refreshed with A on it, and the hook remounts with
    // the same stale profile object: the next write carries only its own key,
    // so the stale profile's layout (none) is never sent over A on the server.
    unmount()
    const remounted = renderAll()
    const other = remounted.result.current.app.value === 'light' ? 'dark' : 'light'
    await act(async () => {
      remounted.result.current.app.set(other)
    })
    expect(updateMe).toHaveBeenCalledTimes(3)
    expect(bodies()[2]).toEqual({ appearance: other })
  })

  it("(b) same key twice, first OK, second fails: back to the first value, and a later write keeps it", async () => {
    const { releases, rejecters } = pendingSends()
    const { result, unmount } = renderAll()

    act(() => result.current.view.setView('practice'))
    act(() => result.current.view.setView('organization'))
    await act(async () => {
      releases[0]({})
    })
    await act(async () => {
      rejecters[1](new Error('boom'))
    })
    // The failed second write rolls back to the first write's saved value.
    expect(result.current.view.view).toBe('practice')
    expect(refreshProfile).toHaveBeenCalledTimes(1)

    unmount()
    const remounted = renderAll()
    await act(async () => {
      remounted.result.current.layout.setLayout('list')
    })
    expect(updateMe).toHaveBeenCalledTimes(3)
    // Only the new key: the failed 'organization' is never resent, and the
    // saved 'practice' stays on the server untouched.
    expect(bodies()[2]).toEqual({ search_layout: 'list' })
  })

  it('(a) both sends fail: both keys roll back, one toast per title', async () => {
    const { rejecters } = pendingSends()
    const { result } = renderBoth()

    act(() => result.current.layout.setLayout('list'))
    act(() => result.current.view.setView('practice'))
    await act(async () => {
      rejecters[0](new Error('first'))
    })
    // Older failure with a newer change waiting: ignored, second send goes out.
    expect(result.current.layout.layout).toBe('list')
    expect(result.current.view.view).toBe('practice')
    expect(toast).not.toHaveBeenCalled()
    expect(updateMe).toHaveBeenCalledTimes(2)

    await act(async () => {
      rejecters[1](new Error('second'))
    })
    expect(result.current.layout.layout).toBe('cards')
    expect(result.current.view.view).toBe('office')
    expect(toast).toHaveBeenCalledTimes(2)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save your layout' }))
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save your view' }))
  })

  it('appearance same-key double failure: the mirror ends on the last confirmed value', async () => {
    const { rejecters } = pendingSends()
    const { result } = renderHook(() => ({ app: useAppearancePref() }), { wrapper })
    const confirmed = result.current.app.value
    const first = confirmed === 'light' ? 'dark' : 'light'
    const second = first === 'dark' ? 'system' : 'dark'
    expect(second).not.toBe(first)

    act(() => result.current.app.set(first))
    expect(updateMe).toHaveBeenCalledTimes(1)
    act(() => result.current.app.set(second))
    expect(updateMe).toHaveBeenCalledTimes(1)

    await act(async () => {
      rejecters[0](new Error('first'))
    })
    // Older failure with a newer change waiting: the mirror keeps the newest choice.
    expect(result.current.app.value).toBe(second)
    expect(updateMe).toHaveBeenCalledTimes(2)

    await act(async () => {
      rejecters[1](new Error('second'))
    })
    // Newest-first rollback: the mirror ends on the last confirmed value.
    expect(result.current.app.value).toBe(confirmed)
    expect(toast).toHaveBeenCalledTimes(1)
  })

  it('a hung PATCH fails through the normal error path after the send timeout; a late response is ignored', async () => {
    vi.useFakeTimers()
    try {
      let lateResolve: ((v: unknown) => void) | null = null
      updateMe.mockImplementation(
        () =>
          new Promise((resolve) => {
            lateResolve = resolve
          }),
      )
      const { result } = renderBoth()

      act(() => result.current.layout.setLayout('list'))
      expect(updateMe).toHaveBeenCalledTimes(1)

      await act(async () => {
        vi.advanceTimersByTime(PREF_SEND_TIMEOUT_MS)
      })
      // Normal error path: rollback + toast + the owed refresh.
      expect(result.current.layout.layout).toBe('cards')
      expect(toast).toHaveBeenCalledTimes(1)
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save your layout' }))
      expect(refreshProfile).toHaveBeenCalledTimes(1)
      expect(updateMe).toHaveBeenCalledTimes(1)

      // The real response arrives late: ignored, nothing further happens.
      await act(async () => {
        lateResolve?.({})
      })
      expect(toast).toHaveBeenCalledTimes(1)
      expect(refreshProfile).toHaveBeenCalledTimes(1)
      expect(updateMe).toHaveBeenCalledTimes(1)
      expect(result.current.layout.layout).toBe('cards')
    } finally {
      vi.useRealTimers()
    }
  })

  it("an account change drops the old queue: X's queued write is never sent, Y builds on Y's prefs", async () => {
    const { releases } = pendingSends()
    profile = { id: 'X', ui_prefs: { search_layout: 'list' } }
    const { result, rerender } = renderBoth()

    act(() => result.current.view.setView('practice'))
    expect(updateMe).toHaveBeenCalledTimes(1)
    act(() => result.current.view.setView('organization'))
    expect(updateMe).toHaveBeenCalledTimes(1)
    expect(bodies()[0]).toEqual({ search_group_by: 'practice' })

    // A different person signs in while X's PATCH is still out.
    profile = { id: 'Y', ui_prefs: { search_group_by: 'none' } }
    rerender()

    // X's old settle is a no-op: no rollback, no toast, and the queued X
    // write is never sent under the new account.
    await act(async () => {
      releases[0]({})
    })
    expect(toast).not.toHaveBeenCalled()
    expect(refreshProfile).not.toHaveBeenCalled()
    expect(updateMe).toHaveBeenCalledTimes(1)

    // Y's first write carries Y's own change only: nothing of X's queue.
    await act(async () => {
      result.current.layout.setLayout('list')
    })
    expect(updateMe).toHaveBeenCalledTimes(2)
    expect(bodies()[1]).toEqual({ search_layout: 'list' })
    expect(result.current.view.view).toBe('office')
  })
})
