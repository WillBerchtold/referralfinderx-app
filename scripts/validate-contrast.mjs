#!/usr/bin/env node
/**
 * Contrast check for the design system's token set, both themes.
 *
 * The pairs are read from the generated `--ds-*` values in
 * src/styles/tokens.css (generated from the design tokens, which are kept
 * outside this repository),
 * resolved per theme by scripts/screens/css-tokens.mjs, rather than
 * re-declared here, so the check cannot drift from what ships. There is no
 * aurora, glass or faint-ink pair: the design has no glow and no glass.
 * Exits non-zero on any failure; wired into `npm run build`.
 *
 * Every pairing a screen prints is listed: ink, muted and the accent on every
 * ground (sheet, canvas, surface, surface-2), the accent ink on the accent
 * plates, the status words, the status pills (ink on each state's tint, the
 * state dot on its tint), the five tag kinds (ink and muted on each tag's
 * tint -- the design system's 14% fill -- and the kind's shape beside it), the
 * menu (rail ink and mute on the rail, the filed tab's ink and green icon on
 * the sheet), the form edge, the two seals and the empty outline, and the
 * hairlines.
 *
 * It also checks that the app's copies of the design system agree with it: the
 * scoped-theme blocks in base.css and the print block in index.css repeat
 * tokens.css's lists key for key; the rem type sizes (--fs-*) are the
 * design system's px sizes / 16; `rail-on` is `sheet` in both themes (the filed
 * tab); the face file is in public/fonts and declared; and no old face, old
 * green glow or old import is left in the app's CSS or main.tsx.
 *
 * `color-mix(in srgb, X p%, transparent)` is X at alpha p, which is what the
 * browser paints.
 *
 *   node scripts/validate-contrast.mjs        # summary
 *   node scripts/validate-contrast.mjs -v     # every row
 *   node scripts/validate-contrast.mjs --json # machine-readable
 */
import { existsSync, readFileSync } from 'node:fs'
import { parseRules, themeTokens, declarations } from './screens/css-tokens.mjs'

const THEMES = ['dark', 'light']
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

/** A colour as sRGB channels 0-255 plus alpha. Accepts #rgb, #rrggbb, rgb[a](). */
function parseColour(value) {
  const v = value.trim()
  let m = /^#([0-9a-f]{3})$/i.exec(v)
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16))
    return { r, g, b, a: 1 }
  }
  m = /^#([0-9a-f]{6})$/i.exec(v)
  if (m) {
    const h = m[1]
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)$/i.exec(v)
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] }
  if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  return null
}

/** Source-over: `top` (which may be translucent) on an opaque `base`. */
const over = (top, base) => ({
  r: top.r * top.a + base.r * (1 - top.a),
  g: top.g * top.a + base.g * (1 - top.a),
  b: top.b * top.a + base.b * (1 - top.a),
  a: 1,
})

