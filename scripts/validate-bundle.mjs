#!/usr/bin/env node
/**
 * validate-bundle.mjs -- the docs bundle, checked against the contract the app
 * reads it through.
 *
 * `src/lib/docs.ts` is a set of TypeScript types, and TypeScript checks a JSON
 * import about as far as `as unknown as DocsManifest` lets it, which is not at
 * all. The bundle is generated in another repository by another tool; without
 * something reading it here, the first sign of a shape nobody checked is a
 * reader with a blank chapter in it.
 *
 * So this runs first in `npm run build` and fails it. Not a test -- a test can
 * be skipped, and this is the thing that must not be.
 *
 * It checks the shape, and then the five things the shape cannot say:
 *   - every `to` resolves to an entry that has a body;
 *   - only a job aid may be `minLevel: 'master'` (the Master aids teach the
 *     Master screens, which stay Master-only by
 *     route and by the API; the bundle is same-origin, so nothing secret is
 *     in it, and the vendor security package stays a signed link);
 *   - every callout's `rect` is inside 0..1, its `n` contiguous from 1, its
 *     label within 48 characters;
 *   - no callout falls below a figure's `crop`, which would put a number on a
 *     part of the picture the frame does not show;
 *   - every figure file the bundle names is actually published under
 *     `public/docs/`, a clip's optional phone take included (both themes,
 *     portrait).
 * While the guide pictures are retired (`FIGURES_RETIRED`), any figure block
 * at all fails the build instead, and the figure checks above do not run.
 *
 *   node scripts/validate-bundle.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = join(ROOT, 'src', 'lib', 'docsBundle')
const PUBLIC = join(ROOT, 'public')

const problems = []
const fail = (where, what) => problems.push(`${where}: ${what}`)

const KINDS = new Set(['jobaid', 'chapter', 'reference'])
const LEVELS = new Set(['lite', 'basic', 'advanced', 'master'])
const THEMES = ['dark', 'light']
const BLOCK_TYPES = new Set(['section', 'subsection', 'p', 'note', 'list', 'steps', 'call', 'guidance', 'terms', 'figure'])
const INLINE_KINDS = new Set(['ui', 'strong', 'em', 'code', 'chip'])
const TONES = new Set(['info', 'caution', 'danger'])
const STANCES = new Set(['do', 'dont'])

/** There is no `table` block kind, on purpose, and no `deck` kind either. */
const RETIRED = { block: 'table', kind: 'deck' }

/**
 * The guide pictures are retired (public/docs is gone). Any figure block is a failure, so a rebuild by the docs builder
 * cannot put figures back and pass merely because their files exist. The
 * figure checks below stay for when guides carry pictures again; set this to
 * false then.
 */
const FIGURES_RETIRED = true

function read(name) {
  const path = join(BUNDLE, name)
  if (!existsSync(path)) { fail(name, 'is missing; rebuild the guide bundle with the guide\'s own build'); return null }
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch (err) { fail(name, `is not valid JSON -- ${err.message}`); return null }
}

const manifest = read('manifest.json')
const bodies = read('bodies.json')
if (!manifest || !bodies) report()

/* ------------------------------------------------------------- the manifest */

if (manifest.bundleVersion !== 1) fail('manifest', `bundleVersion is ${JSON.stringify(manifest.bundleVersion)}, expected 1`)
if (typeof manifest.edition !== 'string' || !manifest.edition) fail('manifest', 'edition is missing')

const whatsNew = manifest.whatsNew
if (!whatsNew || !Array.isArray(whatsNew.lines) || !whatsNew.lines.length) {
  fail('manifest.whatsNew', 'carries no lines')
} else if (whatsNew.lines.some((l) => typeof l !== 'string' || !l.trim())) {
  fail('manifest.whatsNew.lines', 'holds something that is not a line of text')
}
if (whatsNew?.link != null && (typeof whatsNew.link.id !== 'string' || typeof whatsNew.link.title !== 'string')) {
  fail('manifest.whatsNew.link', 'is neither null nor an {id, title}')
}

