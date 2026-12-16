import { afterEach, describe, expect, it } from 'vitest'
import { SAMPLE_OPENING, initialRoute } from './sampleOpening'

afterEach(() => window.history.replaceState(null, '', '/'))

describe('where the served sample opens', () => {
  it('opens the search in Milwaukee, the town the sample map covers, when the address names no page', () => {
    window.history.replaceState(null, '', '/ui-shell')
    expect(initialRoute()).toBe(SAMPLE_OPENING)
    expect(SAMPLE_OPENING).toBe('/?locations=town%3A5507953000')
  })

  it('keeps a page the address names', () => {
    window.history.replaceState(null, '', '/ui-shell#/tickets')
    expect(initialRoute()).toBe('/tickets')
  })

  it('leaves a test that renders the fixture elsewhere on the plain search', () => {
    window.history.replaceState(null, '', '/')
    expect(initialRoute()).toBe('/')
  })
})
