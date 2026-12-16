/**
 * Shared CSS reading for the screen checks (dev-only, not shipped).
 *
 *   parseRules(css)       every rule block with its selector, body, line and the
 *                         at-rules it sits inside (@media, @layer ...)
 *   isTokenSelector(sel)  true for a token block's selector: `:root`,
 *                         `:root[data-*]`, `[data-theme-scope...]`, `html`
 *   themeTokens(theme)    the custom properties one theme resolves to, read
 *                         from the generated src/styles/tokens.css (the
 *                         design system's --ds-* values), then the alias and
 *                         scope blocks of src/styles/base.css and the
 *                         extension blocks of src/index.css (top level only --
 *                         print is not a theme)
 */
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { ROOT } from './paths.mjs'

/** Blank out comments while keeping line numbers (newlines survive). */
export function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

/**
 * A small brace walker. Returns leaf rule blocks (a block whose body has no
 * nested block) as { selector, body, line, atStack, start, end }, with `start`
 * and `end` the character offsets of the body.
 */
export function parseRules(rawCss) {
  const css = stripCssComments(rawCss)
  const out = []
  const stack = [] // { header, start, line, hasChild }
  let segStart = 0
  let line = 1
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (ch === '\n') { line++; continue }
    if (ch === '{') {
      const header = css.slice(segStart, i).trim()
      if (stack.length) stack[stack.length - 1].hasChild = true
      stack.push({ header, start: i + 1, line: firstLineOf(css, segStart, i, line), hasChild: false })
      segStart = i + 1
    } else if (ch === '}') {
      const top = stack.pop()
      if (top && !top.hasChild) {
        out.push({
          selector: top.header.replace(/\s+/g, ' ').trim(),
          body: css.slice(top.start, i),
          line: top.line,
          atStack: stack.map((s) => s.header.replace(/\s+/g, ' ').trim()),
          start: top.start,
          end: i,
        })
      }
      segStart = i + 1
    } else if (ch === ';' && stack.length === 0) {
      segStart = i + 1 // top-level @import / @charset
    }
  }
  return out
}

function firstLineOf(css, from, to, lineAtTo) {
  // line number of the first non-space character of the header
  const seg = css.slice(from, to)
  const lead = seg.length - seg.trimStart().length
  const before = seg.slice(0, lead)
  const newlinesInSeg = (seg.match(/\n/g) || []).length
  const newlinesBeforeHeader = (before.match(/\n/g) || []).length
  return lineAtTo - newlinesInSeg + newlinesBeforeHeader
}

export function isTokenSelector(selector) {
  if (!selector || selector.startsWith('@')) return false
  return selector.split(',').every((s) => /^\s*(:root|html|\[data-(theme|theme-scope|density)(=[^\]]*)?\])(\[[^\]]*\]|:not\([^)]*\))*\s*$/.test(s))
}

export function declarations(body) {
  const out = {}
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1].trim()] = m[2].trim()
  return out
}

/**
 * Token map for one theme ('dark' | 'light'), resolved the way the cascade
 * does: every bare-`:root` block first (tokens.css's raw palettes and its
 * light base, the theme-free alias, measurement and derived blocks), then the
 * blocks that name the theme (`[data-theme="x"]` in tokens.css,
 * `[data-theme-scope="x"]` in base.css), which out-rank `:root` by
 * specificity. Print and the system-dark @media block are not read.
 */
export function themeTokens(theme) {
  const files = [join(ROOT, 'src', 'styles', 'tokens.css'), join(ROOT, 'src', 'styles', 'base.css'), join(ROOT, 'src', 'index.css')]
  const base = []
  const named = []
  for (const file of files) {
    let css
    try { css = readFileSync(file, 'utf8') } catch { continue }
    for (const rule of parseRules(css)) {
      if (rule.atStack.some((a) => a.startsWith('@media'))) continue
      if (!isTokenSelector(rule.selector)) continue
      const parts = rule.selector.split(',').map((s) => s.trim())
      const where = `${relative(ROOT, file).split(sep).join('/')}:${rule.line}`
      if (parts.includes(`:root[data-theme="${theme}"]`) || parts.includes(`[data-theme="${theme}"]`) || parts.includes(`[data-theme-scope="${theme}"]`)) {
        named.push({ where, decl: declarations(rule.body) })
      } else if (parts.includes(':root')) {
        base.push({ where, decl: declarations(rule.body) })
      }
    }
  }
  const tokens = {}
  for (const b of [...base, ...named]) Object.assign(tokens, b.decl)
  return { tokens, sources: [...base, ...named].map((b) => b.where) }
}
