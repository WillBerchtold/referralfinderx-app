import { afterEach, describe, expect, it } from 'vitest'
import {
  SESSION_IDLE,
  SESSION_MAX_AGE,
  SIGNED_OUT_REASON_KEY,
  SIGNED_OUT_SENTENCES,
  noteSignedOutReason,
  peekSignedOutReason,
  signedOutSentence,
} from './signedOutReason'

// A clinic sign-in ends after 60 minutes untouched or after 12 hours however busy.
// The API refuses the next call 401 { code: 'session_idle' | 'session_max_age' }; the sign-in screen says which.

afterEach(() => window.sessionStorage.clear())

describe('the session-limit reasons', () => {
  it('use the codes session_idle and session_max_age', () => {
    expect(SESSION_IDLE).toBe('session_idle')
    expect(SESSION_MAX_AGE).toBe('session_max_age')
  })

  it('say each limit in one plain sentence', () => {
    expect(SIGNED_OUT_SENTENCES.session_idle).toBe('You were signed out after 60 minutes without activity.')
    expect(SIGNED_OUT_SENTENCES.session_max_age).toBe('You were signed out after 12 hours. Please sign in again.')
  })

  it.each([
    ['session_idle', 'You were signed out after 60 minutes without activity.'],
    ['session_max_age', 'You were signed out after 12 hours. Please sign in again.'],
  ])('keeps a 401 %s for the sign-in screen, in this tab only', (code, sentence) => {
    expect(signedOutSentence(401, { code })).toBe(sentence)
    expect(noteSignedOutReason(401, { code })).toBe(true)
    expect(window.sessionStorage.getItem(SIGNED_OUT_REASON_KEY)).toBe(code)
    expect(window.localStorage.getItem(SIGNED_OUT_REASON_KEY)).toBeNull()
    expect(document.cookie).toBe('')
    expect(peekSignedOutReason()).toBe(sentence)
  })

  it('ignores the same codes on any other status', () => {
    expect(noteSignedOutReason(403, { code: 'session_idle' })).toBe(false)
    expect(noteSignedOutReason(400, { code: 'session_max_age' })).toBe(false)
    expect(peekSignedOutReason()).toBeNull()
  })

  it('still reads the older device reasons as before', () => {
    window.sessionStorage.setItem(SIGNED_OUT_REASON_KEY, 'phone')
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES.phone)
    window.sessionStorage.setItem(SIGNED_OUT_REASON_KEY, 'something else')
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES.computer)
  })
})
