import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** jsdom cannot compute a stylesheet: these pin the map page's rules as written in src/styles/map.css. */
const css = readFileSync(join(process.cwd(), 'src/styles/map.css'), 'utf8').replace(/\s+/g, ' ')

describe('map.css', () => {
  it('floats a notice over the map at a desk, so one that arrives late never pushes the page down', () => {
    const desk = css.slice(css.indexOf('@media (min-width: 861px) { main:has(> .mx)'))
    expect(desk).toMatch(/^@media \(min-width: 861px\) \{ main:has\(> \.mx\) \{ position: relative; \} main:has\(> \.mx\) > \[data-notice-holder\] \{ position: absolute !important;/)
  })

  it('draws an office with no room for its badge as a small dot', () => {
    expect(css).toMatch(/\.mx \.pin\.bare \{[^}]*width: 12px; height: 12px;/)
  })
})
