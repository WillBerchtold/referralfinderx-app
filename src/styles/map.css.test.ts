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

  it('keeps the page\'s own map elements on their points with a transform, and drops all motion when reduced motion is asked for', () => {
    expect(css).toContain('.mx .mx-markers > * { position: absolute; left: 0; top: 0; translate: -50% -50%;')
    expect(css).toContain('@media (prefers-reduced-motion:reduce) { .mx *, .mx *::before, .mx *::after { transition: none; animation: none;')
  })

  it('gives the phone map 46 percent of the screen, 320 px at least, with zoom buttons only once expanded', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'))
    expect(phone).toContain('grid-template-rows: auto max(320px, 46dvh) minmax(0,1fr);')
    expect(phone).toContain('.mx:not(.mx-expanded) :is(.mx-zoom, .mx-fit) { display: none; }')
    expect(phone).toContain('.mx .mx-expand { display: inline-flex; }')
  })

  it('shows hover cards only to a mouse, and gives every control 44 px to a finger', () => {
    expect(css).toContain('@media (hover: none) { .mx .mx-markers > .mx-peek { display: none; } }')
    const touch = css.slice(css.indexOf('@media (pointer: coarse)'))
    expect(touch).toMatch(/min-height: 44px;/)
    expect(touch).toContain('.mx .mx-tools .mx-icon, .mx.mx-page .mx-tools .mx-icon { width: 44px; height: 44px; }')
  })

  it('sizes the phone sheets to what they hold, above the home bar, and makes Filters a sheet that scrolls inside itself', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 860px) {'))
    expect(phone).toContain('.mx.mx-page .mx-results { height: auto; min-height: 132px; max-height: 46dvh; padding-bottom: env(safe-area-inset-bottom); }')
    expect(phone).toMatch(/\.mx-filter-panel:has\(\.pop-surface\) \{[^}]*bottom: 0;[^}]*overflow-y: auto;[^}]*env\(safe-area-inset-bottom\)/)
  })

  it('runs the phone\'s office cards sideways with the next one\'s edge in view, never trapping a vertical stroke', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 860px) {'))
    expect(phone).toMatch(/:not\(\.mx-listing\) \.mx-rows \{[^}]*scroll-snap-type: x mandatory;[^}]*touch-action: pan-x pan-y;/)
    expect(phone).toMatch(/:not\(\.mx-listing\) \.mx-row \{[^}]*flex: 0 0 calc\(100% - 18px\)/)
  })

  it('thins the phone map\'s controls as the map gets short, so none overlaps another', () => {
    expect(css).toContain('.mx.mx-page .mapx-map { container: mapx / size; }')
    expect(css).toMatch(/@container mapx \(max-height: 330px\) \{[^}]*\.mx-zoom/)
    expect(css).toMatch(/@container mapx \(max-height: 150px\) \{\s*\.mx\.mx-page \.mx-scope \{ display: none; \}/)
  })

  it('prefixes the map page\'s classes, so no global rule reaches them', () => {
    for (const bare of ['.icon', '.chip', '.empty', '.nav', '.full', '.dot', '.home', '.float']) expect(css).not.toMatch(new RegExp('\\' + bare + '(?![\\w-])'))
  })
})
