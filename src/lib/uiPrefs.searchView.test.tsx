import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import { useSearchGroupPref, useSearchViewPref } from './uiPrefs'

/**
 * The view control is stored in the same preference,
 * `ui_prefs.search_group_by`, which also takes the value `organization`.
 * `useSearchGroupPref` keeps working beside `useSearchViewPref()`; accounts that never chose still see Offices.
 */

const updateMe = vi.fn()
vi.mock('./api', () => ({ api: { updateMe: (...a: unknown[]) => updateMe(...a) } }))

const refreshProfile = vi.fn()
let profile: { ui_prefs: Record<string, unknown> } | null = { ui_prefs: {} }
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile, refreshProfile }),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
  profile = { ui_prefs: {} }
})

describe('useSearchViewPref', () => {
  it.each([
    [undefined, 'office'],
    ['none', 'office'],
    ['practice', 'practice'],
    ['organization', 'organization'],
    ['something-else', 'office'],
  ])('reads search_group_by=%s as the %s view', (stored, view) => {
    profile = { ui_prefs: stored === undefined ? {} : { search_group_by: stored } }
    const { result } = renderHook(() => useSearchViewPref())
    expect(result.current.view).toBe(view)
  })

  it('persists search_group_by=organization', async () => {
    updateMe.mockResolvedValue({})
    const { result } = renderHook(() => useSearchViewPref())
    await act(async () => {
      result.current.setView('organization')
    })
    expect(result.current.view).toBe('organization')
    expect(updateMe).toHaveBeenCalledWith({ ui_prefs: expect.objectContaining({ search_group_by: 'organization' }) })
  })

  it.each([
    ['practice', 'practice'],
    ['office', 'none'],
  ] as const)('writes the %s view as search_group_by=%s, the values old callers already read', async (view, stored) => {
    updateMe.mockResolvedValue({})
    profile = { ui_prefs: { search_group_by: 'organization' } }
    const { result } = renderHook(() => useSearchViewPref())
    await act(async () => {
      result.current.setView(view)
    })
    expect(updateMe).toHaveBeenLastCalledWith({ ui_prefs: expect.objectContaining({ search_group_by: stored }) })
  })
})

describe('useSearchGroupPref, for old callers', () => {
  it('still reads practice as grouped, and organization as not grouped', () => {
    profile = { ui_prefs: { search_group_by: 'practice' } }
    expect(renderHook(() => useSearchGroupPref()).result.current.grouped).toBe(true)
    cleanup()
    profile = { ui_prefs: { search_group_by: 'organization' } }
    expect(renderHook(() => useSearchGroupPref()).result.current.grouped).toBe(false)
  })
})
