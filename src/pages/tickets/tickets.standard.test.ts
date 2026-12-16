import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The Tickets pages are on the design standard.
 * jsdom cannot compute a stylesheet, so this pins what the source says: no
 * italic or synthesized slant, no glass or retired token name, no color
 * literal, no pill outside a count badge, no forced capital, and the product's
 * name spelled out. Every page file of the folder is read as written (code
 * only; the comments may name what the page replaced).
 */
const dir = join(process.cwd(), 'src/pages/tickets')
const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && f !== 'ticketFixtures.ts')
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('src/pages/tickets, the standard', () => {
  it('reads the page files', () => {
    expect(files).toEqual(expect.arrayContaining(['AskOrReport.tsx', 'TicketDetail.tsx', 'TicketTimeline.tsx', 'TicketsPage.tsx']))
  })

  it.each(files)('%s: no italic, glass, retired token, colour literal, forced capital or backdrop', (file) => {
    const code = strip(readFileSync(join(dir, file), 'utf8'))
    expect(code).not.toMatch(/\bitalic\b|font-style|\bslant/i)
    expect(code).not.toMatch(/backdrop|--glass|--card\b|--card-2|--faint|--surface-3|--chrome|--glow-|aurora/)
    expect(code).not.toMatch(/var\(--(bg|bg-deep|field|line|line-strong|ink|muted|accent|accent-soft|accent-ink|warn|no|ok)\)/)
    expect(code).not.toMatch(/var\(--(r-xs|r-s|r-m|r-l|r-pill|shadow-[sml]|t-fast|t-mid|t-slow)\)/)
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(code).not.toMatch(/\buppercase\b|\bcapitalize\b|tracking-/)
    expect(code).not.toMatch(/\bRFX\b/)
    expect(code).not.toMatch(/rounded-full|rounded-(2xl|3xl|xl)\b|rounded-\[(0\.|1\.)\d+rem\]/)
    expect(code).not.toMatch(/font-\[\d{3}\]/)
  })

  it('the pill is only on the count badge', () => {
    const page = strip(readFileSync(join(dir, 'TicketsPage.tsx'), 'utf8'))
    expect(page.match(/--ds-radius-pill/g)).toHaveLength(1)
    for (const file of files.filter((f) => f !== 'TicketsPage.tsx')) {
      expect(strip(readFileSync(join(dir, file), 'utf8'))).not.toContain('--ds-radius-pill')
    }
  })
})
