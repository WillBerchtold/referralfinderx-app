import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * jsdom cannot compute a stylesheet, so this pins the wrapped tab strip's phone rule where it lives
 * (src/styles/lists.css, as written).
 */
const css = readFileSync(join(process.cwd(), 'src/styles/lists.css'), 'utf8')
const flat = css.replace(/\s+/g, ' ')

describe('lists.css, a tab strip that wraps on a phone', () => {
  const at = flat.indexOf('@media (max-width: 47.5rem) { .tabs[data-wrapped] .tab {')
  const block = at < 0 ? '' : flat.slice(at, flat.indexOf('} }', at) + 3)

  it('splits every row at the same place: each tab\'s basis is half the strip', () => {
    expect(at).toBeGreaterThan(-1)
    expect(block).toContain('.tabs[data-wrapped] .tab { flex: 1 1 50%; min-width: max-content; justify-content: center; }')
    // Not the content-width flex of before, which moved the split from row to row.
    expect(block).not.toContain('flex: 1 1 auto')
  })

  it('lets a label wrap inside its half only with three tabs or more', () => {
    expect(block).toContain('.tabs[data-wrapped]:has(> .tab:nth-child(3)) > .tab { min-width: 0; white-space: normal; text-align: center; }')
    expect(block).toContain('.tabs[data-wrapped]:has(> .tab:nth-child(3)) { align-items: stretch; }')
  })
})
