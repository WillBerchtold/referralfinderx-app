import { describe, expect, it } from 'vitest'
import { buttonLabelFor, settingsFrom, normalIssuer } from './settings'
import { safeReturnPath } from './returnPath'
import { checkIdToken } from './config'

const ENTRA = 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000001/v2.0'

describe('the build settings', () => {
  it('needs all three settings, and https (http only for localhost)', () => {
    expect(() => settingsFrom({ VITE_OIDC_ISSUER: ENTRA, VITE_OIDC_CLIENT_ID: 'c' })).toThrow(/VITE_OIDC_SCOPE/)
    expect(() => settingsFrom({ VITE_OIDC_ISSUER: 'http://idp.example.test', VITE_OIDC_CLIENT_ID: 'c', VITE_OIDC_SCOPE: 's' })).toThrow(/https/)
    expect(settingsFrom({ VITE_OIDC_ISSUER: 'http://localhost:9400', VITE_OIDC_CLIENT_ID: 'c', VITE_OIDC_SCOPE: 's' }).issuer).toBe('http://localhost:9400')
  })

  it('names the button "Sign in with Microsoft" for Entra, otherwise its own setting or a plain line', () => {
    expect(buttonLabelFor(ENTRA)).toBe('Sign in with Microsoft')
    expect(buttonLabelFor('https://idp.example.test')).toBe('Sign in with your organization')
    expect(buttonLabelFor('https://idp.example.test', 'Sign in with Eastside ID')).toBe('Sign in with Eastside ID')
  })
})

describe('where a sign-in returns to', () => {
  it('stays on this site', () => {
    for (const bad of ['https://evil.example.test/', '//evil.example.test', '/\\evil.example.test', 'javascript:alert(1)', '', 'relative', '/a\nb']) {
      expect(safeReturnPath(bad)).toBe('/')
    }
    expect(safeReturnPath('/tickets?ask=1')).toBe('/tickets?ask=1')
    expect(safeReturnPath(42)).toBe('/')
  })
})

describe("the ID token's issuer and client", () => {
  const s = { issuer: ENTRA, clientId: 'rfx-web', apiScope: 's', buttonLabel: '' }
  it('must be this build\'s', () => {
    expect(() => checkIdToken({ iss: ENTRA, aud: 'rfx-web' }, s)).not.toThrow()
    expect(() => checkIdToken({ iss: ENTRA, aud: ['x', 'rfx-web'] }, s)).not.toThrow()
    expect(() => checkIdToken({ iss: `${ENTRA}/`, aud: 'rfx-web' }, s)).toThrow()
    expect(() => checkIdToken({ iss: ENTRA, aud: 'graph' }, s)).toThrow()
  })
})

describe('a Microsoft issuer pasted with the tenant id in capitals', () => {
  it('is written in small letters, as Microsoft writes it in every token', () => {
    const s = settingsFrom({
      VITE_OIDC_ISSUER: 'https://login.microsoftonline.com/11111111-2222-4333-8444-55555555ABCD/v2.0/',
      VITE_OIDC_CLIENT_ID: 'web', VITE_OIDC_SCOPE: 'api://api/access_as_user',
    })
    expect(s.issuer).toBe('https://login.microsoftonline.com/11111111-2222-4333-8444-55555555abcd/v2.0')
    expect(normalIssuer('https://id.example.test/Realms/Clinic')).toBe('https://id.example.test/Realms/Clinic')
  })
})
