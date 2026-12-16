import { describe, it, expect } from 'vitest'
import { stripOwnCode } from '../lib/orgPath'

describe('stripOwnCode', () => {
  it('names the route under the account code, so the title is not "Page not found"', () => {
    expect(stripOwnCode('/Preview/', 'Preview')).toBe('/')
    expect(stripOwnCode('/Preview', 'Preview')).toBe('/')
    expect(stripOwnCode('/Preview/offices/12', 'Preview')).toBe('/offices/12')
    expect(stripOwnCode('/offices/12', 'Preview')).toBe('/offices/12')
    expect(stripOwnCode('/Previewer/offices/12', 'Preview')).toBe('/Previewer/offices/12')
    expect(stripOwnCode('/preview/offices/12', 'Preview')).toBe('/preview/offices/12')
    expect(stripOwnCode('/Preview/offices/12', null)).toBe('/Preview/offices/12')
  })
})

