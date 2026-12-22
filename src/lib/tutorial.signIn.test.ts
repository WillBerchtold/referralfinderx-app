import { afterEach, expect, it, vi } from 'vitest'

/** The settings part of the tour names a password only where this app keeps one. */

afterEach(() => { vi.doUnmock('../auth/signInKind'); vi.resetModules() })

async function openSettings(organization: boolean) {
  vi.resetModules()
  vi.doMock('../auth/signInKind', () => ({ USES_SETUP_LINKS: organization }))
  const { CHAPTERS } = await import('./tutorial')
  return CHAPTERS.find((c) => c.id === 'settings')!.steps.find((s) => s.key === 'open-settings')!.body
}

it('says where the password is changed, or leaves it out where the organization signs people in', async () => {
  expect(await openSettings(false)).toContain('your account, password and two-step sign-in.')
  const body = await openSettings(true)
  expect(body).toContain('the look, text size and your account.')
  expect(body).not.toMatch(/password|two-step/)
})
