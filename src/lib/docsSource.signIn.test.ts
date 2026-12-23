import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOCS_MANIFEST } from './docsSource'

/** The guides as each build shows them: VITE_AUTH_PROVIDER decides, as it does for the sign-in itself. */

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

/** Every guide's words, by id, in a build made with this VITE_AUTH_PROVIDER. */
async function guides(provider: string): Promise<Record<string, string>> {
  vi.resetModules()
  vi.stubEnv('VITE_AUTH_PROVIDER', provider)
  const { DOCS_BODIES } = await import('./docsSource')
  const words = (part: unknown): string => {
    if (typeof part === 'string') return part
    if (Array.isArray(part)) return part.map(words).join('')
    if (!part || typeof part !== 'object') return ''
    const { kind, title, term, text, body, items } = part as Record<string, unknown>
    // A run inside a sentence, or a block or a term with its parts.
    return kind ? words(text) : [title, term, text, body, items].map(words).filter(Boolean).join(' ') + '\n'
  }
  return Object.fromEntries(Object.entries(DOCS_BODIES).map(([id, body]) => [id, words(body.blocks)]))
}

/** What only a build with passwords has on its screens. */
const PASSWORD_ONLY = /current password|temporary password|new password|reset password|change password|forgot(ten)? password\?|email me a reset link|set up two-step|reset two-step|authenticator app|wrong (two-step )?code|enter your code/i

describe('the guides follow the sign-in the build carries', () => {
  it('are listed with a line that is true for both kinds of clinic', () => {
    const signingIn = DOCS_MANIFEST.entries.find((entry) => entry.id === 'signing-in')
    expect(signingIn?.answers).toBe('Signing in, what to do when you cannot, and the automatic sign-out.')
  })

  it('explain no password screen where the clinic signs in with its own accounts, and say who to ask instead', async () => {
    const shown = await guides('oidc')
    const wrong = Object.entries(shown).filter(([, text]) => PASSWORD_ONLY.test(text)).map(([id]) => id)
    expect(wrong).toEqual([])
    expect(shown['signing-in']).toContain('Your clinic signs in with your organization’s account')
    expect(shown['signing-in']).toContain('After 60 minutes with no clicks or typing')
    expect(shown.settings).toContain('your password and two-step sign-in are set there, not in this app')
    expect(shown['security-overview']).toContain('Ask your organization’s IT team')
    expect(shown['master-people']).toContain('New setup link by')
    expect(shown.messages).toContain('Messages on the sign-in screens are on the page about signing in.')
    expect(shown.messages).not.toContain('wrong code')
  })

  it('keep the password words, and none of the other sign-in’s, where the app keeps the passwords', async () => {
    const shown = await guides('supabase')
    expect(shown['signing-in']).toContain('Forgot your password?')
    expect(shown['signing-in']).toContain('Wrong two-step code')
    expect(shown.settings).toContain('To change your password, type the Current password')
    expect(shown['security-overview']).toContain('Email me a reset link')
    expect(shown['master-people']).toContain('Temporary password, Setup link or Emailed invite')
    expect(shown.messages).toContain('A wrong current password')
    expect(shown.messages).toContain('Messages on the sign-in screens, such as a wrong code or too many tries, are on the page about signing in.')
    expect(shown.messages.match(/Messages on the sign-in screens/g)).toHaveLength(1)
    for (const id of ['settings', 'security-overview', 'master-people']) expect(shown[id], id).not.toMatch(/organization’s/)
  })
})
