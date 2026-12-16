import { describe, expect, it } from 'vitest'
import { pathSeg } from './apiPath'

describe('pathSeg', () => {
  it('encodes everything that could change the shape of a path', () => {
    expect(pathSeg('a/b?c#d&e%f')).toBe('a%2Fb%3Fc%23d%26e%25f')
    expect(pathSeg('../../x')).toBe('..%2F..%2Fx')
    expect(pathSeg(42)).toBe('42')
  })

  it('refuses the dot segments and the empty string', () => {
    for (const v of ['', '.', '..']) expect(() => pathSeg(v)).toThrow()
  })

  it('a value through pathSeg never moves the request off its route', () => {
    for (const v of ['../../x', '..%2Fx', '%2e%2e', 'x#y', 'x?y']) {
      const url = new URL(`/tickets/${pathSeg(v)}/take`, 'https://api.example.test')
      expect(url.pathname).toMatch(/^\/tickets\/[^/]+\/take$/)
      expect(url.search).toBe('')
      expect(url.hash).toBe('')
    }
  })
})
