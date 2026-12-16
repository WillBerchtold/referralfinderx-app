import { describe, it, expect } from 'vitest'
import { DEFAULT_AUTH_EMAIL_DOMAIN, resolveAuthEmailDomain } from './authEmailDomain'

describe('resolveAuthEmailDomain (VITE_AUTH_EMAIL_DOMAIN)', () => {
  it('is the reserved .internal default when unset or blank', () => {
    expect(DEFAULT_AUTH_EMAIL_DOMAIN.endsWith('.internal')).toBe(true)
    expect(resolveAuthEmailDomain(undefined)).toBe(DEFAULT_AUTH_EMAIL_DOMAIN)
    expect(resolveAuthEmailDomain('   ')).toBe(DEFAULT_AUTH_EMAIL_DOMAIN)
  })

  it('takes a plain domain, trimmed and lowercased', () => {
    expect(resolveAuthEmailDomain(' Users.Example.Internal ')).toBe('users.example.internal')
  })

  it('refuses anything but a plain domain, naming the setting', () => {
    for (const bad of ['example', 'users example.internal', 'a@b.internal', '-x.internal', 'x..internal', 'https://x.internal', '<b>.internal']) {
      expect(() => resolveAuthEmailDomain(bad), bad).toThrow(/VITE_AUTH_EMAIL_DOMAIN/)
    }
  })
})
