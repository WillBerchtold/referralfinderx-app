import { describe, it, expect } from 'vitest'
import {
  AUTH_ERROR_COPY,
  PASSWORD_ERROR_COPY,
  PASSWORD_FALLBACK,
  SIGN_IN_FALLBACK,
  authErrorCode,
  authErrorText,
  passwordErrorText,
} from './authErrors'
import { MIN_PASSWORD_LENGTH } from '../lib/password'

// The expected copy, one line per code.
const RULED: Record<string, string> = {
  invalid_credentials: "That email or username and password don't match. Check both and try again.",
  mfa_verification_failed: "That code didn't match. Codes change every 30 seconds, so enter the one showing now.",
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
  captcha_failed: "The security check didn't finish. Try again.",
}

/** A supabase-js AuthError's shape: a developer message and a stable code. */
const authError = (code: string | undefined, message = 'Developer text: raw GoTrue detail') =>
  Object.assign(new Error(message), { code, status: 400 })

describe('authErrorText maps by error.code', () => {
  it.each(Object.entries(RULED))('%s gets its ruled line', (code, line) => {
    expect(authErrorText(authError(code))).toBe(line)
    expect(AUTH_ERROR_COPY[code as keyof typeof AUTH_ERROR_COPY]).toBe(line)
  })

  it('falls back for an unknown code, no code, a string, null and undefined', () => {
    const fallback = 'Something went wrong signing in. Try again.'
    expect(SIGN_IN_FALLBACK).toBe(fallback)
    expect(authErrorText(authError('user_banned'))).toBe(fallback)
    expect(authErrorText(authError(undefined))).toBe(fallback)
    expect(authErrorText('invalid_credentials')).toBe(fallback)
    expect(authErrorText(null)).toBe(fallback)
    expect(authErrorText(undefined)).toBe(fallback)
    expect(authErrorText({ code: 42 })).toBe(fallback)
  })

  it('never returns the error message, even when it is the only text there is', () => {
    const secret = 'Invalid login credentials for user 1234'
    expect(authErrorText(authError(undefined, secret))).not.toContain(secret)
    expect(authErrorText(authError('invalid_credentials', secret))).not.toContain(secret)
  })

  it('does not treat an inherited property name as a code', () => {
    expect(authErrorText(authError('toString'))).toBe(SIGN_IN_FALLBACK)
    expect(authErrorText(authError('__proto__'))).toBe(SIGN_IN_FALLBACK)
  })

  it('takes the caller fallback for an unknown code but keeps a known line', () => {
    expect(authErrorText(authError('x'), 'Other.')).toBe('Other.')
    expect(authErrorText(authError('over_request_rate_limit'), 'Other.')).toBe(RULED.over_request_rate_limit)
  })

  it('authErrorCode reads only a non-empty string code', () => {
    expect(authErrorCode(authError('captcha_failed'))).toBe('captcha_failed')
    expect(authErrorCode(authError(''))).toBeUndefined()
    expect(authErrorCode(new Error('captcha_failed'))).toBeUndefined()
  })
})

describe('passwordErrorText', () => {
  it('same_password and weak_password get plain lines', () => {
    expect(passwordErrorText(authError('same_password'))).toBe(PASSWORD_ERROR_COPY.same_password)
    expect(passwordErrorText(Object.assign(authError('weak_password'), { reasons: ['length'] }))).toBe(
      `Too short — use at least ${MIN_PASSWORD_LENGTH} characters.`,
    )
    expect(passwordErrorText(authError('weak_password'))).toBe(PASSWORD_ERROR_COPY.weak_password)
  })

  it('a breached password is told so', () => {
    expect(passwordErrorText(Object.assign(authError('weak_password'), { reasons: ['pwned'] }))).toBe(
      PASSWORD_ERROR_COPY.weak_password_breached,
    )
  })

  it('shares the fixed lines and falls back to the password fallback, never the message', () => {
    expect(passwordErrorText(authError('over_request_rate_limit'))).toBe(RULED.over_request_rate_limit)
    const secret = 'Auth session missing!'
    expect(passwordErrorText(authError(undefined, secret))).toBe(PASSWORD_FALLBACK)
  })
})
