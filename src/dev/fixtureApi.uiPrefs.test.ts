import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi } from './fixtureApi'

// The app sends only the preference keys it changed, so the dev fixture
// merges `ui_prefs` key by key, as the API does:
// an omitted key stays, an explicit null clears its key, `ui_prefs: null`
// clears the object. Without the merge, /ui-shell would drop every other
// saved preference on the first toggle.

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

async function run<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return p
}

describe('the fixture: PATCH /me ui_prefs merges key by key', () => {
  it('a save of one key keeps the others; null clears one key; ui_prefs: null clears all', async () => {
    await run(fixtureApi.updateMe!({ ui_prefs: { search_layout: 'list', search_group_by: 'practice' } }))
    const one = await run(fixtureApi.updateMe!({ ui_prefs: { show_how_do_i: false } }))
    expect(one.ui_prefs).toMatchObject({ search_layout: 'list', search_group_by: 'practice', show_how_do_i: false })

    const back = await run(fixtureApi.updateMe!({ ui_prefs: { show_how_do_i: true } }))
    expect(back.ui_prefs).toMatchObject({ search_layout: 'list', search_group_by: 'practice', show_how_do_i: true })

    const cleared = await run(fixtureApi.updateMe!({ ui_prefs: { search_layout: null } as never }))
    expect(cleared.ui_prefs).not.toHaveProperty('search_layout')
    expect(cleared.ui_prefs).toMatchObject({ search_group_by: 'practice', show_how_do_i: true })

    const me = await run(fixtureApi.me!())
    expect(me.ui_prefs).toMatchObject({ search_group_by: 'practice', show_how_do_i: true })

    const none = await run(fixtureApi.updateMe!({ ui_prefs: null }))
    expect(none.ui_prefs).toBeNull()
    // Leave the shared fixture profile as it started.
    await run(fixtureApi.updateMe!({ ui_prefs: {} }))
  })
})
