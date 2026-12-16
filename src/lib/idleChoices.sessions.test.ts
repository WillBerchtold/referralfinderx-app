import { describe, expect, it } from 'vitest'
import { IDLE_TIMEOUT_CHOICES, IDLE_TIMEOUT_LABELS } from './themes'
import { DEFAULT_SETTINGS, migrateStoredSettings } from './settingsStorage'

// A clinic sign-in ends after 60 minutes untouched, so "never" is gone. The longest
// choice and the default are both 60 minutes; the shorter choices stay.

describe('the idle sign-out choices', () => {
  it('have no "never", and 60 minutes is the longest', () => {
    expect([...IDLE_TIMEOUT_CHOICES]).toEqual([15, 30, 60])
    expect(IDLE_TIMEOUT_CHOICES).not.toContain(0)
    expect(Math.max(...IDLE_TIMEOUT_CHOICES)).toBe(60)
  })

  it('label every choice, and no label says never', () => {
    for (const m of IDLE_TIMEOUT_CHOICES) expect(IDLE_TIMEOUT_LABELS[m]).toBeTruthy()
    expect(Object.keys(IDLE_TIMEOUT_LABELS).map(Number).sort((a, b) => a - b)).toEqual([15, 30, 60])
    for (const label of Object.values(IDLE_TIMEOUT_LABELS)) expect(label).not.toMatch(/never/i)
  })

  it('default to 60 minutes', () => {
    expect(DEFAULT_SETTINGS.idleTimeoutMinutes).toBe(60)
  })

  it('read a stored "never" (0) from an older browser as 60', () => {
    expect(migrateStoredSettings({ idleTimeoutMinutes: 0 }).idleTimeoutMinutes).toBe(60)
  })

  it('read a stored 2 hours, now past the limit, as 60', () => {
    expect(migrateStoredSettings({ idleTimeoutMinutes: 120 }).idleTimeoutMinutes).toBe(60)
  })

  it('keep a shorter stored choice', () => {
    expect(migrateStoredSettings({ idleTimeoutMinutes: 15 }).idleTimeoutMinutes).toBe(15)
    expect(migrateStoredSettings({ idleTimeoutMinutes: 30 }).idleTimeoutMinutes).toBe(30)
  })
})
