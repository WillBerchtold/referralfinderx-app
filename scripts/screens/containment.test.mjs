/**
 * node --test scripts/screens/containment.test.mjs
 *
 * The containment check against small pages built to break each rule once
 * (and the shapes it must leave alone), in one headless browser. Needs
 * SCREENS_BROWSER (or the platform default in paths.mjs) and puppeteer-core from
 * SCREENS_PUPPETEER_DIR, as every screen script does; the size parser
 * tests need neither.
 */
import { existsSync, readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { BROWSER, loadPuppeteer } from './paths.mjs'
import { SIZE_SETS, parseSize, resolveSizes, sizeTag } from './browser.mjs'
import { CONTAINMENT_FAIL, CONTAINMENT_REPORT, CONTAINMENT_TRUNCATED, containment, containmentExpression } from './containment.mjs'

describe('sizes', () => {
  it('reads WxH and WxH@Z', () => {
    assert.deepEqual(parseSize('390x844'), { w: 390, h: 844, zoom: null })
    assert.deepEqual(parseSize('390x844@125'), { w: 390, h: 844, zoom: 125 })
    assert.throws(() => parseSize('390by844'))
    assert.equal(sizeTag('390x844@125'), '390x844@125')
  })
  it('expands sets, mixes sets and sizes, drops repeats', () => {
    assert.deepEqual(SIZE_SETS.containment, ['1920x1080', '1280x960', '1024x768', '390x844'])
    assert.deepEqual(SIZE_SETS.stress, ['360x780', '390x844@125'])
    const all = resolveSizes('five,stress')
    assert.equal(all.length, 8)
    assert.ok(all.includes('390x844@125') && all.includes('1920x1080'))
    assert.deepEqual(resolveSizes('containment,390x844,360x780'), ['1920x1080', '1280x960', '1024x768', '390x844', '360x780'])
  })
})

describe('the cap on listed fails', () => {
  it('a truncated list is its own kind, listed with neither the rule fails nor the listed-only kinds', () => {
    assert.equal(CONTAINMENT_TRUNCATED, 'containment-truncated')
    assert.ok(!CONTAINMENT_FAIL.includes(CONTAINMENT_TRUNCATED) && !CONTAINMENT_REPORT.includes(CONTAINMENT_TRUNCATED))
  })
  it('both callers fail a run that carries it', () => {
    const ui = readFileSync(new URL('../ui-check.mjs', import.meta.url), 'utf8')
    assert.match(ui, /CONTAIN_FAIL = new Set\(\[\.\.\.CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED\]\)/)
    const layout = readFileSync(new URL('./layout-check.mjs', import.meta.url), 'utf8')
    assert.match(layout, /FAIL_EVERYWHERE = new Set\(\[[^\]]*\.\.\.CONTAINMENT_FAIL, CONTAINMENT_TRUNCATED\]\)/)
  })
})

const CSS = `
  * { box-sizing: border-box; margin: 0; }
  body { font: 16px/1.4 sans-serif; width: 400px; }
  main { width: 400px; overflow-x: hidden; overflow-y: auto; height: 600px; }
  .panel { border: 1px solid #888; padding: 12px; width: 300px; }
  .row { display: flex; align-items: center; gap: 8px; }
  .wrap { flex-wrap: wrap; }
  .btn { white-space: nowrap; padding: 0 12px; border: 1px solid; }
  .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`
const page = (body) => `<!doctype html><html><head><style>${CSS}</style></head><body><main>${body}</main></body></html>`
const kinds = (v) => v.map((x) => x.kind).sort()

const browserPath = BROWSER
const haveBrowser = existsSync(browserPath)

