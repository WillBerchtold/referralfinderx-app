import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser, Role } from '../lib/types'

/**
 * Only a signed-in person whose organization has the map switch on (`map_view`
 * on `/me`) and whose role may read the directory sees the map; a basemap is
 * drawn only with a tile address and WebGL.
 */

const webgl = vi.hoisted(() => ({ ok: true }))
vi.mock('./webgl', () => ({ webglSupported: () => webgl.ok }))

import { mapAllowed, mapDrawable } from './access'

const person = (over: Partial<CurrentUser> = {}): CurrentUser => ({
  id: 'acct-1', username: 'morgan', email: null, display_name: 'Morgan Ellery', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  map_view: true,
  ...over,
} as CurrentUser)

afterEach(() => {
  vi.unstubAllEnvs()
  webgl.ok = true
})

describe('mapAllowed', () => {
  it.each(['lite', 'staff', 'steward', 'owner'] as Role[])('shows the map to a %s whose organization has it on', (role) => {
    expect(mapAllowed(person({ role }))).toBe(true)
  })

  it('reads the acting role when the server sends one', () => {
    expect(mapAllowed(person({ role: 'owner', acting_role: 'lite' }))).toBe(true)
    expect(mapAllowed(person({ role: 'owner', acting_role: 'nobody' as Role }))).toBe(false)
  })

  it('never shows it when the organization’s switch is off or absent (an API without the map)', () => {
    expect(mapAllowed(person({ map_view: false }))).toBe(false)
    const { map_view: _dropped, ...older } = person()
    void _dropped
    expect(mapAllowed(older as CurrentUser)).toBe(false)
  })

  it('never shows it without a signed-in profile', () => {
    expect(mapAllowed(null)).toBe(false)
    expect(mapAllowed(undefined)).toBe(false)
  })

  it('never shows it to a role the directory does not know', () => {
    expect(mapAllowed(person({ role: 'operator' as Role }))).toBe(false)
  })
})

describe('mapDrawable', () => {
  it('needs a tile address and WebGL', () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '/map/sample.pmtiles')
    expect(mapDrawable()).toBe(true)
    webgl.ok = false
    expect(mapDrawable()).toBe(false)
    webgl.ok = true
    vi.stubEnv('VITE_MAP_TILES_URL', '  ')
    expect(mapDrawable()).toBe(false)
  })
})