if (!Array.isArray(manifest.entries) || !manifest.entries.length) fail('manifest.entries', 'is empty')
const byId = new Map()
for (const [i, entry] of (manifest.entries ?? []).entries()) {
  const at = `entries[${i}]${entry?.id ? ` (${entry.id})` : ''}`
  if (!entry || typeof entry !== 'object') { fail(at, 'is not an object'); continue }
  if (typeof entry.id !== 'string' || !entry.id) fail(at, 'has no id')
  if (byId.has(entry.id)) fail(at, 'repeats an id already in the manifest')
  byId.set(entry.id, entry)
  if (entry.kind === RETIRED.kind) fail(at, 'is a deck; the decks are retired and the kind no longer exists')
  else if (!KINDS.has(entry.kind)) fail(at, `kind is ${JSON.stringify(entry.kind)}`)
  if (typeof entry.title !== 'string' || !entry.title.trim()) fail(at, 'has no title')
  if (typeof entry.answers !== 'string' || !entry.answers.trim()) fail(at, 'has no answers line')
  if (!LEVELS.has(entry.minLevel)) fail(at, `minLevel is ${JSON.stringify(entry.minLevel)}`)
  /* Same-origin bundle: the level is a reading filter, never a boundary.
     A Master job aid is allowed; a Master chapter or reference entry is
     not a thing the guide has, so one is a build error. */
  if (entry.minLevel === 'master' && entry.kind !== 'jobaid') {
    fail(at, `is a ${entry.kind} at minLevel 'master'. Only a job aid may be Master level -- `
      + 'the vendor security package is served by signed link instead.')
  }
  /* No row carries a printed page count: the PDF guide,
     the PDF job aids and the decks are not handed to anyone. */
  if (entry.pages !== undefined) fail(at, `carries pages (${JSON.stringify(entry.pages)}); the printed page count is retired`)
  /* `checked` is the claim check's flag: true only on a job aid with an aid
     source. A chapter or a reference entry is never checked. */
  if (entry.checked !== undefined && typeof entry.checked !== 'boolean') fail(at, 'checked is not a boolean')
  if (entry.checked === true && entry.kind !== 'jobaid') fail(at, `is a ${entry.kind} marked checked; only a job aid can be`)
  if (typeof entry.updated !== 'boolean') fail(at, 'updated is not a boolean')
  if (entry.to !== undefined && typeof entry.to !== 'string') fail(at, 'to is neither absent nor a string')
}

if (whatsNew?.link?.id && !byId.has(whatsNew.link.id)) {
  fail('manifest.whatsNew.link', `points at "${whatsNew.link.id}", which is not an entry`)
}

/* ---------------------------------------------------------------- the bodies */

function checkText(at, text) {
  if (!Array.isArray(text)) { fail(at, 'is not a list of runs'); return }
  for (const [i, run] of text.entries()) {
    if (typeof run === 'string') continue
    if (!run || typeof run !== 'object') { fail(`${at}[${i}]`, 'is neither a string nor a run'); continue }
    if (!INLINE_KINDS.has(run.kind)) fail(`${at}[${i}]`, `kind is ${JSON.stringify(run.kind)}`)
    if (typeof run.text !== 'string') fail(`${at}[${i}]`, 'has no text')
  }
}