describe('containment in a page', { skip: haveBrowser ? false : `no browser at ${browserPath}` }, () => {
  let browser
  let tab
  before(async () => {
    browser = await loadPuppeteer().launch({ executablePath: browserPath, headless: 'new' })
    tab = await browser.newPage()
    await tab.setViewport({ width: 400, height: 700 })
  })
  after(async () => { await browser?.close() })
  const run = async (body, opts = {}) => { await tab.setContent(page(body)); return tab.evaluate(containment, opts) }

  it('flags the Clinics row: nowrap buttons past the panel and cut by main', async () => {
    const v = await run(`<div class="panel"><div class="row"><div>Comprehensive</div>
      <div class="row"><button class="btn">View only, please</button><button class="btn">Maintenance mode</button></div></div></div>`)
    assert.ok(v.some((x) => x.kind === 'past-box' && /past its panel/.test(x.detail)), JSON.stringify(v))
    assert.ok(v.every((x) => x.px >= 0))
  })

  it('flags content main cuts off, naming main', async () => {
    const v = await run('<div style="width:520px">wide</div>')
    const hidden = v.find((x) => x.kind === 'hidden-overflow')
    assert.ok(hidden && /^main/.test(hidden.el) && hidden.px >= 119, JSON.stringify(v))
  })

  it('passes the same row once it wraps (an ActionRow)', async () => {
    const v = await run(`<div class="panel"><div class="row wrap"><div style="min-width:0;flex:1 1 12rem">Comprehensive Community Health</div>
      <div class="row wrap" style="margin-left:auto"><button class="btn">View only</button><button class="btn">Maintenance</button></div></div></div>`)
    assert.deepEqual(kinds(v), [], JSON.stringify(v))
  })

  it('"..." with the full text on hover is allowed; without it, it fails', async () => {
    const name = 'Northwyn Valley Neurodevelopmental and Behavioral Pediatrics Associates'
    const ok = await run(`<div class="panel"><div class="truncate" title="${name}">${name}</div></div>`)
    assert.deepEqual(kinds(ok), ['cut-text-allowed'], JSON.stringify(ok))
    const bad = await run(`<div class="panel"><div class="truncate">${name}</div></div>`)
    assert.deepEqual(kinds(bad), ['cut-text'], JSON.stringify(bad))
  })

  it('an aria-label alone is not hover text: "..." with only an aria-label fails', async () => {
    const v = await run(`<div class="panel"><button style="display:flex;width:200px" aria-label="Town or county, Anywhere"><span class="truncate">Northern Wisconsin Neurodevelopmental</span></button></div>`)
    assert.deepEqual(kinds(v), ['cut-text'], JSON.stringify(v))
    assert.match(v[0].detail, /no title/)
    const ok = await run(`<div class="panel"><button style="display:flex;width:200px" aria-label="Town or county, Anywhere"><span class="truncate" title="Northern Wisconsin Neurodevelopmental">Northern Wisconsin Neurodevelopmental</span></button></div>`)
    assert.deepEqual(kinds(ok), ['cut-text-allowed'], JSON.stringify(ok))
  })

  it('text cut with no "..." fails', async () => {
    const v = await run('<div class="panel"><div style="overflow:hidden;white-space:nowrap">Comprehensive Pediatric Rehabilitation and Developmental Therapy Center</div></div>')
    assert.deepEqual(kinds(v), ['cut-text'], JSON.stringify(v))
  })

  it('a nowrap label running past its own box fails', async () => {
    const v = await run('<div class="panel"><div style="width:120px;white-space:nowrap">Suggest a change for these 128 offices</div></div>')
    assert.ok(v.some((x) => x.kind === 'past-box' && /own box/.test(x.detail)), JSON.stringify(v))
  })

  it('leaves MetaLine, .sr-only, aria-hidden, data-clip-ok and a negative-margin icon alone', async () => {
    const v = await run(`<div class="panel">
      <span style="display:block;min-width:0;overflow-x:clip"><span class="-ml-[1.4375rem]" style="display:flex;margin-left:-1.4375rem"><span aria-hidden="true">•</span><span>Meta line</span></span></span>
      <span class="sr-only">A long screen-reader-only sentence that is far wider than one pixel</span>
      <div style="overflow:hidden"><span aria-hidden="true" style="display:block;width:600px">decoration</span></div>
      <div data-clip-ok style="overflow:hidden"><div style="width:600px">deliberately clipped</div></div>
      <div class="row"><span>Title</span><span style="margin-right:-8px;width:40px;display:block;margin-left:auto">x</span></div>
    </div>`)
    assert.deepEqual(kinds(v), [], JSON.stringify(v))
  })

  it('a bare grid column widened by one child flags the child (and its siblings carried with it)', async () => {
    const v = await run(`<div class="panel" style="display:grid;gap:8px"><div class="row"><button class="btn">Recent searches here</button><button class="btn">Saved searches here</button></div><div>Specialty</div></div>`)
    assert.ok(v.some((x) => x.kind === 'past-box' && /grid row/.test(x.detail)), JSON.stringify(v))
  })

  it('lists a button whose label breaks inside a word, never as a failure kind', async () => {
    const v = await run('<div class="panel"><button style="width:40px;overflow-wrap:anywhere">Maintenance</button></div>')
    assert.ok(v.some((x) => x.kind === 'broken-word'), JSON.stringify(v))
  })

  it('more allowed "..." than the limit cannot push a real past-box off the list', async () => {
    const name = 'Northwyn Valley Neurodevelopmental and Behavioral Pediatrics Associates'
    const cuts = Array.from({ length: 6 }, (_, i) => `<div class="truncate" title="${name} ${i}">${name} ${i}</div>`).join('')
    const v = await run(`<div class="panel">${cuts}<div style="width:120px;white-space:nowrap">Suggest a change for these 128 offices</div></div>`, { limit: 3 })
    assert.equal(v.filter((x) => x.kind === 'cut-text-allowed').length, 3, JSON.stringify(v))
    assert.ok(v.some((x) => x.kind === 'past-box' && /own box/.test(x.detail)), JSON.stringify(v))
    assert.ok(v.some((x) => x.kind === 'containment-report-truncated'), JSON.stringify(v))
    assert.ok(!v.some((x) => x.kind === CONTAINMENT_TRUNCATED), JSON.stringify(v))
  })

  it('more real fails than the limit ends with containment-truncated', async () => {
    const one = '<div class="panel"><div style="width:120px;white-space:nowrap">Suggest a change for these 128 offices</div></div>'
    const v = await run(one.repeat(4), { limit: 2 })
    assert.equal(v.filter((x) => CONTAINMENT_FAIL.includes(x.kind)).length, 2, JSON.stringify(v))
    const cut = v.find((x) => x.kind === CONTAINMENT_TRUNCATED)
    assert.ok(cut && /2 more failing/.test(cut.detail), JSON.stringify(v))
  })

  it('a control inside a "..." box that lies past its edge is reported; the cut itself stays allowed', async () => {
    const name = 'Northwyn Valley Neurodevelopmental and Behavioral Pediatrics'
    const v = await run(`<div class="panel"><div class="truncate" title="${name}">${name} <button class="btn" style="display:inline-block">Edit</button></div></div>`)
    assert.ok(v.some((x) => x.kind === 'cut-text-allowed'), JSON.stringify(v))
    assert.ok(v.some((x) => x.kind === 'hidden-overflow' && /one-line "\.\.\." box/.test(x.detail) && /button/.test(x.detail)), JSON.stringify(v))
    assert.ok(v.some((x) => x.kind === 'past-box' && /^button/.test(x.el) && /clipping box/.test(x.detail)), JSON.stringify(v))
  })

  it('inline text spans inside a "..." box are the cut, not a failure', async () => {
    const v = await run(`<div class="panel"><div class="truncate" title="Northern Wisconsin Neurodevelopmental, Waukesha"><b>Northern Wisconsin Neurodevelopmental</b> <span>Waukesha and Menomonee Falls</span></div></div>`)
    assert.deepEqual(kinds(v), ['cut-text-allowed'], JSON.stringify(v))
  })

  it('the CDP expression returns what the function returns', async () => {
    await tab.setContent(page('<div style="width:520px">wide</div>'))
    const viaFn = await tab.evaluate(containment, {})
    const viaExpr = await tab.evaluate(containmentExpression({}))
    assert.deepEqual(viaExpr, viaFn)
  })
})
