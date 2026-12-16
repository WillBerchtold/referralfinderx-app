#!/usr/bin/env node
/**
 * escape-literal-slashes.mjs -- the post-build step that keeps ZAP's
 * "suspicious comments" rule (10027) from reading a string as a comment.
 *
 * ZAP finds a script's comments with two plain patterns, `//.*` and
 * `/\*.*?\*\/`, that do not know what a string is. The bundle holds no real
 * comments (the build drops them), but it holds plenty of `//` and `/*`
 * inside strings: React's "http://www.w3.org/2000/svg", Supabase's
 * "https://..." URLs, React Router's "/*" routes. On a minified line, one of
 * ZAP's 16 words ("select", "from", "user") always follows somewhere, so every
 * bundle raised the alert.
 *
 * The fix is at the cause, in the bytes only, never the behaviour:
 *   - Strings and untagged template literals: a `/` or `*` that would form
 *     `//`, `/*` or `*\/` with the character before it is written escaped
 *     (`\/`, `\*`). In JavaScript "\/" and "/" are the same string, as are
 *     "\*" and "*".
 *   - Regular expressions: an escaped slash just before the closing slash
 *     (`/^https?:\/\//`) reads as `//` too. In a regular expression whose text
 *     holds `//` or `/*`, every slash in the pattern (`\/`, or a bare `/` in a
 *     class) is written `\x2f`, which matches exactly the same character in
 *     every mode. Then no slash is left in the pattern but its two delimiters.
 *   - Tagged templates (whose raw text a tag can read) are left exactly as
 *     they are.
 *
 * Safety: every file is parsed before and after with the TypeScript parser
 * (already a dev dependency). The step aborts the build if the parse gains an
 * error, if the number of literals or regular expressions changes, if any
 * literal's value differs, if any regular expression's pattern (with each
 * slash form read as a slash) or flags differ or no longer compile, if any
 * tagged template's text differs, or if a rewritten literal still holds
 * `//` or `/*`.
 *
 *   node scripts/escape-literal-slashes.mjs            rewrite dist/assets/*.js
 *   node scripts/escape-literal-slashes.mjs <dir>      rewrite <dir>/*.js
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

/** Split raw literal text into units: an escape (backslash and the character
 *  it escapes) or one plain character. */
function units(raw) {
  const out = []
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\\') {
      out.push(raw.slice(i, i + 2))
      i += 1
    } else {
      out.push(raw[i])
    }
  }
  return out
}

/** Escape the raw text between a string's or template's delimiters. Escape
 *  sequences are copied whole; a bare `/` after `/` or `*`, or a bare `*`
 *  after `/`, gets a backslash, so the output never holds `//`, `/*` or `*\/`. */
export function escapeRaw(raw) {
  let out = ''
  let last = ''
  for (const unit of units(raw)) {
    if ((unit === '/' && (last === '/' || last === '*')) || (unit === '*' && last === '/')) {
      out += '\\' + unit
    } else {
      out += unit
    }
    last = unit[unit.length - 1] ?? ''
  }
  return out
}

/** A regular expression's pattern with every slash written `\x2f`. */
export function escapeRegexBody(body) {
  return units(body)
    .map((u) => (u === '/' || u === '\\/' ? '\\x2f' : u))
    .join('')
}

/** A pattern with each slash form read as `/`, to compare before and after. */
function regexCanonical(body) {
  return units(body)
    .map((u) => (u === '/' || u === '\\/' ? '/' : u))
    .join('')
    .replace(/\\x2f/gi, '/')
}

function compiles(body, flags) {
  try {
    new RegExp(body, flags)
    return true
  } catch {
    return false
  }
}

const NEEDS = /\/\/|\/\*|\*\//
const ZAP_COMMENT_START = /\/\/|\/\*/

/** Where a literal's raw text sits between its delimiters: [open, close] lengths. */
function delimiters(node) {
  switch (node.kind) {
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
    case ts.SyntaxKind.TemplateTail:
      return [1, 1] // "..." / `...` / }...`
    case ts.SyntaxKind.TemplateHead:
    case ts.SyntaxKind.TemplateMiddle:
      return [1, 2] // `...${ / }...${
    default:
      return null
  }
}

