import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * jsdom computes no stylesheet, so this pins the design system's values where
 * compact.css writes them -- the intake form, the plain checkboxes, the
 * leader's time and the row's two motion moments.
 */
const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
const flat = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
/** The first rule whose selector list is exactly this. */
const rule = (selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const hit = new RegExp(`(?:^|[};] )${esc} \\{([^}]*)\\}`).exec(flat)
  if (!hit) throw new Error(`no rule for ${selector}`)
  return hit[1]
}
/** Every declaration block of the `.ff-*` rules. */
const ffBlocks = [...flat.matchAll(/(?:^|[};] )([^{}]*\.ff-[^{}]*) \{([^}]*)\}/g)].map((m) => ({ sel: m[1], body: m[2] }))

describe('the intake form', () => {
  /* `.ff-checks:has(> .ff-acts) .ff-tgl > :last-child` made the browser
     restyle the whole of <main> on every DOM change in it -- a picker opening, each frame of its rows (247 to 311
     elements a frame, 65 to 77 without it) -- and the Specialty picker's
     open dropped a frame. The form's rules use no :has(). */
  it('uses no :has() in any .ff- rule, and the last checkbox still leaves Clear all its room', () => {
    expect(ffBlocks.filter((b) => b.sel.includes(':has(')).map((b) => b.sel)).toEqual([])
    expect(rule('.ff-checks > .ff-tgl:not(:last-child) > :last-child')).toContain('max-width: calc(100% - 5.5rem);')
  })

  it('is one box: the 1.5 form edge and 6 corners, on the surface', () => {
    const form = rule('.ff-form')
    expect(form).toContain('border: var(--ds-line-strong) solid var(--ds-color-form);')
    expect(form).toContain('border-radius: var(--ds-radius-m);')
    expect(form).toContain('background: var(--ds-color-surface);')
  })

  it('lays its six cells out with Tags beside Specialty, each at its designed width, three a row at 1024, two on a phone', () => {
    expect(rule('.ff-form[data-cells="6"] .ff-cells')).toContain('grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(0, 0.9fr) minmax(0, 1.8fr) minmax(0, 1fr) minmax(0, 1fr);')
    expect(flat).toMatch(/@container ff \(max-width: 53\.6875rem\) \{ \.ff-form\[data-cells\] \.ff-cells \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/)
    expect(flat).toMatch(/@container ff \(max-width: 32\.4375rem\) \{ \.ff-form\[data-cells\] \.ff-cells \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
  })

  it('on a phone a chosen value takes the whole row, and the checkboxes stack one to a line', () => {
    const phone = flat.slice(flat.indexOf('@container ff (max-width: 32.4375rem)'))
    expect(phone).toMatch(/\.ff-form\[data-cells\] \.ff-cells > \.ff-name, \.ff-form\[data-cells\] \.ff-cells > \.ff-cell\[data-set\] \{ grid-column: 1 \/ -1; \}/)
    expect(phone).toMatch(/\.ff-tgl \{ flex-direction: column;/)
    expect(phone).toMatch(/\.ff-chk \{ min-height: 2\.75rem; \}/)
  })

  it('uses no pill and no filled box: the checkbox is an outline that ticks green', () => {
    for (const { sel, body } of ffBlocks) {
      expect(body, sel).not.toMatch(/radius-pill|--r-pill|999px/)
    }
    const box = rule('.ff-box')
    expect(box).toContain('border: var(--ds-line-strong) solid var(--ds-color-form);')
    expect(box).toContain('border-radius: var(--ds-radius-xs);')
    expect(box).toContain('background: var(--ds-color-surface);')
    expect(rule('.ff-box.ff-on')).toBe(' border-color: var(--ds-color-accent); ')
  })

  it('moves only transform and opacity', () => {
    for (const { sel, body } of ffBlocks) {
      for (const t of body.matchAll(/transition: ([^;]*);/g)) {
        expect(t[1], sel).toMatch(/^(opacity|transform) /)
      }
    }
    const chips = readFileSync(join(process.cwd(), 'src/components/FilterChips.tsx'), 'utf8')
    expect(chips).not.toMatch(/transition-\[background-color|transition-colors/)
  })
})

describe('the row', () => {
  it('draws the leader in green at the fast time', () => {
    expect(rule('.cr-lead::after')).toContain('transition: transform var(--ds-motion-fast) var(--ds-ease-out);')
  })

  it('has the stamp and the re-sort keyframes, transform and opacity only, and stops them under reduced motion', () => {
    for (const name of ['cr-stamp', 'cr-arrive', 'cr-leave']) {
      const at = flat.indexOf(`@keyframes ${name} {`)
      expect(at, name).toBeGreaterThan(-1)
      const body = flat.slice(at, flat.indexOf('} }', at))
      for (const prop of body.matchAll(/([a-z-]+):/g)) expect(['opacity', 'transform'], name).toContain(prop[1])
    }
    expect(rule('[data-cr-arrive]')).toContain('animation-delay: calc(var(--cr-i, 0) * var(--ds-motion-stagger));')
    expect(flat).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.cr-stamp, \[data-cr-arrive\], \[data-cr-leave\] \{ animation: none; \} \}/)
  })
})
