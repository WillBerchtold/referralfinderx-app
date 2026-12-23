// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { escapeLiterals, escapeRaw } from './escape-literal-slashes.mjs'
import { scriptHits } from './check-comments.mjs'

/**
 * The post-build escape
 * step writes `//`, `/*` and `*\/` inside string and untagged template
 * literals in an equivalent escaped form, so ZAP's comment patterns stop
 * reading strings as comments. Values must be identical; a regular
 * expression's slashes are written as the equivalent \x2f only where its text
 * would read as a comment, and match the same; tagged templates are never
 * touched; anything else aborts.
 */

/** Run a snippet and return what it evaluates to (each snippet ends in an expression). */
const run = (code) => new Function(`return (${code})`)()

describe('escapeLiterals', () => {
  it('leaves string, template and nested template values unchanged, with no // or /* or */ left', () => {
    const cases = [
      '"http://www.w3.org/2000/svg"',
      "'/*'",
      '"a */ b /* c // d"',
      '`https://${"x"}//y`',
      '`/*${`//${"z"}*/`}*/`',
      '"\\\\//"', // an escaped backslash, then two slashes
      '"\\///"', // an escaped slash, then two slashes
      '"*/*"',
      '"//*//"',
    ]
    for (const src of cases) {
      const { code } = escapeLiterals(src)
      expect(run(code)).toBe(run(src))
      // Only the literal's own bytes are rewritten.
      expect(code).not.toMatch(/\/\/|\/\*|\*\//)
    }
  })

  it('leaves a String.raw tagged template untouched', () => {
    const src = 'String.raw`https://example.test/*x*/`'
    const { code, changed } = escapeLiterals(src)
    expect(code).toBe(src)
    expect(changed).toBe(0)
    expect(run(code)).toBe('https://example.test/*x*/')
  })

  it('leaves a tagged template with substitutions untouched', () => {
    const src = '((s, ...v) => s.raw.join("|"))`a//${1}b/*${2}*/c`'
    expect(escapeLiterals(src).code).toBe(src)
  })

  it('leaves a regular expression with no // or /* in its text untouched', () => {
    const src = '[/^a\\/b$/.test("a/b"), /x*/.test("xx"), /[/]/.test("/")]'
    const { code, changed } = escapeLiterals(src)
    expect(code).toBe(src)
    expect(changed).toBe(0)
  })

  it('writes the slashes of a regular expression ZAP would misread as \\x2f; every match is the same', () => {
    // /^https?:\/\// ends in "//"; /^\/*/ holds "/*"; a class may hold a bare slash.
    const regexes = ['/^https?:\\/\\//i', '/^\\/*/', '/\\/\\//g', '/[\\\\/]\\//', '/\\//u', '/[/*]x\\//u', '/[\\/*]x\\//v']
    const inputs = ['https://a.test', 'HTTP://A', 'http:/x', '//lead', '/', 'a//b', '\\/', '*x/', 'x', '']
    for (const re of regexes) {
      const { code, changed } = escapeLiterals(re)
      expect(changed).toBe(1)
      expect(code).not.toMatch(/\/\/|\/\*/)
      expect(code).toContain('\\x2f')
      const before = run(re)
      const after = run(code)
      expect(after.flags).toBe(before.flags)
      for (const input of inputs) {
        before.lastIndex = 0
        after.lastIndex = 0
        expect(String(input.match(after))).toBe(String(input.match(before)))
      }
    }
  })

  it('leaves code with nothing to escape byte for byte', () => {
    const src = 'const a = "plain", b = `t${a}`; a + b'
    expect(escapeLiterals(src)).toEqual({ code: src, changed: 0 })
  })

  it('stops on a file that does not parse', () => {
    expect(() => escapeLiterals('const = "http://a.test"')).toThrow(/does not parse/)
  })

  it('clears the hits ZAP\'s patterns found in a bundle-like line', () => {
    const src = 'const s="http://www.w3.org/2000/svg";switch(t){case`select`:x()};const r=[{path:"/*"}];const re=/^\\/*/;const h=/^https?:\\/\\//.test(u)?`user`:`from`'
    expect(scriptHits(src).length).toBeGreaterThan(0)
    const { code } = escapeLiterals(src)
    expect(scriptHits(code)).toEqual([])
  })
})

describe('escapeRaw', () => {
  it('escapes only a slash or star that would pair up', () => {
    expect(escapeRaw('a/b*c')).toBe('a/b*c')
    expect(escapeRaw('//')).toBe('/\\/')
    expect(escapeRaw('/*')).toBe('/\\*')
    expect(escapeRaw('*/')).toBe('*\\/')
    expect(escapeRaw('///')).toBe('/\\/\\/')
  })
})
