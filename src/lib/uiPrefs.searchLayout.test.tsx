import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import { resetPrefQueueForTests, useSearchLayoutPref } from './uiPrefs'

/**
 * The search results layout lives on
 * the account in `ui_prefs.search_layout`. Cards unless the account chose
 * List; an absent or unknown stored value reads as Cards and is never
 * written back.
 */

const updateMe = vi.fn()
vi.mock('./api', () => ({ api: { updateMe: (...a: unknown[]) => updateMe(...a) } }))

const refreshProfile = vi.fn()
const toast = vi.fn()
let profile: { ui_prefs: Record<string, unknown> } | null = { ui_prefs: {} }
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile, refreshProfile }),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
  profile = { ui_prefs: {} }
  resetPrefQueueForTests()
})

describe('useSearchLayoutPref', () => {
  it('reads an absent search_layout as cards and writes nothing', () => {
    profile = { ui_prefs: {} }
    const { result } = renderHook(() => useSearchLayoutPref())
    expect(result.current.layout).toBe('cards')
    act(() => result.current.setLayout('cards'))
    expect(updateMe).not.toHaveBeenCalled()
  })

  it('reads an unknown search_layout as cards and writes nothing', () => {
    profile = { ui_prefs: { search_layout: 'masonry' } }
    const { result } = renderHook(() => useSearchLayoutPref())
    expect(result.current.layout).toBe('cards')
    expect(updateMe).not.toHaveBeenCalled()
  })

  it('reads list', () => {
    profile = { ui_prefs: { search_layout: 'list' } }
    const { result } = renderHook(() => useSearchLayoutPref())
    expect(result.current.layout).toBe('list')
    expect(updateMe).not.toHaveBeenCalled()
  })

  it("setLayout('list') saves search_layout=list alone; the account's other keys stay on the server, unsent", async () => {
    updateMe.mockResolvedValue({})
    profile = { ui_prefs: { search_group_by: 'practice' } }
    const { result } = renderHook(() => useSearchLayoutPref())
    await act(async () => {
      result.current.setLayout('list')
    })
    expect(result.current.layout).toBe('list')
    // The API merges ui_prefs key by key, so only the changed key is sent.
    expect(updateMe).toHaveBeenCalledWith({ ui_prefs: { search_layout: 'list' } })
  })

  it('a failed save rolls back to the last saved layout and says "Could not save your layout"', async () => {
    updateMe.mockRejectedValueOnce(new Error('boom'))
    const { result } = renderHook(() => useSearchLayoutPref())
    await act(async () => {
      result.current.setLayout('list')
    })
    expect(result.current.layout).toBe('cards')
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ intent: 'negative', title: 'Could not save your layout' }),
    )
  })

  it('a desk fallback of list reads an unchosen account as list, writes nothing, and saves a pick of cards', async () => {
    updateMe.mockResolvedValue({})
    profile = { ui_prefs: {} }
    const { result } = renderHook(() => useSearchLayoutPref('list'))
    expect(result.current.layout).toBe('list')
    act(() => result.current.setLayout('list'))
    expect(updateMe).not.toHaveBeenCalled()
    await act(async () => {
      result.current.setLayout('cards')
    })
    expect(result.current.layout).toBe('cards')
    expect(updateMe).toHaveBeenCalledWith({ ui_prefs: { search_layout: 'cards' } })
  })

  it('a stored choice wins over the fallback', () => {
    profile = { ui_prefs: { search_layout: 'cards' } }
    const { result } = renderHook(() => useSearchLayoutPref('list'))
    expect(result.current.layout).toBe('cards')
  })
})
