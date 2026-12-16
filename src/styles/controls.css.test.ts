import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * jsdom cannot compute a stylesheet, so this pins the design system's values
 * where they live. Every rule is read from
 * src/styles/controls.css as written.
 */
const css = readFileSync(join(process.cwd(), 'src/styles/controls.css'), 'utf8')
const flat = css.replace(/\s+/g, ' ')
// The first rule whose selector is exactly this one (not `.field-cell .input` for `.input`).
const rule = (selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const hit = new RegExp(`(?:^|[};/] )${esc} \\{`).exec(flat)
  if (!hit) throw new Error(`no rule for ${selector}`)
  const at = hit.index + hit[0].indexOf(selector)
  return flat.slice(at, flat.indexOf('}', at) + 1)
}
const code = css.replace(/\/\*[\s\S]*?\*\//g, '')

describe('controls.css, the standard', () => {
  it('draws no glass and names no retired token', () => {
    expect(code).not.toMatch(/backdrop-filter/)
    expect(code).not.toMatch(/--(glass|glass-edge|glass-hi|glass-solid|faint|surface-3|card|card-2|chrome|r-pill|r-xs|r-s|r-m|r-l|shadow-s|shadow-m|shadow-l)\b/)
    expect(code).not.toMatch(/\bblue\b|#127a3e|rgba\(18, 122, 62/i)
  })

  it('draws every control at radius 6; the pill is only the count badge', () => {
    for (const sel of ['.btn', '.iconbtn', '.field-cell', '.input', '.seg', '.dmy', '.choice-boxed']) {
      expect(rule(sel)).toContain('border-radius: var(--ds-radius-m)')
    }
    expect(code).not.toContain('--r-pill')
    expect(rule('.badge')).toContain('var(--ds-radius-pill)')
    // Nothing else in the file uses the pill.
    expect(code.match(/--ds-radius-pill/g)).toHaveLength(1)
  })

  it('has a solid secondary and a flat primary: the glow is the hover and focus ring only', () => {
    expect(rule('.btn-secondary')).toContain('background: var(--ds-color-surface)')
    expect(rule('.btn-secondary')).not.toMatch(/gradient|glass/)
    expect(rule('.btn-primary')).not.toContain('box-shadow')
    expect(rule('.btn-primary::after')).toContain('box-shadow: var(--ds-elev-primaryGlow)')
    expect(rule('.btn-primary::after')).toContain('opacity: 0')
    expect(flat).toContain('.btn-primary:not([disabled]):not([aria-disabled="true"]):hover::after { opacity: 1; }')
    expect(flat).toContain('.btn-primary:focus-visible::after { opacity: 1; }')
  })

  it('has danger as the declined ink on the surface, never a plate', () => {
    expect(rule('.btn-danger')).toContain('background: var(--ds-color-surface)')
    expect(rule('.btn-danger')).toContain('color: var(--ds-color-no)')
  })

  it('draws a field as a form cell: the form edge at 1.5 px, the label inside, a green focus light', () => {
    expect(rule('.field-cell')).toContain('border: var(--ds-line-strong) solid var(--ds-color-form)')
    expect(rule('.field-cell')).toContain('min-height: var(--ds-size-field)')
    expect(rule('.input')).toContain('border: var(--ds-line-strong) solid var(--ds-color-form)')
    expect(rule('.input')).not.toMatch(/inset 0 1px 3px/)
    expect(rule('.field-cell:focus-within')).toContain('var(--ds-color-accent)')
    expect(rule('.field-cell:focus-within')).toContain('var(--ds-color-accent-soft)')
  })

  it('ticks a check box green and never fills it; a switch is square and says its word', () => {
    expect(flat).toContain('.chk-box input:checked, .chk-box input:indeterminate { border-color: var(--ds-color-accent); }')
    expect(flat).not.toMatch(/\.chk-box input:checked[^{]*\{[^}]*background/)
    expect(rule('.sw .track')).toContain('border-radius: var(--ds-radius-s)')
    expect(rule('.sw .track::after')).toContain('border-radius: var(--ds-radius-xs)')
    expect(rule('.sw .sw-w')).toContain('font-weight: 600')
  })

  it('draws the chosen segment in ink on the sheet, square', () => {
    expect(rule('.seg')).toContain('border-radius: var(--ds-radius-m)')
    expect(flat).toContain('.seg button[aria-pressed="true"], .seg button[aria-checked="true"] { background: var(--ds-color-ink); color: var(--ds-color-sheet);')
  })

  it('draws the radio as the standard\'s plain dot and word; the box is only the boxed row', () => {
    const plain = rule('.choice')
    expect(plain).toContain('min-height: 32px')
    expect(plain).toContain('gap: var(--ds-space-1)')
    expect(plain).toContain('font-size: var(--fs-15)')
    expect(plain).not.toMatch(/border|background|border-radius/)
    expect(rule('.choice-dot')).toContain('width: 18px')
    expect(rule('.choice-dot')).toContain('border: var(--ds-line-strong) solid var(--ds-color-form)')
    expect(rule('.choice-dot::after')).toContain('width: 8px')
    expect(rule('.choice-boxed')).toContain('border: var(--ds-line-hair) solid var(--ds-color-line-2)')
    expect(flat).toContain('.choice-boxed[data-on="true"] { border-color: var(--ds-color-accent); background: var(--ds-color-accent-soft); }')
  })

  it('draws the date as three label-inside cells: 72, 1.4fr, 96, the field height, a label on top', () => {
    expect(rule('.dmy')).toContain('min(72px, 24%)')
    expect(rule('.dmy')).toContain('minmax(0, 1.4fr)')
    expect(rule('.dmy')).toContain('min(96px, 30%)')
    expect(rule('.dmy-cell')).toContain('min-height: var(--ds-size-field)')
    expect(rule('.dmy-cell > .fl')).toContain('color: var(--ds-color-muted)')
    expect(rule('.dmy-cell.sel')).toContain('padding-right: var(--ds-space-4)')
  })

  it('keeps the standard\'s cell: right padding 32, a 2 px inner focus ring, the form colour dashed when off', () => {
    expect(rule('.field-cell')).toContain('padding: 6px var(--ds-space-4) 6px var(--ds-space-1h)')
    expect(rule('.field-cell:focus-within')).toContain('inset 0 0 0 var(--ds-line-rule) var(--ds-color-accent)')
    expect(flat).toContain('.field-cell.is-error:focus-within, .field-cell:has([aria-invalid="true"]):focus-within { border-color: var(--ds-color-no); box-shadow: inset 0 0 0 var(--ds-line-rule)')
    expect(rule('.input:focus-within')).toContain('inset 0 0 0 var(--ds-line-rule)')
    const off = flat.slice(flat.indexOf('.field-cell:has(:disabled), .field-cell:has([aria-disabled="true"]) {'))
    const offRule = off.slice(0, off.indexOf('}') + 1)
    expect(offRule).toContain('border-style: dashed')
    expect(offRule).not.toContain('border-color')
  })

  it('goes from a 1 px to a 1.5 px edge on a danger hover, with no inner shadow', () => {
    const hover = flat.match(/\.btn-danger:not\(\[disabled\]\):not\(\[aria-disabled="true"\]\):hover \{[^}]*\}/)![0]
    expect(hover).toContain('border-width: var(--ds-line-strong)')
    expect(hover).not.toContain('box-shadow')
  })

  it('lays the pick list out as the standard: the search box and the foot, scoped to the list', () => {
    expect(rule('.pick-pop .pop-search')).toContain('margin: 0 var(--ds-space-1) 6px')
    expect(rule('.pick-pop .pop-search')).toContain('min-height: var(--ds-size-control)')
    expect(rule('.pick-pop .pop-foot')).toContain('justify-content: space-between')
    expect(rule('.pick-pop .pop-foot .btn')).toContain('min-height: 32px')
  })

  it('moves only transform and opacity on a button, never the layout', () => {
    expect(rule('.btn')).toContain('transition: transform var(--ds-motion-fast) var(--ds-ease-out)')
  })
  it('draws the gallery\'s Hover, Focus and Pressed columns as static copies of the real rules, under the gallery class only', () => {
    // Every state class is scoped under `.ui-gallery`; nothing in the app wears them.
    const classRules = code.split('}').map((r) => r.split('{')[0].trim()).filter((sel) => /\.is-(hover|focus|pressed)\b/.test(sel))
    expect(classRules.length).toBeGreaterThan(8)
    for (const sel of classRules) expect(sel, sel).toMatch(/^(\.ui-gallery [^,]+, )*\.ui-gallery /)
    expect(rule('.ui-gallery .btn.is-hover')).toContain('transform: translateY(-1px)')
    expect(rule('.ui-gallery .btn-primary.is-hover, .ui-gallery .btn-primary.is-pressed')).toContain('background: var(--ds-color-accent-strong)')
    expect(rule('.ui-gallery .btn-secondary.is-hover')).toContain('border-color: var(--ds-color-form)')
    expect(rule('.ui-gallery .btn-text.is-hover')).toContain('text-decoration: underline')
    expect(rule('.ui-gallery .btn-ghost.is-hover, .ui-gallery .btn-quiet.is-hover')).toContain('color: var(--ds-color-ink)')
    expect(rule('.ui-gallery .btn-danger.is-hover')).toContain('border-width: var(--ds-line-strong)')
    expect(rule('.ui-gallery .btn.is-pressed')).toContain('transform: translateY(0) scale(.98)')
    expect(rule('.ui-gallery .btn.is-focus, .ui-gallery .iconbtn.is-focus')).toContain('box-shadow: var(--focus-light)')
    expect(rule('.ui-gallery .iconbtn.is-hover')).toContain('background: var(--ds-color-surface-2)')
    expect(rule('.ui-gallery .iconbtn.is-pressed')).toContain('transform: scale(.94)')
  })

  it('makes every control a 44 target on a phone', () => {
    const at = flat.indexOf('@media (max-width: 30rem) { .btn:not(.btn-lg):not(.btn-block):not(.btn-primary), .btn-sm, .seg button, .chk, .input-sm {')
    expect(at).toBeGreaterThan(-1)
    const block = flat.slice(at, flat.indexOf('} }', at) + 3)
    expect(block).toContain('.btn:not(.btn-lg):not(.btn-block):not(.btn-primary), .btn-sm, .seg button, .chk, .input-sm { min-height: var(--ds-size-touch); }')
    // The main buttons take 48 (see the primary-button test below).
    expect(block).toContain('.btn:is(.btn-lg, .btn-block, .btn-primary):not([hidden]) { min-height: var(--ds-size-phoneTap); }')
    expect(block).toContain('.seg button { min-width: var(--ds-size-touch); }')
    expect(block).toContain('.iconbtn.sm { width: var(--ds-size-touch); height: var(--ds-size-touch); }')
    // A desk keeps the standard's sizes.
    expect(rule('.btn-sm')).toContain('min-height: var(--ds-size-controlSmall)')
    expect(rule('.iconbtn.sm')).toContain('width: var(--ds-size-controlSmall)')
  })

  it('makes every primary button 48 on a phone in one rule; secondary controls stay 44', () => {
    const at = flat.indexOf('@media (max-width: 30rem) {')
    const block = flat.slice(at, flat.indexOf('} }', at) + 3)
    const main = '.btn:is(.btn-lg, .btn-block, .btn-primary):not([hidden]) { min-height: var(--ds-size-phoneTap); }'
    const touch = '.btn:not(.btn-lg):not(.btn-block):not(.btn-primary), .btn-sm, .seg button, .chk, .input-sm { min-height: var(--ds-size-touch); }'
    expect(block).toContain(main)
    // The 44 rule never names a primary, and the 48 rule comes after it.
    expect(block.indexOf(main)).toBeGreaterThan(block.indexOf(touch))
    // One rule: no other rule in this file sets a primary's phone height.
    expect(code.match(/btn-primary[^{]*\{[^}]*phoneTap/g)).toHaveLength(1)
    // Three class-level parts (.btn, the :is() argument, [hidden]): it outweighs
    // `.btn-sm` (one) and the notice's `.notice .btn` 32 (two, overlays.css,
    // which loads later), so a small primary or a notice's primary is 48 too.
    const overlays = readFileSync(join(process.cwd(), 'src/styles/overlays.css'), 'utf8').replace(/\s+/g, ' ')
    expect(overlays).toContain('.notice .btn { min-height: 32px;')
    // A desk keeps the standard's 40.
    expect(rule('.btn')).toContain('min-height: var(--ds-size-control)')
  })

  it('says the date box\'s echo at 13 px in the muted ink (the standard\'s `.dmy-read`)', () => {
    expect(rule('.dmy-read')).toContain('font-size: var(--fs-13)')
    expect(rule('.dmy-read')).toContain('color: var(--ds-color-muted)')
  })
})
