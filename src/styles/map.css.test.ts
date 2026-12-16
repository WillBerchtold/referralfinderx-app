import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** jsdom cannot compute a stylesheet: these pin the map page's rules as written in src/styles/map.css. */
const css = readFileSync(join(process.cwd(), 'src/styles/map.css'), 'utf8').replace(/\s+/g, ' ')

describe('map.css', () => {
  it('puts a notice at the foot of the results column at a desk, and just above the bottom bar on a phone: never over the map', () => {
    expect(css).toContain('main:has(> .mx) > [data-notice-holder] { position: absolute !important; inset: auto 8px 8px 8px !important;')
    const desk = css.slice(css.indexOf('@media (min-width: 861px) { main:has(> .mx) > [data-notice-holder]'))
    // As wide as the results column, from its left edge.
    expect(desk).toMatch(/^@media \(min-width: 861px\) \{ main:has\(> \.mx\) > \[data-notice-holder\] \{ inset: auto auto 12px 12px !important; width: calc\(clamp\(410px, 36vw, 556px\) - 24px\) !important; \}/)
    expect(css).toContain('grid-template-columns: clamp(410px, 36vw, 556px) minmax(0,1fr);')
  })

  it('fades and scales markers in over 140 ms, and drops all motion when reduced motion is asked for (rule 20)', () => {
    expect(css).toMatch(/\.mx \.pin \{[^}]*animation: mx-in 140ms ease-out;/)
    expect(css).toContain('@keyframes mx-in { from { opacity: 0; transform: translate(-50%,-50%) scale(.55); } }')
    expect(css).toContain('@media (prefers-reduced-motion:reduce) { .mx *, .mx *::before, .mx *::after { transition: none; animation: none;')
  })

  it('gives the phone map 46 percent of the screen, 320 px at least, with zoom buttons only once expanded', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'))
    expect(phone).toContain('grid-template-rows: auto max(320px, 46dvh) minmax(0,1fr);')
    expect(phone).toContain('.mx:not(.expanded) :is(.mx-zoom, .mx-fit) { display: none; }')
    expect(phone).toContain('.mx .mx-expand { display: inline-flex; }')
  })

  it('writes a shared building\'s count in dark ink on its white plate in the dark theme', () => {
    expect(css).toMatch(/\.mx \.pin i \{[^}]*background: #fff;/)
    expect(css).toContain('.mx.dark .pin i { color: var(--on); }')
  })

  it('puts a ring\'s miles on a solid gap in the line, and dims outside a radius as clearly in dark as a town', () => {
    expect(css).toMatch(/\.mx \.mile, \.mx span\.reach \{[^}]*background: var\(--land\);/)
    expect(css).toContain('.mx.dark { --land: #1c283c; --dim: rgb(0 0 0 / .55); }')
  })
})
