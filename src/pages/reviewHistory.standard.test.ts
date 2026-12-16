import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Updates and data, Directory history, Suggest a change for several offices
 * and Add an office follow the shared style rules. jsdom cannot compute a stylesheet, so this pins what the source
 * says: no italic or slant, no glass or retired token name, no color literal,
 * no pill (these screens hold no tag or count badge), no forced capital, the
 * product's name spelled out, weights inside 400-700, and the one place
 * helper rather than a second copy of it.
 */
const root = process.cwd()
const FILES = [
  'src/pages/ReviewQueue.tsx',
  'src/pages/DirectoryHistory.tsx',
  'src/pages/SuggestNodeChange.tsx',
  'src/pages/BulkEditDrawer.tsx',
  'src/pages/bulkScope.ts',
  'src/pages/OfficeWizard.tsx',
  'src/pages/formParts.tsx',
  'src/components/HistoryEventDetail.tsx',
]
const read = (file: string) => readFileSync(join(root, file), 'utf8')
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('review and history screens, the standard', () => {
  it.each(FILES)('%s: no italic, glass, retired token, colour literal, pill, forced capital or backdrop', (file) => {
    const code = strip(read(file))
    expect(code).not.toMatch(/\bitalic\b|font-style|\bslant/i)
    expect(code).not.toMatch(/backdrop|--glass|--card\b|--card-2|--faint|--surface-3|--chrome|--glow-|aurora/)
    expect(code).not.toMatch(/var\(--(bg|bg-deep|field|line|line-strong|ink|muted|accent|accent-soft|accent-strong|accent-ink|surface|surface-2|warn|no|ok|ok-soft)\)/)
    expect(code).not.toMatch(/var\(--(r-xs|r-s|r-m|r-l|r-pill|shadow-[sml]|t-fast|t-mid|t-slow|fs-11)\)/)
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(code).not.toMatch(/\buppercase\b|\bcapitalize\b|tracking-/)
    expect(code).not.toMatch(/\bRFX\b/)
    expect(code).not.toMatch(/rounded-full|rounded-(2xl|3xl|xl)\b|rounded-\[(0\.|1\.)\d+rem\]|--ds-radius-pill/)
    expect(code).not.toMatch(/font-\[\d{3}\]/)
    // Free text keeps its own line breaks without hanging a space past the box.
    expect(code).not.toMatch(/whitespace-pre-wrap/)
  })

  it('the review queue uses the one place helper, not its own copy', () => {
    const code = strip(read('src/pages/ReviewQueue.tsx'))
    expect(code).not.toMatch(/regionBeside/)
    expect(code).toMatch(/regionUnlessTown\(s\.location, s\.region\)/)
  })
})