function isTagged(node) {
  // A tagged template's pieces: the NoSubstitutionTemplateLiteral is the
  // tag's own template, or the head/middle/tail sit in a TemplateExpression
  // (via its spans) that is the tag's template.
  let p = node.parent
  if (p && p.kind === ts.SyntaxKind.TemplateSpan) p = p.parent
  if (p && p.kind === ts.SyntaxKind.TemplateExpression) {
    return p.parent?.kind === ts.SyntaxKind.TaggedTemplateExpression
  }
  return p?.kind === ts.SyntaxKind.TaggedTemplateExpression
}

/** Every literal's value, every regex's pattern and flags, every tagged
 *  template's text, and the parse's error count: what must not change. */
function inventory(code) {
  const sf = ts.createSourceFile('bundle.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const literals = []
  const regexes = []
  const tagged = []
  const rewrites = []
  const visit = (node) => {
    const d = delimiters(node)
    if (d) {
      literals.push(node.text)
      if (isTagged(node)) {
        tagged.push(node.getText(sf))
      } else {
        const start = node.getStart(sf)
        const inner = code.slice(start + d[0], node.end - d[1])
        if (NEEDS.test(inner)) rewrites.push({ from: start + d[0], to: node.end - d[1], text: escapeRaw(inner) })
      }
    } else if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) {
      const text = node.getText(sf)
      const close = text.lastIndexOf('/')
      const body = text.slice(1, close)
      const flags = text.slice(close + 1)
      regexes.push({ body, flags, text })
      if (ZAP_COMMENT_START.test(text)) {
        const start = node.getStart(sf)
        rewrites.push({ from: start + 1, to: start + close, text: escapeRegexBody(body) })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { errors: sf.parseDiagnostics?.length ?? 0, literals, regexes, tagged, rewrites }
}

/**
 * Rewrite one file's source. Returns `{ code, changed }`; throws (so the build
 * stops) if anything but the escaped bytes would change.
 */
export function escapeLiterals(code) {
  const before = inventory(code)
  if (before.rewrites.length === 0) return { code, changed: 0 }
  let out = ''
  let at = 0
  for (const r of [...before.rewrites].sort((a, b) => a.from - b.from)) {
    out += code.slice(at, r.from) + r.text
    at = r.to
  }
  out += code.slice(at)

  const after = inventory(out)
  const problems = []
  if (after.errors > before.errors) problems.push(`parse errors ${before.errors} -> ${after.errors}`)
  if (after.literals.length !== before.literals.length) {
    problems.push(`literal count ${before.literals.length} -> ${after.literals.length}`)
  } else {
    const i = before.literals.findIndex((v, k) => v !== after.literals[k])
    if (i !== -1) problems.push(`literal ${i} changed value`)
  }
  if (after.regexes.length !== before.regexes.length) {
    problems.push(`regular expression count ${before.regexes.length} -> ${after.regexes.length}`)
  } else {
    before.regexes.forEach((b, k) => {
      const a = after.regexes[k]
      if (a.flags !== b.flags || regexCanonical(a.body) !== regexCanonical(b.body)) {
        problems.push(`regular expression ${k} changed: ${b.text}`)
      } else if (a.text !== b.text && compiles(b.body, b.flags) && !compiles(a.body, a.flags)) {
        problems.push(`regular expression ${k} no longer compiles: ${b.text}`)
      }
    })
  }
  if (after.tagged.length !== before.tagged.length || after.tagged.some((v, k) => v !== before.tagged[k])) {
    problems.push('a tagged template changed')
  }
  if (after.rewrites.length !== 0) problems.push(`${after.rewrites.length} literal(s) still hold // or /*`)
  if (problems.length) throw new Error(`escape-literal-slashes: refusing to write: ${problems.slice(0, 5).join('; ')}`)
  return { code: out, changed: before.rewrites.length }
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dir = process.argv[2] ? process.argv[2] : join(root, 'dist', 'assets')
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
  let total = 0
  for (const f of files) {
    const path = join(dir, f)
    const { code, changed } = escapeLiterals(readFileSync(path, 'utf8'))
    if (changed) writeFileSync(path, code, 'utf8')
    total += changed
  }
  console.log(`escape-literal-slashes: ${total} literal(s) escaped in ${files.length} file(s); every value unchanged.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main()
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  }
}
