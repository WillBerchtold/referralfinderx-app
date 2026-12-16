import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTACT_EMAIL, resolveContactEmail } from './contactEmail'

describe('resolveContactEmail', () => {
  it('falls back to the placeholder when unset or blank', () => {
    expect(DEFAULT_CONTACT_EMAIL).toBe('hello@example.com')
    expect(resolveContactEmail(undefined)).toBe(DEFAULT_CONTACT_EMAIL)
    expect(resolveContactEmail('')).toBe(DEFAULT_CONTACT_EMAIL)
    expect(resolveContactEmail('   ')).toBe(DEFAULT_CONTACT_EMAIL)
  })

  it('uses the address a deployment sets, trimmed', () => {
    expect(resolveContactEmail('help@example.org')).toBe('help@example.org')
    expect(resolveContactEmail('  support+web@mail.example.org \n')).toBe('support+web@mail.example.org')
  })

  it('refuses anything but one plain address', () => {
    for (const bad of ['help', 'help@', '@clinic.example', 'help@clinic', 'a@b@example.org', 'help me@example.org',
      'help@example.org, other@example.org', '<help@example.org>', 'help@example.org"><script>', "o'neil@example.org",
      'help@example.org?subject=hi&body=x', 'help@clinic.']) {
      expect(() => resolveContactEmail(bad), bad).toThrow(/VITE_CONTACT_EMAIL/)
    }
  })
})
