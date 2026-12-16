import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The group, place and person records
 * are on the design standard. jsdom cannot compute a stylesheet, so this pins
 * what the source says: no italic or synthesized slant, no glass or retired
 * token name, no color literal, no pill, no forced capital, no off-scale
 * weight, and the product's name spelled out. The files are read as written
 * (code only; the comments may name what the page replaced).
 */
const dir = join(process.cwd(), 'src/pages/directory')
const files = [
  'DirectoryRecordPage.tsx', 'DirectoryRecordPanel.tsx', 'GroupRecord.tsx', 'PlaceRecord.tsx', 'PersonRecord.tsx',
  'RecordParts.tsx', 'TreeParts.tsx', 'TagOrigins.tsx',
]
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('src/pages/directory, the record pages and their parts, the standard', () => {
  it.each(files)('%s: no italic, glass, retired token, colour literal, forced capital or backdrop', (file) => {
    const code = strip(readFileSync(join(dir, file), 'utf8'))
    expect(code).not.toMatch(/\bitalic\b|font-style|\bslant/i)
    expect(code).not.toMatch(/backdrop|--glass|--card\b|--card-2|--faint|--surface-3|--chrome|--glow-|aurora/)
    expect(code).not.toMatch(/var\(--(bg|bg-deep|field|line|line-strong|ink|muted|accent|accent-strong|accent-soft|accent-ink|warn|no|ok)\)/)
    expect(code).not.toMatch(/var\(--(r-xs|r-s|r-m|r-l|r-pill|shadow-[sml]|t-fast|t-mid|t-slow|ease)\)/)
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(code).not.toMatch(/\buppercase\b|\bcapitalize\b/)
    expect(code).not.toMatch(/\bRFX\b/)
    expect(code).not.toMatch(/rounded-full|rounded-(2xl|3xl|xl)\b|rounded-\[(0\.|1\.)\d+rem\]|--ds-radius-pill/)
    expect(code).not.toMatch(/font-\[\d{3}\]/)
  })

  it('the record page draws no panel round the record', () => {
    const code = strip(readFileSync(join(dir, 'DirectoryRecordPage.tsx'), 'utf8'))
    expect(code).not.toMatch(/className="panel[\s"]/)
    expect(strip(readFileSync(join(dir, 'RecordParts.tsx'), 'utf8'))).toContain('border-b-[length:var(--ds-line-rule)]')
  })

  it('every record words are American and plain', () => {
    for (const file of files) {
      expect(strip(readFileSync(join(dir, file), 'utf8'))).not.toMatch(/Licences|Practise|Organisation/)
    }
  })
})