const luminance = ({ r, g, b }) => {
  const lin = (c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Split a CSS argument list on top-level commas. */
function splitArgs(s) {
  const out = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

function resolverFor(theme) {
  const { tokens } = themeTokens(theme)

  /**
   * A token or a literal to a list of colours (one for a flat colour, one per
   * stop for a gradient), following var() and color-mix(..., transparent).
   */
  const colours = (expr, seen = new Set()) => {
    const v = expr.trim()
    const ref = /^var\((--[\w-]+)\)$/.exec(v)
    if (ref || v.startsWith('--')) {
      const name = ref ? ref[1] : v
      if (seen.has(name)) throw new Error(`theme "${theme}" ${name} is a circular alias`)
      const raw = tokens[name]
      if (raw === undefined) throw new Error(`theme "${theme}" is missing ${name}`)
      return colours(raw, new Set([...seen, name]))
    }
    const mix = /^color-mix\(\s*in srgb\s*,(.*)\)$/i.exec(v)
    if (mix) {
      const [a, b] = splitArgs(mix[1])
      const pa = /^(.*?)\s+([\d.]+)%$/.exec(a)
      if (!pa || b.trim() !== 'transparent') throw new Error(`theme "${theme}" unsupported color-mix: ${v}`)
      return colours(pa[1], seen).map((c) => ({ ...c, a: c.a * (+pa[2] / 100) }))
    }
    const grad = /^linear-gradient\((.*)\)$/i.exec(v)
    if (grad) {
      return splitArgs(grad[1])
        .filter((p) => !/^(-?[\d.]+deg|to\s)/.test(p))
        .flatMap((p) => colours(p.replace(/\s+[\d.]+%$/, ''), seen))
    }
    const c = parseColour(v)
    if (!c) throw new Error(`theme "${theme}" cannot read a colour from: ${v}`)
    return [c]
  }
  const one = (expr) => {
    const list = colours(expr)
    if (list.length !== 1) throw new Error(`theme "${theme}" ${expr} is a gradient where a flat colour is needed`)
    return list[0]
  }
  return { tokens, colours, one }
}


/*
 * Grounds. Every one is an opaque colour from tokens.css, per theme: the four
 * a page paints on (sheet, canvas, surface, surface-2), the menu's rail and
 * its filed tab (rail-on, which is the sheet), and the accent's soft tint.
 * A translucent token (a status tint, a tag tint) is composited over a named
 * ground, each one checked.
 */
const C = (name) => `--ds-color-${name}`
const PAGE = ['sheet', 'canvas', 'surface', 'surface-2']
const GROUNDS = Object.fromEntries([...PAGE, 'rail', 'rail-on', 'accent-soft'].map((n) => [n, C(n)]))
const STATUS = ['ok', 'no', 'warn', 'unknown']
const KINDS = ['sub', 'proc', 'cond', 'test', 'serv']

/**
 * [foreground, background, floor, label, on?]
 *
 * A background is a ground name (above) or a token / expression; a
 * translucent one is composited over `on` (default: every page ground a pill
 * or tag sits on, each one checked).
 * Floors: 4.5 = WCAG 1.4.3 text; 7.0 = the self-imposed bar for the primary
 * ink; 3.0 = 1.4.11 non-text (focus ring, plates, dots, shapes, seals, the
 * form edge).
 */
const CHECKS = [
  ...PAGE.flatMap((g) => [
    [C('ink'), g, 7.0, `ink on ${g}`],
    [C('muted'), g, 4.5, `muted (labels, metadata, ghost buttons, the old faint) on ${g}`],
    [C('accent'), g, 4.5, `accent (links, icons) on ${g}`],
    [C('accent'), g, 3.0, `focus ring and primary plate on ${g} (1.4.11, 2.4.11)`],
    ...STATUS.map((s) => [C(s), g, 4.5, `${s} as a word (error line, status text) on ${g}`]),
    [C('seal'), g, 3.0, `rosette (engine seal) on ${g} (1.4.11)`],
    [C('team'), g, 3.0, `team tick on ${g} (1.4.11)`],
    [C('form'), g, 3.0, `form edge (1.5 px) on ${g} (1.4.11)`],
  ]),
  // The empty outline of an office nobody has verified: 3:1 on the sheet (the tokens' own target).
  [C('seal-off'), 'sheet', 3.0, 'empty outline on sheet (1.4.11)'],
  [C('seal-off'), 'surface', 3.0, 'empty outline on surface (1.4.11)'],
  [C('seal-ink'), C('seal'), 3.0, 'the rosette tick (seal-ink) on the seal (1.4.11)'],

  // The menu: its words and marks on the rail, and the filed tab (rail-on = sheet).
  [C('rail-ink'), 'rail', 7.0, 'menu ink on the rail'],
  [C('rail-mute'), 'rail', 4.5, 'menu mute (labels, idle items) on the rail'],
  [C('accent'), 'rail', 3.0, 'focus ring on the rail (2.4.11)'],
  [C('rail-on-ink'), 'rail-on', 7.0, 'filed tab ink on its tab'],
  [C('accent'), 'rail-on', 4.5, 'filed tab green icon on its tab'],
  [C('rail-line'), 'rail', 1.1, 'menu hairline visible on the rail'],

  [C('accent-ink'), C('accent'), 4.5, 'accent-ink on accent (primary button, badge)'],
  [C('accent-ink'), C('accent-strong'), 4.5, 'accent-ink on accent-strong (primary button, hover)'],
  [C('accent'), 'rail', 3.0, 'primary button plate on the rail (1.4.11)'],
  [C('accent'), 'accent-soft', 4.5, 'accent chip word on accent-soft (.chip.accent, kicker icon)'],
  [C('ink'), 'accent-soft', 7.0, 'ink on accent-soft (a chosen row)'],

  ...STATUS.flatMap((s) => [
    ...PAGE.map((g) => ['--ink', `--${s}-soft`, 4.5, `status pill word (ink) on ${s}-soft over ${g}`, g]),
    ...PAGE.map((g) => [C(s), `--${s}-soft`, 3.0, `status dot ${s} on its tint over ${g} (1.4.11)`, g]),
  ]),
]

/** Tag tints: the standard's fill (--ds-tag-fill, 14%) of each kind's colour, over each page ground. */
const tagChecks = (fill) => KINDS.flatMap((k) => {
  const tint = `color-mix(in srgb, var(${C(`k-${k}`)}) ${fill}%, transparent)`
  return PAGE.flatMap((g) => [
    [C('ink'), tint, 4.5, `tag word (ink) on k-${k} tint over ${g}`, g],
    [C('muted'), tint, 4.5, `tag origin (muted) on k-${k} tint over ${g}`, g],
    [C(`k-${k}`), tint, 3.0, `k-${k} shape on its tag tint over ${g} (1.4.11)`, g],
  ])
})

/*
 * The pairs the compact results print on their own translucent washes
 * (src/styles/compact.css), each composited
 * over the real background it sits on, not over one stand-in ground. The List
 * sits in a `.panel` (now an opaque surface); Cards are `surface-2`.
 * `[name, wash, on]`: `on` is a ground above or an earlier name here, so
 * washes stack the way the page paints them. compact.css still names its
 * colors by the old names; they are aliases of the design system's tokens, so
 * these rows read the same pairs the page paints.
 */
const CR_GROUNDS = [
  // .cr-orow[data-open] > .cr-oline: an open List row.
  ['cr-open', 'color-mix(in srgb, var(--accent-soft) 55%, transparent)', 'surface'],
  // .cr-oline:hover: a List row under the pointer.
  ['cr-hover', 'color-mix(in srgb, var(--surface-2) 45%, transparent)', 'surface'],
  // .cr-odet: the details panel, in a List row and in a card.
  ['cr-det-list', 'color-mix(in srgb, var(--bg) 50%, transparent)', 'surface'],
  ['cr-det-card', 'color-mix(in srgb, var(--bg) 50%, transparent)', 'surface-2'],
  // .cr-ptab li:hover inside a details panel.
  ['cr-ptab-list', 'color-mix(in srgb, var(--surface-2) 60%, transparent)', 'cr-det-list'],
  ['cr-ptab-card', 'color-mix(in srgb, var(--surface-2) 60%, transparent)', 'cr-det-card'],
  // .cr-age: the ages chip, on a card, a List row (shut and open).
  ['cr-age-card', 'color-mix(in srgb, var(--surface-2) 70%, transparent)', 'surface-2'],
  ['cr-age-list', 'color-mix(in srgb, var(--surface-2) 70%, transparent)', 'surface'],
  ['cr-age-open', 'color-mix(in srgb, var(--surface-2) 70%, transparent)', 'cr-open'],
  // .cr-age.cr-warn: the "Ages?" chip, in the same places.
  ['cr-warn-card', '--warn-soft', 'surface-2'],
  ['cr-warn-list', '--warn-soft', 'surface'],
  ['cr-warn-open', '--warn-soft', 'cr-open'],
  // .cr-mchip.cr-accent ("Formerly ...") inside Cards, and .cr-g-ico.
  ['cr-chip-card', '--accent-soft', 'surface-2'],
]
const CR_ROW_GROUNDS = ['cr-open', 'cr-hover']
const CR_DET_GROUNDS = ['cr-det-list', 'cr-det-card']
const CR_CHECKS = [
  ...['cr-age-card', 'cr-age-list', 'cr-age-open']
    .map((g) => ['--ink', g, 7.0, `ages chip word (ink) on surface-2 at 70% (${g})`]),
  ...['cr-warn-card', 'cr-warn-list', 'cr-warn-open']
    .map((g) => ['--warn', g, 4.5, `"Ages?" word (warn) on warn-soft (${g})`]),
  ...[...CR_ROW_GROUNDS, ...CR_DET_GROUNDS].flatMap((g) => [
    ['--ink', g, 7.0, `ink on ${g}`],
    ['--muted', g, 4.5, `muted (number keys, panel heads, the old faint) on ${g}`],
    ['--accent', g, 4.5, `accent (links, Full details) on ${g}`],
  ]),
  ...CR_ROW_GROUNDS.flatMap((g) => ['ok', 'no', 'unknown'].map((s) => [`--${s}`, g, 3.0, `new-patients dot ${s} on ${g} (1.4.11)`])),
  ...['cr-ptab-list', 'cr-ptab-card'].flatMap((g) => [
    ['--ink', g, 7.0, `ink on ${g} (a person row under the pointer)`],
    ['--muted', g, 4.5, `muted on ${g} (a person row under the pointer)`],
  ]),
  ['--accent', 'cr-chip-card', 4.5, 'accent chip word on accent-soft over surface-2 (.cr-mchip.cr-accent in Cards)'],
]

/* The open List row's number keys ("PH", "FX", shown in a narrow List) must
   be muted. The pair above is only true while compact.css says so, so the
   rule itself is checked here. */
const CR_OPEN_KEYS = /\.cr-orow\[data-open\][^{}]*\.cr-k\s*\{[^}]*color:\s*var\(--muted\)/

/** Hairlines are decorative at rest, but one that vanishes is a defect: the grid disappears. */
const VISIBLE = [
  [C('line'), 'surface', 1.1, 'line visible on surface'],
  [C('line'), 'sheet', 1.1, 'line visible on sheet'],
  // line on canvas is 1.09:1 in light (tokens.css): the design draws canvas edges with line-2, below.
  [C('line-2'), 'surface', 1.1, 'line-2 (rules, dividers) visible on surface'],
  [C('line-2'), 'canvas', 1.1, 'line-2 visible on canvas'],
]

/** Steps that must stay visually distinct. */
const SEPARATION = [
  [C('ink'), C('muted'), 1.5],
  [C('sheet'), C('canvas'), 1.03],
  [C('surface'), C('surface-2'), 1.03],
]

const verbose = process.argv.includes('-v')
const asJson = process.argv.includes('--json')
const rows = []
const fileRow = (label, ok, theme = 'both') => rows.push({ theme, label, ratio: ok ? 1 : 0, floor: 1, ok: !!ok })

for (const theme of THEMES) {
  const { tokens, colours, one } = resolverFor(theme)
  const ground = {}
  for (const [name, token] of Object.entries(GROUNDS)) {
    const list = colours(token)
    if (list.some((c) => c.a !== 1)) throw new Error(`theme "${theme}" ground ${name} (${token}) is translucent`)
    ground[name] = list
  }
  // The compact washes, each over every stop of what it sits on.
  for (const [name, wash, on] of CR_GROUNDS) {
    if (!ground[on]) throw new Error(`theme "${theme}" ${name} sits on unknown ground ${on}`)
    ground[name] = colours(wash).flatMap((c) => (c.a === 1 ? [c] : ground[on].map((g) => over(c, g))))
  }
  /** Background expression to the list of opaque colours it can paint. */
  const grounds = (bg, on) => {
    if (ground[bg]) return ground[bg]
    const list = colours(bg)
    return list.flatMap((c) => (c.a === 1 ? [c] : ground[on ?? 'surface'].map((g) => over(c, g))))
  }

  const fill = +parseFloat(tokens['--ds-tag-fill']).toFixed(2)
  for (const [fg, bg, floor, label, on] of [...CHECKS, ...tagChecks(fill), ...CR_CHECKS, ...VISIBLE]) {
    const f = one(fg)
    if (f.a !== 1) throw new Error(`theme "${theme}" ${fg} is translucent; foregrounds must be opaque`)
    const r = Math.min(...grounds(bg, on).map((g) => ratio(f, g)))
    rows.push({ theme, label, ratio: +r.toFixed(3), floor, ok: r >= floor })
  }
  for (const [a, b, floor] of SEPARATION) {
    const r = ratio(one(a), one(b))
    rows.push({ theme, label: `${a} vs ${b} must stay distinct`, ratio: +r.toFixed(3), floor, ok: r >= floor })
  }

  // The filed tab: the selected menu item is the page's own ground.
  fileRow('rail-on is the sheet (the filed tab touches the page with no line between them)', (() => { const a = one(C('rail-on')); const b = one(C('sheet')); return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a })(), theme)
  fileRow('glow is the app green only (the glow token is the accent\'s own hue)', (() => {
    const g = one(C('glow')); const a = one(C('accent'))
    return g.a < 1 && Math.abs(g.r - a.r) <= 1 && Math.abs(g.g - a.g) <= 1 && Math.abs(g.b - a.b) <= 1
  })(), theme)
}

{
  const compactCss = read('src/styles/compact.css')
  fileRow("compact.css prints an open List row's number keys in muted (the old faint is muted now)", CR_OPEN_KEYS.test(compactCss))
}

/*
 * The app's copies of the standard agree with it. Reads the files as they
 * ship; the checks are by name and value, so a hand edit to a copy, or a
 * tokens.css rebuilt without the copy following, fails the build.
 */
{
  const tokensCss = read('src/styles/tokens.css')
  const baseCss = read('src/styles/base.css')
  const indexCss = read('src/index.css')
  const tokenRules = parseRules(tokensCss)
  const baseRules = parseRules(baseCss)
  const indexRules = parseRules(indexCss)
  const themeBlock = (theme) => tokenRules.find((r) => r.atStack.length === 0 && r.selector.split(',').map((s) => s.trim()).includes(`[data-theme="${theme}"]`) && /color-scheme/.test(r.body))
  const themed = (theme) => Object.fromEntries(Object.entries(declarations(themeBlock(theme).body)).filter(([k]) => /^--ds-(color|elev)-/.test(k)))

  for (const theme of THEMES) {
    // base.css [data-theme-scope="x"]: the same --ds-color-* and --ds-elev-* list as tokens.css, key for key.
    const want = themed(theme)
    const scope = baseRules.find((r) => r.atStack.length === 0 && r.selector === `[data-theme-scope="${theme}"]`)
    const got = scope ? Object.fromEntries(Object.entries(declarations(scope.body)).filter(([k]) => /^--ds-(color|elev)-/.test(k))) : {}
    const wk = Object.keys(want), gk = Object.keys(got)
    const same = scope && wk.length === gk.length && wk.every((k) => got[k] === want[k])
    fileRow(`base.css [data-theme-scope="${theme}"] repeats tokens.css's ${theme} list key for key (${wk.length} keys)`, same, theme)
  }
  {
    // index.css print block: the light set, with no light, no wash and no shadow on paper.
    const want = themed('light')
    const print = indexRules.find((r) => r.selector === ':root:root:root' && r.atStack.includes('@media print'))
    const got = print ? declarations(print.body) : {}
    const off = new Set([C('glow'), C('scrim')])
    const ok = print && Object.keys(want).every((k) => {
      if (k.startsWith('--ds-elev-')) return got[k] === 'none'
      if (off.has(k)) return got[k] === 'transparent'
      return got[k] === want[k]
    })
    fileRow(`index.css print block paints the light set of --ds-* (${Object.keys(want).length} keys), with no glow, wash or shadow`, ok)
  }
  {
    // The rem type scale is the standard's px sizes / 16.
    const alias = baseRules.find((r) => r.atStack.length === 0 && r.selector === ':root, [data-theme-scope]')
    const d = alias ? declarations(alias.body) : {}
    const ds = declarations(tokenRules[0].body)
    const px = (rem) => Math.round(parseFloat(rem) * 16 * 1000) / 1000
    const want = (n) => parseFloat(ds[`--ds-type-size-${n}`])
    const sizes = [12, 13, 14, 15, 16, 17, 19, 22, 26, 32, 38, 44, 56]
    const bad = sizes.filter((n) => px(d[`--fs-${n}`]) !== want(n))
    if (px(d['--fs-11']) !== want(12)) bad.push('11 (retired: micro is 12)')
    if (px(d['--fs-34']) !== want(32)) bad.push('34 (retired: 32)')
    fileRow(`--fs-* are the standard's px sizes / 16${bad.length ? ` (wrong: ${bad.join(', ')})` : ''}`, !bad.length)
    fileRow('--font is the standard\'s face (--ds-font-ui starts with Familjen Grotesk)', /^"Familjen Grotesk"/.test(ds['--ds-font-ui'] ?? '') && d['--font'] === 'var(--ds-font-ui)')
  }
  {
    // The face ships from our own origin.
    const face = /@font-face\s*\{[^}]*Familjen Grotesk[^}]*\/fonts\/familjen-grotesk-latin-wght-normal\.woff2/.test(baseCss)
    fileRow('base.css declares @font-face Familjen Grotesk from /fonts/familjen-grotesk-latin-wght-normal.woff2', face)
    fileRow('public/fonts has each woff2 and its license', existsSync(new URL('../public/fonts/familjen-grotesk-latin-wght-normal.woff2', import.meta.url)) && existsSync(new URL('../public/fonts/LICENSE-familjen-grotesk.txt', import.meta.url)))
  }
  {
    // Nothing of the old face, the old green glow or the old import is left.
    const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const files = ['src/main.tsx', 'src/index.css', 'src/styles/tokens.css', 'src/styles/base.css', 'src/styles/shell.css', 'src/styles/compact.css', 'src/styles/boot.css', 'src/styles/vocab-pickers.css', 'src/styles/search-tags.css']
    const stale = /Plus Jakarta|fontsource|wght-italic|127a3e|18,\s*122,\s*62|<Aurora/i
    const hit = files.filter((f) => stale.test(strip(read(f))))
    fileRow(`no Plus Jakarta, fontsource, italic import, old #127a3e glow or <Aurora /> in the app's CSS or main.tsx${hit.length ? ` (found in ${hit.join(', ')})` : ''}`, !hit.length)
  }
}

const failures = rows.filter((r) => !r.ok)
// exitCode, not exit(): exit() cuts a piped stdout off at 64 KB.
process.exitCode = failures.length ? 1 : 0
if (asJson) {
  console.log(JSON.stringify({ total: rows.length, failed: failures.length, themes: THEMES, failures, rows }, null, 1))
} else {
  if (verbose) {
    for (const r of rows) {
      console.log(`${r.ok ? '  ok' : 'FAIL'}  ${r.theme.padEnd(6)} ${r.ratio.toFixed(2).padStart(6)}  (>=${r.floor})  ${r.label}`)
    }
  }
  if (failures.length) {
    console.error(`\n${failures.length} of ${rows.length} contrast checks FAILED:\n`)
    for (const f of failures) {
      console.error(`  ${f.theme.padEnd(6)} ${f.ratio.toFixed(3).padStart(6)} < ${f.floor}   ${f.label}`)
    }
  } else {
    console.log(`${rows.length} contrast checks passed across ${THEMES.length} themes.`)
  }
}
