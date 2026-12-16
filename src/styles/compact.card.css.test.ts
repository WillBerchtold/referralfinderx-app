import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Pins the held clinic's closed-card geometry and
 * the small CSS rules jsdom can never compute (no layout, no container
 * queries). The DOM tests beside them assert the cells are drawn or absent;
 * these assert the rules that place them.
 */
const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
const flat = css.replace(/\s+/g, ' ')

describe('compact.css card pins', () => {
  it('the card top is one column in reading order, held card or not (`.oc`)', () => {
    // The card: the name, then the specialty before the town on one line,
    // the numbers, the facts, the foot -- one column, drawn in that order
    // (OfficeCard.test pins the order in the DOM). There is no two-column
    // grid and no "spec" row: a held office's specialty rides the same line
    // as every other office's.
    expect(flat).toContain('.cr-ctop { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.375rem;')
    expect(flat).not.toContain('grid-template-areas: "name np"')
    expect(flat).toContain('.cr-k-spt { display: flex; align-items: baseline; min-width: 0;')
    expect(flat).toContain('.cr-k-spec + .cr-k-where::before { content: "\\00b7";')
    // The specialty has no floor of its own, so its separator sits beside
    // its word.
    expect(flat).toMatch(/\.cr-k-spec \{ flex: 0 1 auto; min-width: 0; overflow: hidden;/)
  })

  it('a person with an NPI but no specialty still ends the wide line', () => {
    const base = flat.match(/\.cr-p-npi \{([^}]*)\}/)
    expect(base?.[1]).toContain('grid-column: -2 / -1;')
  })

  it('under 600px the row name box wraps, so a long name never takes the whole box', () => {
    expect(flat).toContain('.cr-c-namebox { flex-wrap: wrap; row-gap: 0; }')
  })

  it('a cut line swaps to "+N" by data-cut; the fixed width is the no-observer fallback only', () => {
    expect(flat).toContain('.spl[data-cut] .full')
    expect(flat).toContain('.spl[data-cut] .short')
    expect(flat).toContain('@container (max-width: 10.5rem) { .spl:not([data-live]) .full')
  })
})
