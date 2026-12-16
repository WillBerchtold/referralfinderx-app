/**
 * node --test scripts/screens/layout-check.test.mjs
 *
 * The layout check's `visible()` and its text walk must not read only an
 * element's own opacity, or text under an opacity-0 parent counts as visible
 * (a false text-overlap). Opacity is not inherited:
 * the computed opacity of the child is 1, so every ancestor is walked.
 * Needs SCREENS_BROWSER (or the platform default in paths.mjs) and puppeteer-core
 * (see paths.mjs), as every screen script does.
 */
import { existsSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { BROWSER, loadPuppeteer } from './paths.mjs'
import { measure } from './layout-check.mjs'

const CSS = `
  * { box-sizing: border-box; margin: 0; }
  body { font: 16px/1.4 sans-serif; }
  main { height: 300px; overflow-y: auto; overflow-x: hidden; }
  .stack { position: relative; height: 24px; }
  .stack > * { position: absolute; left: 0; top: 0; }
`
const page = (body) => `<!doctype html><html><head><style>${CSS}</style></head><body><main>${body}</main></body></html>`
const overlaps = (v) => v.filter((x) => x.kind === 'text-overlap')

const browserPath = BROWSER
const haveBrowser = existsSync(browserPath)

describe('layout-check reads inherited opacity', { skip: haveBrowser ? false : `no browser at ${browserPath}` }, () => {
  let browser
  let tab
  before(async () => {
    browser = await loadPuppeteer().launch({ executablePath: browserPath, headless: 'new' })
    tab = await browser.newPage()
    await tab.setViewport({ width: 400, height: 700 })
  })
  after(async () => { await browser?.close() })
  const run = async (body) => {
    await tab.setContent(page(body))
    return tab.evaluate(measure, { banned: [], review: [], railCheck: false })
  }

  it('two texts at one place are an overlap', async () => {
    const v = await run('<div class="stack"><p>First words here</p><p>Second words here</p></div>')
    assert.equal(overlaps(v).length, 1, JSON.stringify(v))
  })

  it('text under an opacity-0 parent is hidden: no overlap with the text over it', async () => {
    const v = await run('<div class="stack"><p>First words here</p><div style="opacity:0"><p>Second words here</p></div></div>')
    assert.deepEqual(overlaps(v), [], JSON.stringify(v))
  })

  it('any ancestor counts, however far up', async () => {
    const v = await run('<div class="stack"><p>First words here</p><div style="opacity:0"><section><div><span>Second words here</span></div></section></div></div>')
    assert.deepEqual(overlaps(v), [], JSON.stringify(v))
  })

  it('an element itself at opacity 0 is still hidden', async () => {
    const v = await run('<div class="stack"><p>First words here</p><p style="opacity:0">Second words here</p></div>')
    assert.deepEqual(overlaps(v), [], JSON.stringify(v))
  })

  it('a partly faded ancestor is still visible (only 0 hides)', async () => {
    const v = await run('<div class="stack"><p>First words here</p><div style="opacity:.5"><p>Second words here</p></div></div>')
    assert.equal(overlaps(v).length, 1, JSON.stringify(v))
  })
})
