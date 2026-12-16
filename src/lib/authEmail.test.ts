import { describe, it, expect, vi } from 'vitest'
import { resolveAuthEmail } from './authEmail'

describe('resolveAuthEmail', () => {
  it('appends the clinic synthetic domain to a bare username', () => {
    expect(resolveAuthEmail('A.Master')).toBe('a.master@users.referralfinderx.internal')
  })

  it('lower-cases and trims a real email unchanged otherwise', () => {
    expect(resolveAuthEmail('  A.Master@Example.org  ')).toBe('a.master@example.org')
  })

  it('uses VITE_AUTH_EMAIL_DOMAIN when a deployment sets one', async () => {
    vi.stubEnv('VITE_AUTH_EMAIL_DOMAIN', 'users.example.internal')
    vi.resetModules()
    try {
      const fresh = await import('./authEmail')
      expect(fresh.resolveAuthEmail('A.Master')).toBe('a.master@users.example.internal')
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })

})
