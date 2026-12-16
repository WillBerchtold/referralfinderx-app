// @vitest-environment node
import { afterEach, describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WORDS, checkDir, commentsInDir, cssComments, htmlComments, jsComments, realComments, htmlHits, scriptHits } from './check-comments.mjs'

/**
 * The build guard runs ZAP's own suspicious-comment patterns and words (rule
 * 10027) over the built files and fails the build on any hit. It also fails
 * on any real comment in a built script, stylesheet or page.
 */

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-comments.mjs')
const dirs = []
function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'rfx-check-comments-'))
  dirs.push(dir)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}
/** The script's exit code on a folder. */
function exitCode(dir) {
  try {
    execFileSync(process.execPath, [SCRIPT, dir], { stdio: 'pipe' })
    return 0
  } catch (e) {
    return e.status
  }
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('check-comments', () => {
  it('has ZAP\'s 16 words', () => {
    expect(WORDS).toHaveLength(16)
  })

  it('reads a // or /* in a string as ZAP does, whole word, any case', () => {
    expect(scriptHits('var a="http://x.test";select(1)')).toEqual([{ word: 'SELECT', comment: '//x.test";select(1)' }])
    expect(scriptHits('a="/*";b=/x*/')).toEqual([])
    expect(scriptHits('a="/*";b="from";c="*/"')).toHaveLength(1)
    expect(scriptHits('// selected users')).toEqual([]) // not whole words
    expect(scriptHits('/* Todo later */')).toHaveLength(2)
  })

  it('reads an HTML page\'s comments and its inline scripts', () => {
    expect(htmlHits('<p>select from</p><!-- a note for every user -->')).toHaveLength(1)
    expect(htmlHits('<script>var a="//db"</script>')).toHaveLength(1)
    expect(htmlHits('<p>where</p><script>var a=1</script>')).toEqual([])
  })

  it('fails on a folder with a hit, and passes a clean one', () => {
    const bad = fixture({ 'assets/index-x.js': 'const u="https://example.test/where";\n', 'index.html': '<p>ok</p>' })
    expect(checkDir(bad)).toHaveLength(1)
    expect(exitCode(bad)).toBe(1)
    const badHtml = fixture({ 'index.html': '<!-- TODO -->' })
    expect(exitCode(badHtml)).toBe(1)
    const good = fixture({ 'assets/index-x.js': 'const u="https:/\\/example.test/where";\n', 'index.html': '<p>where</p>' })
    expect(checkDir(good)).toEqual([])
    expect(exitCode(good)).toBe(0)
  })

  it('finds real comments in scripts, and only real ones', () => {
    expect(jsComments('var a = 1; // a note\n')).toHaveLength(1)
    expect(jsComments('/* block */ var a = 1;')).toHaveLength(1)
    expect(jsComments('var u = "https://a.example/x"; var v = \'//\';')).toEqual([])
    expect(jsComments('var t = `a // b ${ "/*" } c`; var r = /\\/\\/ x[/*]/g;')).toEqual([])
    expect(jsComments('var t = `${ {a: 1}.a /* in */ }`;')).toHaveLength(1)
    expect(jsComments('var d = a / b / c; // after\n')).toEqual([{ index: 19, text: '// after' }])
    expect(jsComments('if (x) return /\\/*/.test(y);')).toEqual([])
    expect(jsComments('x = y++ / 2 /* half */')).toHaveLength(1)
  })

  it('finds comments in stylesheets and pages', () => {
    expect(cssComments('a { content: "/* not */"; } /* a note */')).toHaveLength(1)
    expect(cssComments('a { background: url(https://a.example/x.png); }')).toEqual([])
    expect(htmlComments('<p>x</p><!-- layout note -->')).toHaveLength(1)
    expect(htmlComments('<script>var u = "<!-- not -->"; // note\n</script><style>/* s */</style>').map((c) => c.kind))
      .toEqual(['inline script', 'inline style'])
    expect(htmlComments('<p>a // b /* c */</p>')).toEqual([])
    expect(realComments('x.css', 'a{}\n/* two */')).toEqual([{ line: 2, kind: 'style', text: '/* two */' }])
    expect(realComments('x.png', '/* not text */')).toEqual([])
  })

  it('fails the build on any comment, with or without ZAP\'s words', () => {
    const js = fixture({ 'assets/index-x.js': 'const a=1;/* plain words only */\n', 'index.html': '<p>ok</p>' })
    expect(checkDir(js)).toEqual([])
    expect(commentsInDir(js)).toHaveLength(1)
    expect(exitCode(js)).toBe(1)
    expect(exitCode(fixture({ 'index.html': '<!-- layout note --><p>ok</p>' }))).toBe(1)
    expect(exitCode(fixture({ 'assets/index-x.css': 'a{color:red}/* note */' }))).toBe(1)
    const clean = fixture({ 'assets/index-x.js': 'const u="https:/\\/example.test/x",r=/\\/\\//g;\n', 'assets/a.css': 'a{b:"/*"}', 'index.html': '<p>// not a comment</p>' })
    expect(commentsInDir(clean)).toEqual([])
    expect(exitCode(clean)).toBe(0)
  })
})

