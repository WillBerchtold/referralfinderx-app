import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_MAP_DIR, byteRange } from '../../vite.plugins.ts'

const root = resolve(__dirname, '../..')

describe('byteRange (the sample map server)', () => {
  it('reads the three single-range forms', () => {
    expect(byteRange('bytes=0-126', 1000)).toEqual({ start: 0, end: 126 })
    expect(byteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 })
    expect(byteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 })
  })

  it('stops a range at the end of the file', () => {
    expect(byteRange('bytes=990-2000', 1000)).toEqual({ start: 990, end: 999 })
  })

  it('answers the whole file with no header or a form it does not read', () => {
    expect(byteRange(undefined, 1000)).toBeNull()
    expect(byteRange('bytes=0-1,5-9', 1000)).toBeNull()
    expect(byteRange('bytes=-', 1000)).toBeNull()
  })

  it('refuses a range past the end', () => {
    expect(byteRange('bytes=1000-1010', 1000)).toBe('unsatisfiable')
    expect(byteRange('bytes=20-10', 1000)).toBe('unsatisfiable')
  })
})

describe('the sample map', () => {
  it('ships in its own folder with its license and notice, outside public/ so no build holds it', () => {
    const dir = resolve(root, SAMPLE_MAP_DIR)
    expect(existsSync(resolve(dir, 'milwaukee.pmtiles'))).toBe(true)
    const license = readFileSync(resolve(dir, 'LICENSE'), 'utf8')
    expect(license).toMatch(/Open Database License \(ODbL\)\s+1\.0/)
    expect(license).toContain('### Preamble')
    expect(license.length).toBeGreaterThan(25000)
    expect(readFileSync(resolve(dir, 'NOTICE'), 'utf8')).toMatch(/\(c\) OpenStreetMap contributors/)
    expect(existsSync(resolve(root, 'public', SAMPLE_MAP_DIR))).toBe(false)
  })

  it('is what sample mode draws', () => {
    expect(readFileSync(resolve(root, '.env.sample'), 'utf8')).toMatch(/^VITE_MAP_TILES_URL=\/sample-map\/milwaukee\.pmtiles$/m)
  })
})
