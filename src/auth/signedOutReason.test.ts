import { afterEach, describe, expect, it } from 'vitest'
import {
  SIGNED_OUT_REASON_KEY,
  SIGNED_OUT_SENTENCES,
  noteSignedOutReason,
  peekSignedOutReason,
  forgetSignedOutReason,
} from './signedOutReason'

// The API refuses an ended session 401 {code: signed_in_elsewhere, device}; the
// app keeps the reason in this tab's sessionStorage only (no cookie, nothing kept past the tab) until the sign-in
// screen has shown it.

afterEach(() => window.sessionStorage.clear())

describe('the signed-out reason', () => {
  it('says computer or phone in one plain sentence', () => {
    expect(SIGNED_OUT_SENTENCES.computer).toBe('You were signed out because this account signed in on another computer or browser.')
    expect(SIGNED_OUT_SENTENCES.phone).toBe('You were signed out because this account signed in on another phone.')
  })

  it('is kept from a 401 signed_in_elsewhere, in sessionStorage only', () => {
    expect(noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: 'phone' })).toBe(true)
    expect(window.sessionStorage.getItem(SIGNED_OUT_REASON_KEY)).toBe('phone')
    expect(window.localStorage.getItem(SIGNED_OUT_REASON_KEY)).toBeNull()
    expect(document.cookie).toBe('')
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES.phone)
    forgetSignedOutReason()
    expect(peekSignedOutReason()).toBeNull()
  })

  it('treats an unknown device as a computer, and ignores everything else', () => {
    expect(noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: '<b>x</b>' })).toBe(true)
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES.computer)
    window.sessionStorage.clear()
    expect(noteSignedOutReason(401, 'Invalid or expired token')).toBe(false)
    expect(noteSignedOutReason(403, { code: 'signed_in_elsewhere', device: 'phone' })).toBe(false)
    expect(peekSignedOutReason()).toBeNull()
  })

  it('never throws when storage is blocked', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'sessionStorage')!
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get: () => { throw new Error('blocked') } })
    try {
      expect(noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: 'phone' })).toBe(true)
      expect(peekSignedOutReason()).toBeNull()
      expect(() => forgetSignedOutReason()).not.toThrow()
    } finally {
      Object.defineProperty(window, 'sessionStorage', real)
    }
  })
})