function checkImage(at, image) {
  if (!image || typeof image !== 'object') { fail(at, 'is not an image'); return }
  if (typeof image.src !== 'string' || !image.src.startsWith('/docs/')) {
    fail(at, `src is ${JSON.stringify(image.src)}; a figure is published same-origin under /docs/`)
    return
  }
  if (!Number.isInteger(image.w) || image.w < 1 || !Number.isInteger(image.h) || image.h < 1) {
    fail(at, `is ${image.w}x${image.h}`)
  }
  if (!existsSync(join(PUBLIC, image.src.replace(/^\//, '')))) fail(at, `names ${image.src}, which is not published`)
}

function checkFigure(at, figure) {
  if (!figure || typeof figure !== 'object') { fail(at, 'is not a figure'); return }
  if (typeof figure.key !== 'string' || !figure.key) fail(at, 'has no key')
  if (typeof figure.alt !== 'string' || !figure.alt.trim()) fail(at, `("${figure.key}") has no alt text`)
  if (typeof figure.caption !== 'string') fail(at, `("${figure.key}") has no caption`)
  for (const theme of THEMES) checkImage(`${at}.still.${theme}`, figure.still?.[theme])
  if (figure.clip !== null) for (const theme of THEMES) checkImage(`${at}.clip.${theme}`, figure.clip?.[theme])
  /* The optional phone take: both themes, each published, each
     portrait -- a landscape file here would play as the strip it replaces. */
  if (figure.clip != null && figure.clip.phone !== undefined) {
    const phone = figure.clip.phone
    if (!phone || typeof phone !== 'object') fail(`${at}.clip.phone`, 'is neither absent nor a {dark, light} pair')
    else {
      for (const theme of THEMES) {
        checkImage(`${at}.clip.phone.${theme}`, phone[theme])
        const take = phone[theme]
        if (take && Number.isInteger(take.w) && Number.isInteger(take.h) && !(take.h > take.w)) {
          fail(`${at}.clip.phone.${theme}`, `is ${take.w}x${take.h}; a phone take is portrait (9:16)`)
        }
      }
    }
  }
  if (figure.crop !== null && (!Number.isInteger(figure.crop) || figure.crop < 1)) {
    fail(at, `crop is ${JSON.stringify(figure.crop)}`)
  }

  const callouts = figure.callouts
  if (!Array.isArray(callouts)) { fail(at, 'callouts is absent; an unannotated figure carries []'); return }
  const height = figure.still?.dark?.h ?? 0
  const kept = figure.crop === null || !(height > 0) ? 1 : Math.min(1, figure.crop / height)
  const numbers = []
  for (const callout of callouts) {
    const where = `${at} callout ${callout?.n}`
    if (!Number.isInteger(callout?.n) || callout.n < 1) { fail(where, 'has no number'); continue }
    numbers.push(callout.n)
    if (typeof callout.label !== 'string' || !callout.label.trim()) fail(where, 'has no label')
    else if (callout.label.length > 48) fail(where, `label is ${callout.label.length} characters, over 48`)
    if (!Array.isArray(callout.rect) || callout.rect.length !== 4) { fail(where, 'rect is not [x, y, w, h]'); continue }
    for (const [i, v] of callout.rect.entries()) {
      if (typeof v !== 'number' || !(v >= 0) || !(v <= 1)) fail(where, `rect[${i}] is ${JSON.stringify(v)}, outside 0..1`)
    }
    if (!(callout.rect[2] > 0) || !(callout.rect[3] > 0)) fail(where, 'rect has no area')
    if (callout.rect[0] + callout.rect[2] > 1.000001) fail(where, 'rect runs past the right edge of the image')
    if (callout.rect[1] + callout.rect[3] > 1.000001) fail(where, 'rect runs past the bottom edge of the image')
    /* The crop keeps the top of the image only, so a callout below it would be
       a number on a part of the picture the frame does not show. */
    if (callout.rect[1] + callout.rect[3] > kept + 0.000001) {
      fail(where, `sits below the crop: the figure keeps the top ${Math.round(kept * 100)}% of the image `
        + `and this rect ends at ${Math.round((callout.rect[1] + callout.rect[3]) * 100)}%`)
    }
  }
  const sorted = [...numbers].sort((a, b) => a - b)
  if (sorted.some((n, i) => n !== i + 1)) {
    fail(at, `callout numbers are ${sorted.join(', ')}; they must be contiguous from 1`)
  }
}

function checkBlock(at, block) {
  if (!block || typeof block !== 'object') { fail(at, 'is not a block'); return }
  if (block.type === RETIRED.block) {
    fail(at, 'is a table. There is no table block kind: a guide table is a definition list here.')
    return
  }
  if (!BLOCK_TYPES.has(block.type)) { fail(at, `type is ${JSON.stringify(block.type)}`); return }
  switch (block.type) {
    case 'section':
      if (typeof block.id !== 'string' || !block.id) fail(at, 'section has no id')
      if (typeof block.number !== 'string' || !block.number) fail(at, 'section has no number')
      if (typeof block.title !== 'string' || !block.title) fail(at, 'section has no title')
      break
    case 'subsection':
      if (typeof block.id !== 'string' || !block.id) fail(at, 'subsection has no id')
      if (typeof block.title !== 'string' || !block.title) fail(at, 'subsection has no title')
      break
    case 'p':
    case 'note':
      checkText(`${at}.text`, block.text)
      break
    case 'list':
    case 'steps':
      if (!Array.isArray(block.items) || !block.items.length) { fail(at, 'has no items'); break }
      block.items.forEach((item, i) => checkText(`${at}.items[${i}]`, item))
      break
    case 'call':
      if (!TONES.has(block.tone)) fail(at, `tone is ${JSON.stringify(block.tone)}`)
      if (typeof block.title !== 'string' || !block.title) fail(at, 'call has no title')
      if (!Array.isArray(block.body)) { fail(at, 'call has no body'); break }
      block.body.forEach((text, i) => checkText(`${at}.body[${i}]`, text))
      break
    case 'guidance':
      if (!Array.isArray(block.items) || !block.items.length) { fail(at, 'has no items'); break }
      block.items.forEach((item, i) => {
        if (!STANCES.has(item?.stance)) fail(`${at}.items[${i}]`, `stance is ${JSON.stringify(item?.stance)}`)
        if (typeof item?.title !== 'string' || !item.title) fail(`${at}.items[${i}]`, 'has no title')
        checkText(`${at}.items[${i}].text`, item?.text)
      })
      break
    case 'terms':
      if (typeof block.caption !== 'string') fail(at, 'terms has no caption')
      if (!Array.isArray(block.items) || !block.items.length) { fail(at, 'has no items'); break }
      block.items.forEach((item, i) => {
        if (typeof item?.term !== 'string' || !item.term) fail(`${at}.items[${i}]`, 'has no term')
        checkText(`${at}.items[${i}].text`, item?.text)
      })
      break
    case 'figure':
      if (FIGURES_RETIRED) {
        fail(at, `is a figure block${block.figure?.key ? ` ("${block.figure.key}")` : ''}. The guide pictures are retired `
          + '(site go-dark, Dec 2026): a guide carries no figure, even one whose files exist. Rebuild the bundle without figures.')
        break
      }
      checkFigure(`${at}.figure`, block.figure)
      break
  }
}

let figureCount = 0
let calloutCount = 0
const annotated = new Set()
for (const [id, body] of Object.entries(bodies ?? {})) {
  if (!byId.has(id)) fail(`bodies["${id}"]`, 'has no entry in the manifest')
  if (body?.id !== id) fail(`bodies["${id}"]`, `carries id ${JSON.stringify(body?.id)}`)
  checkText(`bodies["${id}"].standfirst`, body?.standfirst)
  if (!Array.isArray(body?.blocks) || !body.blocks.length) { fail(`bodies["${id}"]`, 'has no blocks'); continue }
  body.blocks.forEach((block, i) => {
    checkBlock(`bodies["${id}"].blocks[${i}]`, block)
    if (block?.type === 'figure') {
      figureCount += 1
      if (block.figure?.callouts?.length) {
        annotated.add(block.figure.key)
        calloutCount += block.figure.callouts.length
      }
    }
  })
}

/* A row the index draws a route for and the reader cannot open is a dead
   control wearing a live one's clothes. */
for (const entry of manifest.entries ?? []) {
  if (!entry?.to) continue
  const target = entry.to.replace(/^\/docs\//, '')
  if (!bodies?.[target]) fail(`entries (${entry.id})`, `points at ${entry.to}, which has no body`)
  if (target !== entry.id) fail(`entries (${entry.id})`, `points at ${entry.to}, which is not its own id`)
}

report()

function report() {
  if (problems.length) {
    console.error(`docs bundle: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n`)
    for (const line of problems) console.error(`  ${line}`)
    console.error('\nThe bundle is built from the guide\'s own sources. Rebuild it rather than editing it here.')
    process.exit(1)
  }
  const kinds = {}
  for (const entry of manifest.entries) kinds[entry.kind] = (kinds[entry.kind] ?? 0) + 1
  console.log(`docs bundle ${manifest.edition}: ${manifest.entries.length} entries `
    + `(${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}), `
    + `${Object.keys(bodies).length} bodies, ${figureCount} figure blocks, `
    + `${annotated.size} annotated figures, ${calloutCount} callouts -- OK`)
}
