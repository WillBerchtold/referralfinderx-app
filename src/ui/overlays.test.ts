import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OPT, OPT_ACTIVE, OPT_HOVER, OPT_SELECTED, POP_ENTER, POP_SURFACE, POP_SURFACE_GLASS } from './controlStyles'

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')
const css = read('src/styles/overlays.css')

/** The overlay files: the shared float, nothing glassy, no color by value. */
const FILES = [
  'src/styles/overlays.css',
  'src/ui/controlStyles.ts', 'src/ui/Popover.tsx', 'src/ui/Tooltip.tsx', 'src/ui/Toast.tsx', 'src/ui/Drawer.tsx',
  'src/ui/Panel.tsx', 'src/ui/Alert.tsx', 'src/ui/SensitiveWarning.tsx', 'src/ui/ActionRow.tsx',
  'src/ui/NewValueReview.tsx', 'src/ui/Dialog.tsx', 'src/ui/toastContext.ts', 'src/ui/newValueKinds.ts',
]

describe('overlays: the float, from the standard\'s tokens', () => {
  it('has no blur, no colour literal and none of the retired token names', () => {
    for (const f of FILES) {
      const text = read(f)
      expect(text, f).not.toMatch(/backdrop-?filter|backdrop-blur/i)
      expect(text, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
      expect(text, f).not.toMatch(/var\(--(glass|glass-solid|glass-edge|glass-hi|faint|surface-3|card|card-2|chrome|rail-glass|glow-[123]|shadow-[lms]|backdrop|r-pill|r-xs|r-s|r-m|r-l)\)/)
      // Plain color names of the old scheme: every color is a --ds-color-* now.
      expect(text, f).not.toMatch(/var\(--(ink|muted|bg|bg-deep|surface|surface-2|field|line|line-strong|accent|accent-strong|accent-soft|accent-ink|ok|no|warn|unknown)(-soft|-line)?\)/)
    }
  })

  it('draws the pop-over surface as an opaque float with the 2 px green rule on top', () => {
    const rule = css.match(/\.pop-surface \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('background: var(--ds-color-surface)')
    expect(rule).toContain('border-top: var(--ds-line-rule) solid var(--ds-color-accent)')
    expect(rule).toContain('box-shadow: var(--ds-elev-float)')
    expect(rule).toContain('border-radius: 0 0 var(--ds-radius-m) var(--ds-radius-m)')
  })

  it('exports the surface and the rows as the classes the stylesheet defines', () => {
    expect(POP_SURFACE).toBe('pop-surface')
    expect(POP_SURFACE_GLASS).toBe(POP_SURFACE)
    expect(OPT).toContain('opt')
    for (const name of [OPT_ACTIVE, OPT_HOVER, OPT_SELECTED]) expect(css).toContain(`.${name}`)
    expect(css).toMatch(/\.opt \{/)
  })

  it('opens a pop-over with opacity and transforms only', () => {
    expect(POP_ENTER.match(/transition-\[([^\]]*)\]/)?.[1]).toBe('opacity,translate,scale')
    expect(POP_ENTER).toContain('duration-[var(--ds-motion-base)]')
  })

  it('moves only opacity and transforms in every transition it declares', () => {
    for (const m of css.matchAll(/transition:([^;]*);/g)) {
      expect(m[1], m[0]).toMatch(/^(\s*(opacity|translate|transform)\s+var\(--ds-motion-[a-z]+\)\s+var\(--ds-ease-out\),?)+\s*$/)
    }
  })

  it('keeps the toast to one line: 48 tall at least, a single flex row, 48 of travel at most', () => {
    const toast = css.match(/\n\.toast \{([^}]*)\}/)?.[1] ?? ''
    expect(toast).toContain('min-height: var(--ds-size-faxline)')
    expect(toast).toContain('display: inline-flex')
    expect(css).toMatch(/@starting-style \{ \.toast \{ opacity: 0; translate: 0 -48px; \} \}/)
  })

  it('gives the drawer the head rule, the panel its own, and the notice a 3 px state edge', () => {
    expect(css).toMatch(/\.drawer-head \{[^}]*border-bottom: var\(--ds-line-rule\) solid var\(--ds-color-accent\)/)
    expect(css).toMatch(/\.panel-head \{[^}]*border-bottom: var\(--ds-line-rule\) solid var\(--ds-color-accent\)/)
    expect(css).toMatch(/\.notice \{[^}]*border-left: var\(--ds-line-cap\) solid var\(--notice-edge\)/)
    // No wash across the top of a panel any more.
    expect(css).not.toMatch(/\.panel::before/)
  })

  it('asks one question in a dialog at the standard\'s size and role', () => {
    expect(css).toMatch(/\.dialog \{[^}]*max-width: var\(--ds-size-dialog\)/)
    expect(css).toMatch(/\.dialog h2 \{[^}]*font-size: var\(--fs-19\)/)
    expect(css).toMatch(/\.dialog\.danger \{ border-top-color: var\(--ds-color-no\); \}/)
  })

  it('sets a notice as one line, with the new-version line variant', () => {
    const notice = css.match(/\n\.notice \{([^}]*)\}/)?.[1] ?? ''
    expect(notice).toContain('border-left: var(--ds-line-cap) solid var(--notice-edge)')
    expect(css).toMatch(/\.notice \.btn \{ min-height: 32px; margin: -4px 0; \}/)
    const line = css.match(/\.notice\.line \{([^}]*)\}/)?.[1] ?? ''
    expect(line).toContain('background: var(--ds-color-surface-2)')
    expect(line).toContain('border-radius: 0')
    expect(line).toContain('border-left: 0')
    expect(line).toContain('border-right: 0')
    expect(line).toContain('align-items: center')
  })

  it('anchors a tooltip to the start of its trigger, the arrow 20 in', () => {
    const tip = css.match(/\n\.tooltip \{([^}]*)\}/)?.[1] ?? ''
    expect(tip).toContain('left: 0')
    expect(tip).toContain('margin-left: var(--tip-shift, 0px)')
    expect(tip).not.toContain('translate: -50%')
    expect(css.match(/\.tooltip::after \{([^}]*)\}/)?.[1]).toContain('left: calc(20px - var(--tip-shift, 0px))')
  })
})
