/**
 * The faces log, replayed (dev-only, not shipped): shared by clickthrough.mjs
 * and capture.mjs.
 *
 * A face is one logged screen state, one of many in a face file
 * (faces/<file>.json under WORK_DIR):
 * { id, route, url, role, state, steps, motion, stress, use }. Its `steps` are
 * replayed from a fresh load of `url`. Each step is either a line of text in
 * one of the forms below or a structured object, which is the
 * form to use when a face needs updating:
 *
 *   { "click": "<selector>" }                 { "waitFor": "<selector>" }
 *   { "type": "text", "into": "<selector>" }  { "wait": 500 }
 *   { "press": "Control+k" }                  { "scroll": "<selector>" }
 *   { "choose": "Option text", "in": "<selector>" }
 *   { "viewport": "390x844" }                 { "reload": true }
 *   { "as": "<face id>" }                     { "eval": "js expression" }
 *   { "storage": { "idleTimeoutMinutes": 0.05 } }   (settings written before load)
 *   optional on any: "nth": 2, "hasText": ["a", "b"]
 * Selectors are puppeteer selectors: CSS, ::-p-text(...), ::-p-aria(...).
 *
 * Text forms understood (quotes may be ' or "):
 *   click <css> | click ::-p-text(..) | click <css>:has-text('t')
 *   click [the] first|second <css> [whose text contains 'a' and 'b'] [in view]
 *   click [the] button|radio|tab|option|combobox|checkbox|link 'Name'
 *   click [the] <role> named|labelled 'Name' [in ...]   click role=<r> [name=]'Name'
 *   click text 'T' | click 'T' | click the Name button | click <css> inside <css>
 *   type 'x' [into <css> | into label 'L' | into [the] <words> field|box ...]
 *   choose 'Option' in the select labelled 'L'   press Enter | press Control+k
 *   wait N ms [...] | wait for <css> | wait for text "T"
 *   scroll <css> into view | scroll to heading|the region named|the panel 'N'
 *   scroll main down [N] | scroll main to N | scroll main to the bottom
 *   set [the] viewport [to] WxH | reload [the page] | open [the] url ...
 *   as <face id> | (continue from <face id>) | evaluate <js> | focus <css>
 *   set localStorage referralfinderx.settings <key> to <number> ...
 * Anything else is reported as "face needs updating" (step not understood), as
 * is a step whose target never appears.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WORK_DIR } from './paths.mjs'
import { SETTINGS_KEY, sleep } from './browser.mjs'

export const FACES_DIR = join(WORK_DIR, 'faces')

// ─── Loading and selecting ────────────────────────────────────────────────

/** Every face in every face file, with `file` (the file's id) and a unique `key`. */
export function loadFaces(dir = FACES_DIR) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  const faces = []
  const problems = []
  for (const f of files) {
    let arr
    try { arr = JSON.parse(readFileSync(join(dir, f), 'utf8')) } catch (e) {
      problems.push({ file: f, detail: `not valid JSON: ${e.message}` })
      continue
    }
    if (!Array.isArray(arr)) { problems.push({ file: f, detail: 'not a JSON array' }); continue }
    arr.forEach((face, i) => {
      if (!face || !face.id || !face.url) { problems.push({ file: f, detail: `entry ${i}: missing id or url` }); return }
      faces.push({ ...face, steps: Array.isArray(face.steps) ? face.steps : [], file: f.replace(/\.json$/, ''), key: face.id })
    })
  }
  const seen = new Map()
  for (const face of faces) {
    if (seen.has(face.id)) {
      face.key = `${face.file}.${face.id}`
      problems.push({ file: `${face.file}.json`, detail: `duplicate id "${face.id}" (also in ${seen.get(face.id)}.json); kept as ${face.key}` })
    } else seen.set(face.id, face.file)
  }
  return { faces, problems }
}

/** `all`, or a comma list of face files (name, name.json) and/or face ids/keys. */
export function selectFaces(faces, spec) {
  if (!spec || spec === true || spec === 'all') return faces
  const out = []
  const unknown = []
  for (const token of String(spec).split(',').map((s) => s.trim()).filter(Boolean)) {
    const file = token.replace(/\.json$/, '')
    const byFile = faces.filter((f) => f.file === file)
    if (byFile.length) { out.push(...byFile); continue }
    const one = faces.find((f) => f.key === token) ?? faces.find((f) => f.id === token)
    if (one) out.push(one)
    else unknown.push(token)
  }
  if (unknown.length) throw new Error(`unknown face file(s) or id(s): ${unknown.join(', ')}`)
  return [...new Map(out.map((f) => [f.key, f])).values()]
}

/** The path-and-query part of a face's url (some faces hold the full origin). */
export function faceUrl(face, extraQuery = {}) {
  const u = new URL(face.url, 'http://x')
  for (const [k, v] of Object.entries(extraQuery)) u.searchParams.set(k, String(v))
  return `${u.pathname}${u.search}${u.hash}`
}

/** A face shows motion unless its `motion` says none. */
export const hasMotion = (face) => {
  const m = String(face.motion ?? '').trim()
  return !!m && !/^(none|no motion|no animation|nothing|n\/a|-|—)\b/i.test(m)
}

// ─── Parsing a step ───────────────────────────────────────────────────────

const QUOTED = /(?<=^|[\s(=,])(['"])(.+?)\1(?=$|[\s),.\]:;])/g
const quotes = (s) => [...s.matchAll(QUOTED)].map((m) => m[2])
const ORD = { first: 1, second: 2, third: 3, fourth: 4, last: -1 }
const ROLE_WORDS = 'button|radio|tab|option|combobox|checkbox|link|heading|region|searchbox|textbox|menuitem|switch|radiogroup|group|dialog|listbox|list'
/** ARIA role names written as if they were tags (`list[aria-label=..]`). */
const ROLE_AS_TAG = new Set(['list', 'listitem', 'region', 'radiogroup', 'group', 'tablist', 'tabpanel', 'combobox', 'radio', 'searchbox', 'switch', 'menuitem', 'alert', 'status'])

/**
 * CSS, not prose: every space-separated token (quoted text and [..] contents
 * blanked) is a compound selector or a combinator, and unless it is a single
 * tag at least one token carries selector punctuation.
 */
const COMPOUND = /^(?:[a-z][\w-]*|\*)?(?:[.#][\w-]+|\[\]|::?[\w-]+(?:\(.*\))?)*$/i
function looksCss(s) {
  const bare = String(s).trim().replace(/(['"]).*?\1/g, '').replace(/\[[^\]]*\]/g, '[]').replace(/\(([^()]*)\)/g, '()')
  if (!/^[a-z*[.#:]/i.test(bare)) return false
  const tokens = bare.split(/\s+/).filter(Boolean)
  if (!tokens.every((tk) => /^[>+~]$/.test(tk) || COMPOUND.test(tk))) return false
  return tokens.length === 1 || tokens.some((tk) => /[[.#:]/.test(tk))
}

function cssFix(sel) {
  let s = sel.trim()
  const m = /^([a-z]+)(\[.*)$/i.exec(s)
  if (m && ROLE_AS_TAG.has(m[1].toLowerCase())) s = `[role=${m[1].toLowerCase()}]${m[2]}`
  return s
}

const ariaSel = (role, name) => {
  const parts = []
  if (name != null) parts.push(`[name=${JSON.stringify(name)}]`)
  if (role) parts.push(`[role=${JSON.stringify(role)}]`)
  return `::-p-aria(${parts.join('')})`
}

/**
 * A target: { css } | { aria: {role, name} } | { text } | { label } |
 * { namePrefix, role } | { any: name } -- plus optional nth, hasText, scope,
 * inView. Returns null when the words are not understood.
 */
export function parseTarget(raw) {
  let t = String(raw).trim().replace(/[.;]$/, '')
  const target = {}
  // " in view"
  if (/\s+in view$/i.test(t)) { target.inView = true; t = t.replace(/\s+in view$/i, '') }
  // "(second one)"
  const paren = /\s*\((first|second|third|fourth|last) one\)$/i.exec(t)
  if (paren) { target.nth = ORD[paren[1].toLowerCase()]; t = t.slice(0, paren.index) }
  // "(label Phone)" -> the label wins
  const lab = /\(label ([^)]+)\)\s*$/i.exec(t)
  if (lab) return { ...target, label: lab[1].replace(/^['"]|['"]$/g, '') }
  t = t.replace(/^the\s+/i, '')
  const ord = /^(first|second|third|fourth|last)\s+(.+)$/i.exec(t)
  if (ord) { target.nth = ORD[ord[1].toLowerCase()]; t = ord[2].replace(/^the\s+/i, '') }
  // "... whose text contains 'a' and 'b'"
  const whose = /^(.+?)\s+whose text contains\s+(.+)$/i.exec(t)
  if (whose) { target.hasText = quotes(whose[2]); t = whose[1] }
  // "... whose name starts 'X'"
  const starts = /^(.+?)\s+whose name starts(?: with)?\s+(['"])(.+)\2$/i.exec(t)
  if (starts) {
    const role = /^(?:the\s+)?(\w+)$/.exec(starts[1])?.[1] ?? 'button'
    return { ...target, namePrefix: starts[3], role }
  }
  // "<a> inside <b>"
  const inside = /^(.+?)\s+inside\s+(.+)$/i.exec(t)
  if (inside && looksCss(inside[1]) && looksCss(inside[2])) return { ...target, css: `${cssFix(inside[2])} ${cssFix(inside[1])}` }
  // "... in the dialog 'X'" (scope the dialog), "... in <anything else>" (dropped)
  const inDialog = /^(.+?)\s+in the dialog\b.*$/i.exec(t)
  if (inDialog) { target.scope = '[role=dialog]'; t = inDialog[1] }
  else {
    const inAny = /^(.+?['"\])])\s+(?:in|on|inside)\s+.+$/i.exec(t)
    if (inAny && !looksCss(t)) t = inAny[1]
  }
  // "second radio in [data-bulk-scope]": a role inside a css scope
  const roleIn = new RegExp(`^(${ROLE_WORDS})\\s+in\\s+(.+)$`, 'i').exec(t)
  if (roleIn && looksCss(roleIn[2])) {
    const scope = cssFix(roleIn[2])
    const role = roleIn[1].toLowerCase()
    const native = role === 'radio' || role === 'checkbox' ? `, ${scope} input[type=${role}]` : role === 'button' ? `, ${scope} button` : ''
    return { ...target, css: `${scope} [role=${role}]${native}` }
  }
  // role=radio 'Plans' | role=button name='Show everyone' | role=radio name=Light
  const roleEq = /^role=(\w+)\s+(?:name=)?(?:(['"])(.+)\2|(\S.*))$/i.exec(t)
  if (roleEq) return { ...target, aria: { role: roleEq[1].toLowerCase(), name: roleEq[3] ?? roleEq[4] } }
  // button 'Next' | radio named 'Pending' | combobox labelled 'What' | searchbox named 'Find a user'
  const roleNamed = new RegExp(`^(${ROLE_WORDS})\\s+(?:named\\s+|labelled\\s+|labeled\\s+|called\\s+)?(['"])(.+)\\2$`, 'i').exec(t)
  if (roleNamed) return { ...target, aria: { role: roleNamed[1].toLowerCase(), name: roleNamed[3] } }
  // button 'Every office' ... (a trailing clause already cut) / "button named Columns"
  const roleBare = new RegExp(`^(${ROLE_WORDS})\\s+(?:named|labelled|labeled|called)\\s+(.+)$`, 'i').exec(t)
  if (roleBare) return { ...target, aria: { role: roleBare[1].toLowerCase(), name: roleBare[2].replace(/^['"]|['"]$/g, '') } }
  // text 'X'
  const text = /^text\s+(['"])(.+)\1$/i.exec(t)
  if (text) return { ...target, text: text[2] }
  // label 'X'
  const label = /^label\s+(['"])(.+)\1$/i.exec(t)
  if (label) return { ...target, label: label[2] }
  // select labelled 'X'
  const sel = /^select\s+(?:labelled|labeled|named)\s+(['"])(.+)\1$/i.exec(t)
  if (sel) return { ...target, label: sel[2] }
  // "[role=option] 'Any'": css plus the text it must hold
  const cssText = /^(.+?)\s+(['"])(.+)\2$/.exec(t)
  if (cssText && looksCss(cssText[1])) return { ...target, css: cssFix(cssText[1]), hasText: [...(target.hasText ?? []), cssText[3]] }
  // 'X' alone
  const q = /^(['"])(.+)\1$/.exec(t)
  if (q) return { ...target, any: q[2] }
  // the Columns button / the Recent button
  const nameRole = new RegExp(`^(.+?)\\s+(${ROLE_WORDS})$`, 'i').exec(t)
  if (nameRole && !looksCss(t)) return { ...target, aria: { role: nameRole[2].toLowerCase(), name: nameRole[1].replace(/^['"]|['"]$/g, '') } }
  // the Phone field / the Patient's age box / the picker box / the team name field
  const field = /^(.+?)\s+(field|box|input)(?:\s+.*)?$/i.exec(t)
  if (field && !looksCss(t)) return { ...target, label: field[1].replace(/^['"]|['"]$/g, '') }
  // css, with an optional Playwright-style :has-text('x')
  const has = /^(.*?):has-text\((['"])(.+)\2\)(.*)$/.exec(t)
  if (has) return { ...target, css: cssFix(`${has[1]}${has[4]}`) || '*', hasText: [...(target.hasText ?? []), has[3]] }
  if (t.startsWith('::-p-') || looksCss(t)) return { ...target, css: cssFix(t) }
  // bare words: an element with that accessible name, else that text
  if (/^[\w'’ -]+$/.test(t) && t.split(/\s+/).length <= 5) return { ...target, any: t }
  return null
}

const unknown = (raw, why) => ({ op: 'unknown', raw, why })

/** One step (text or object) → an action, or { op: 'unknown' }. */
export function parseStep(step) {
  if (step && typeof step === 'object') return parseObjectStep(step)
  const raw = String(step ?? '').trim()
  const s = raw.replace(/\.$/, '')
  let m
  if ((m = /^wait (\d+(?:\.\d+)?)\s*(ms|s|seconds?)\b/i.exec(s))) return { op: 'sleep', ms: +m[1] * (m[2].toLowerCase() === 'ms' ? 1 : 1000), raw }
  if ((m = /^wait for text\s+(['"])(.+)\1$/i.exec(s))) return { op: 'waitFor', target: { text: m[2] }, raw }
  if ((m = /^wait for (.+)$/i.exec(s))) {
    if (/\b(appear|until|then)\b/i.test(m[1]) && !looksCss(m[1])) return unknown(raw, 'wait target is prose')
    const target = parseTarget(m[1])
    return target ? { op: 'waitFor', target, raw } : unknown(raw, 'wait target not understood')
  }
  if (/^open (the )?url\b/i.test(s)) return { op: 'noop', raw }
  if (/^reload\b/i.test(s)) return { op: 'reload', raw }
  if ((m = /^as ([\w.-]+)$/i.exec(s)) || (m = /^\(continue from ([\w.-]+)\)$/i.exec(s))) return { op: 'as', id: m[1], raw }
  if ((m = /^press (\S+)$/i.exec(s))) return { op: 'press', key: m[1], raw }
  if ((m = /^evaluate (.+)$/i.exec(s))) return { op: 'eval', js: m[1], raw }
  if ((m = /^focus (.+)$/i.exec(s))) {
    const target = parseTarget(m[1])
    return target ? { op: 'focus', target, raw } : unknown(raw, 'focus target not understood')
  }
  if ((m = /^set (?:the )?viewport (?:to )?(\d+)x(\d+)$/i.exec(s))) return { op: 'viewport', w: +m[1], h: +m[2], raw }
  if ((m = /^set localStorage (\S+) (\w+) to (-?\d+(?:\.\d+)?)\b/i.exec(s))) {
    return m[1] === SETTINGS_KEY ? { op: 'storage', patch: { [m[2]]: +m[3] }, raw } : unknown(raw, 'only referralfinderx.settings can be preset')
  }
  if (/^set localStorage/i.test(s)) return unknown(raw, 'storage value is prose; use { "storage": { key: number } }')
  if ((m = /^scroll main (down|up)(?:\s+(\d+))?$/i.exec(s))) return { op: 'scrollMain', by: (m[2] ? +m[2] : 600) * (m[1].toLowerCase() === 'up' ? -1 : 1), raw }
  if ((m = /^scroll main to (?:the )?(bottom|top|\d+)$/i.exec(s))) {
    const v = m[1].toLowerCase()
    return { op: 'scrollMain', to: v === 'bottom' ? 1e7 : v === 'top' ? 0 : +v, raw }
  }
  if ((m = /^scroll to (heading|the heading|the region named|region|the panel|panel|the section|section)\s+(['"])(.+)\2$/i.exec(s))) {
    const kind = m[1].toLowerCase()
    const target = /heading/.test(kind) ? { aria: { role: 'heading', name: m[3] } } : /region/.test(kind) ? { aria: { role: 'region', name: m[3] } } : { any: m[3] }
    return { op: 'scrollTo', target, raw }
  }
  if ((m = /^scroll (.+?) into view$/i.exec(s))) {
    const target = parseTarget(m[1])
    return target ? { op: 'scrollTo', target, raw } : unknown(raw, 'scroll target not understood')
  }
  if ((m = /^type\s+(['"])(.*?)\1(?:\s+into\s+(.+))?$/i.exec(s))) {
    if (!m[3]) return { op: 'type', text: m[2], raw }
    const target = parseTarget(m[3])
    return target ? { op: 'type', text: m[2], target, raw } : unknown(raw, 'type target not understood')
  }
  if (/^type\b/i.test(s)) return unknown(raw, 'text to type is not quoted')
  if ((m = /^choose\s+(['"])(.+?)\1\s+in\s+(.+)$/i.exec(s))) {
    const target = parseTarget(m[3])
    return target ? { op: 'choose', option: m[2], target, raw } : unknown(raw, 'select not understood')
  }
  if ((m = /^click (.+)$/i.exec(s))) {
    if (/\buntil\b/i.test(m[1])) return unknown(raw, 'repeat-until is prose; list each click')
    if (/\bif it is not already\b/i.test(m[1])) {
      const target = parseTarget(m[1].replace(/\s+in .+$|\s+if it is not already.*$/i, ''))
      return target ? { op: 'click', target, ifNotPressed: true, raw } : unknown(raw, 'click target not understood')
    }
    const target = parseTarget(m[1])
    return target ? { op: 'click', target, raw } : unknown(raw, 'click target not understood')
  }
  return unknown(raw, 'step not understood')
}

function parseObjectStep(o) {
  const raw = JSON.stringify(o)
  const withOpts = (target) => (target ? { ...target, ...(o.nth ? { nth: o.nth } : {}), ...(o.hasText ? { hasText: [].concat(o.hasText) } : {}) } : null)
  const tgt = (v) => withOpts(typeof v === 'string' ? (v.startsWith('::-p-') || looksCss(v) ? { css: cssFix(v) } : parseTarget(v)) : v)
  if (o.click) return { op: 'click', target: tgt(o.click), raw }
  if (o.waitFor) return { op: 'waitFor', target: tgt(o.waitFor), raw }
  if (o.type != null) return { op: 'type', text: String(o.type), target: o.into ? tgt(o.into) : undefined, raw }
  if (o.press) return { op: 'press', key: o.press, raw }
  if (o.scroll) return { op: 'scrollTo', target: tgt(o.scroll), raw }
  if (o.choose) return { op: 'choose', option: o.choose, target: tgt(o.in), raw }
  if (o.viewport) { const [w, h] = String(o.viewport).split('x').map(Number); return { op: 'viewport', w, h, raw } }
  if (o.reload) return { op: 'reload', raw }
  if (o.as) return { op: 'as', id: o.as, raw }
  if (o.eval) return { op: 'eval', js: o.eval, raw }
  if (o.storage) return { op: 'storage', patch: o.storage, raw }
  if (typeof o.wait === 'number') return { op: 'sleep', ms: o.wait, raw }
  return unknown(raw, 'object step has no known verb')
}

/** A face's own steps with `as` references expanded (depth-limited). */
export function planSteps(face, byId, depth = 0) {
  const out = []
  for (const [i, step] of face.steps.entries()) {
    const a = parseStep(step)
    a.index = i
    a.face = face.key
    if (a.op === 'as') {
      const ref = byId.get(a.id)
      if (!ref || depth > 3) { out.push(unknown(a.raw, ref ? 'as: too deep' : `as: no face "${a.id}"`)); continue }
      out.push(...planSteps(ref, byId, depth + 1).map((s) => ({ ...s, via: a.raw })))
    } else out.push(a)
  }
  return out
}

/** Settings presets (storage steps) that must be written before the load. */
export const presetOf = (plan) => Object.assign({}, ...plan.filter((a) => a.op === 'storage').map((a) => a.patch))
/** A face that sets its own viewport only exists at that size. */
export const forcedSize = (plan) => {
  const v = plan.find((a) => a.op === 'viewport')
  return v ? `${v.w}x${v.h}` : null
}

// ─── Page setup ───────────────────────────────────────────────────────────

let tokenCounter = 0
/**
 * Point a (reused) page at a size, theme and motion setting, with a fresh
 * storage start for the next load: localStorage and sessionStorage are
 * cleared on the job's first document only (a `reload` step keeps them), then
 * `appearance` (and any preset) is written if absent.
 */
export async function setupPage(page, { w, h, theme, reducedMotion, preset = {} }) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([
    { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' },
    { name: 'prefers-color-scheme', value: theme },
  ])
  if (page.__screensInit) await page.removeScriptToEvaluateOnNewDocument(page.__screensInit).catch(() => {})
  const token = `screens-job-${process.pid}-${tokenCounter++}`
  const { identifier } = await page.evaluateOnNewDocument((key, appearance, token, preset) => {
    try {
      if (window.name !== token) { localStorage.clear(); sessionStorage.clear(); window.name = token }
      const prev = JSON.parse(localStorage.getItem(key) || '{}')
      if (!prev.appearance || Object.keys(preset).some((k) => !(k in prev))) {
        localStorage.setItem(key, JSON.stringify({ ...preset, ...prev, appearance: prev.appearance || appearance }))
      }
    } catch { /* storage blocked: the default paints */ }
  }, SETTINGS_KEY, theme, token, preset)
  page.__screensInit = identifier
}

/** A persistent page in its own browser context (its own storage). */
export async function newIsolatedPage(browser) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  page.__close = async () => { await page.close().catch(() => {}); await context.close().catch(() => {}) }
  return page
}

// ─── Finding and acting on targets ────────────────────────────────────────

function selectorsFor(target) {
  const scope = target.scope ? `${target.scope} ` : ''
  if (target.css) return [`${scope}${target.css}`]
  if (target.aria) return [`${scope}${ariaSel(target.aria.role, target.aria.name)}`]
  if (target.text) return [`${scope}::-p-text(${target.text})`]
  if (target.any) return [`${scope}${ariaSel(null, target.any)}`, `${scope}::-p-text(${target.any})`]
  return []
}

/** Runs in the page: pick the nth visible element (optionally with texts). */
function pickInPage(opts, ...els) {
  const { nth, hasText, inView } = opts
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    if (!(r.width > 0 && r.height > 0) || cs.visibility === 'hidden' || cs.display === 'none') return false
    if (inView) return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
    return true
  }
  let list = els.filter((el) => el && vis(el))
  if (hasText?.length) list = list.filter((el) => hasText.every((t) => el.textContent.toLowerCase().includes(t.toLowerCase())))
  if (!list.length) return null
  if (nth === -1) return list[list.length - 1]
  return list[(nth ?? 1) - 1] ?? null
}

/** Runs in the page: a form control whose label text contains `label`. */
function byLabelInPage(label, nth) {
  const want = label.toLowerCase().replace(/[’']/g, "'").trim()
  const controls = [...document.querySelectorAll('input:not([type=hidden]),textarea,select,[role=combobox],[role=searchbox],[role=textbox],[contenteditable=true]')]
  const nameOf = (el) => {
    const bits = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('name'), el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent, el.closest('label')?.textContent]
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) bits.push(document.getElementById(id)?.textContent)
    return bits.filter(Boolean).join(' | ').toLowerCase().replace(/[’']/g, "'")
  }
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const hits = controls.filter((el) => vis(el) && nameOf(el).includes(want))
  return hits[(nth ?? 1) - 1] ?? null
}

/** Runs in the page: an element of `role` whose name starts with `prefix`. */
function byPrefixInPage(role, prefix) {
  const sel = role === 'button' ? 'button,[role=button]' : `[role=${role}],${role}`
  const want = prefix.toLowerCase()
  for (const el of document.querySelectorAll(sel)) {
    const name = (el.getAttribute('aria-label') || el.textContent || '').trim().toLowerCase()
    const r = el.getBoundingClientRect()
    if (name.startsWith(want) && r.width > 0 && r.height > 0) return el
  }
  return null
}

/** One attempt at resolving a target now; null if not there (yet). */
async function resolveOnce(page, target) {
  if (target.label) {
    const h = await page.evaluateHandle(byLabelInPage, target.label, target.nth ?? 1)
    return h.asElement() ?? (await h.dispose(), null)
  }
  if (target.namePrefix) {
    const h = await page.evaluateHandle(byPrefixInPage, target.role ?? 'button', target.namePrefix)
    return h.asElement() ?? (await h.dispose(), null)
  }
  for (const sel of selectorsFor(target)) {
    let els
    try { els = await page.$$(sel) } catch (e) { throw new Error(`bad selector ${sel}: ${String(e.message).slice(0, 80)}`) }
    if (!els.length) continue
    const h = await page.evaluateHandle(pickInPage, { nth: target.nth, hasText: target.hasText, inView: target.inView }, ...els)
    await Promise.all(els.map((e) => e.dispose().catch(() => {})))
    const el = h.asElement()
    if (el) return el
    await h.dispose()
  }
  // an accessible name that carries extra words (an icon's label, a count):
  // the role's elements whose text holds the name
  if (target.aria?.name && !target.fallback) {
    const r = target.aria.role
    const css = r ? [`[role="${r}"]`, ...(ROLE_TAGS[r] ?? [])].join(',') : '*'
    return resolveOnce(page, { css, hasText: [target.aria.name], nth: target.nth, scope: target.scope, inView: target.inView, fallback: true })
  }
  return null
}

const ROLE_TAGS = {
  button: ['button', 'input[type=button]', 'input[type=submit]', 'summary'], link: ['a[href]'], radio: ['input[type=radio]', 'label'],
  checkbox: ['input[type=checkbox]', 'label'], option: ['option'], heading: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
  combobox: ['select'], tab: [], region: ['section[aria-label]', 'section[aria-labelledby]'],
}

export function describeTarget(t) {
  if (!t) return '?'
  const base = t.css ?? (t.aria ? `${t.aria.role ?? '*'} "${t.aria.name}"` : t.text ? `text "${t.text}"` : t.label ? `field labelled "${t.label}"`
    : t.namePrefix ? `${t.role} starting "${t.namePrefix}"` : t.any ? `"${t.any}"` : '?')
  return base + (t.nth ? ` #${t.nth}` : '') + (t.hasText ? ` with ${t.hasText.map((x) => `"${x}"`).join(' & ')}` : '')
}

export async function resolveTarget(page, target, timeout = 6000) {
  const end = Date.now() + timeout
  for (;;) {
    const el = await resolveOnce(page, target)
    if (el) return el
    if (Date.now() > end) return null
    await sleep(150)
  }
}

async function pressCombo(page, combo) {
  const keys = combo.split('+')
  const main = keys.pop()
  for (const k of keys) await page.keyboard.down(k)
  await page.keyboard.press(main.length === 1 ? main.toLowerCase() : main)
  for (const k of keys.reverse()) await page.keyboard.up(k)
}

export class ReplayError extends Error {
  constructor(action, why) {
    super(why)
    this.step = action.index
    this.raw = action.raw
    this.via = action.via
  }
}

/**
 * Run one action. `hooks.beforeReload` / `afterReload` let a caller keep its
 * frame recorder across a reload. Throws ReplayError when the step cannot be
 * replayed (not understood, or its target never appears).
 */
export async function runAction(page, a, { timeout = 6000, hooks = {} } = {}) {
  switch (a.op) {
    case 'unknown': throw new ReplayError(a, `step not understood (${a.why})`)
    case 'noop': case 'storage': return
    case 'sleep': await sleep(a.ms); return
    case 'viewport': {
      const vp = page.viewport()
      if (!vp || vp.width !== a.w || vp.height !== a.h) await page.setViewport({ width: a.w, height: a.h, deviceScaleFactor: 1 })
      await sleep(300)
      return
    }
    case 'reload':
      await hooks.beforeReload?.()
      await page.reload({ waitUntil: 'load', timeout: 30_000 }).catch(() => {})
      await sleep(800)
      await hooks.afterReload?.()
      return
    case 'press': await pressCombo(page, a.key); await sleep(250); return
    case 'eval': await page.evaluate(a.js); await sleep(250); return
    case 'scrollMain':
      await page.evaluate((by, to) => {
        const m = document.querySelector('main')
        if (!m) return
        if (to != null) m.scrollTop = to
        else m.scrollTop += by
      }, a.by ?? null, a.to ?? null)
      await sleep(300)
      return
    case 'type':
      if (a.target) {
        const el = await resolveTarget(page, a.target, timeout)
        if (!el) throw new ReplayError(a, `target not found: ${describeTarget(a.target)}`)
        await el.click().catch(() => el.focus())
        await el.dispose()
      }
      await page.keyboard.type(a.text, { delay: 12 })
      await sleep(250)
      return
    default: break
  }
  const el = await resolveTarget(page, a.target, timeout)
  if (!el) throw new ReplayError(a, `target not found: ${describeTarget(a.target)}`)
  try {
    if (a.op === 'waitFor') return
    if (a.op === 'scrollTo') { await el.evaluate((n) => n.scrollIntoView({ block: 'center' })); await sleep(300); return }
    if (a.op === 'focus') { await el.focus(); await sleep(250); return }
    if (a.op === 'choose') {
      const isSelect = await el.evaluate((n) => n.tagName === 'SELECT')
      if (isSelect) {
        const value = await el.evaluate((n, t) => [...n.options].find((o) => o.text.trim().toLowerCase().includes(t.toLowerCase()))?.value ?? null, a.option)
        if (value == null) throw new ReplayError(a, `no option "${a.option}"`)
        await el.select(value)
      } else {
        await el.click()
        const opt = await resolveTarget(page, { any: a.option }, timeout)
        if (!opt) throw new ReplayError(a, `no option "${a.option}"`)
        await opt.click()
        await opt.dispose()
      }
      await sleep(300)
      return
    }
    if (a.op === 'click') {
      if (a.ifNotPressed && await el.evaluate((n) => n.getAttribute('aria-pressed') === 'true' || n.getAttribute('aria-checked') === 'true')) return
      await el.click()
      await sleep(250)
      return
    }
    throw new ReplayError(a, `unknown op ${a.op}`)
  } catch (e) {
    if (e instanceof ReplayError) throw e
    throw new ReplayError(a, `${a.op} failed: ${String(e.message ?? e).split('\n')[0].slice(0, 160)}`)
  } finally {
    await el.dispose().catch(() => {})
  }
}

// ─── In-page probes ───────────────────────────────────────────────────────

/** Start recording requestAnimationFrame timestamps (page context). */
export const startFrames = (page) => page.evaluate(() => {
  const s = (window.__screensFrames = { frames: [], marks: [], stop: false })
  const tick = (t) => { if (!s.stop) { s.frames.push(t); requestAnimationFrame(tick) } }
  requestAnimationFrame(tick)
}).catch(() => {})

export const markFrames = (page, label) => page.evaluate((label) => {
  window.__screensFrames?.marks.push({ t: performance.now(), label })
}, label).catch(() => {})

/**
 * Stop and return frames over `budget` ms, each with the step it fell in.
 * The first delta after start is skipped (it has no clean start).
 */
export const stopFrames = (page, budget = 20) => page.evaluate((budget) => {
  const s = window.__screensFrames
  if (!s) return { frames: 0, slow: [], worst: null }
  s.stop = true
  const slow = []
  let worst = 0
  for (let i = 2; i < s.frames.length; i++) {
    const d = s.frames[i] - s.frames[i - 1]
    worst = Math.max(worst, d)
    if (d > budget) {
      const mark = [...s.marks].reverse().find((m) => m.t <= s.frames[i - 1])
      slow.push({ ms: +d.toFixed(1), during: mark?.label ?? 'before the first step' })
    }
  }
  return { frames: Math.max(0, s.frames.length - 2), slow, worst: +worst.toFixed(1) }
}, budget).catch(() => ({ frames: 0, slow: [], worst: null, lost: true }))

/** Loading / error / retry / blank, read from the page as it is now. */
export function probeStateInPage() {
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0
  }
  const skip = (el) => !!el.closest('[data-fixture]')
  const q = (sel) => [...document.querySelectorAll(sel)].filter((el) => !skip(el) && vis(el))
  const main = document.querySelector('main')
  const mainText = (main?.innerText ?? '').trim()
  const statusBusy = q('[role="status"]').some((el) => /loading|searching|getting|fetching|one moment|working/i.test(el.textContent))
  const loading = q('[data-skeleton],[aria-busy="true"],[role="progressbar"]').length > 0 || statusBusy ||
    /(^|\s)(Loading|Searching)(…|\.\.\.|\s|$)/.test(mainText)
  const alerts = q('[role="alert"]').filter((el) => el.textContent.trim())
  const ERR = /couldn['’]t|could not|can['’]t load|went wrong|didn['’]t load|did not load|not load|try again|unavailable|failed to/i
  const retry = q('button,[role="button"],a').find((el) => /^(try again|retry|check again|reload|load again|refresh)\b/i.test(el.textContent.trim()))
  const root = document.getElementById('root')
  const blank = !root || root.childElementCount === 0 || (document.body.innerText || '').trim().length < 12
  const r = window.__fixtureReads
  return {
    loading,
    // strict: an alert saying so, or a retry control (what recovery must clear);
    // error: also any failure wording in main (what a failed read must show)
    errorStrict: alerts.some((el) => ERR.test(el.textContent)) || !!retry,
    error: alerts.some((el) => ERR.test(el.textContent)) || ERR.test(mainText) || !!retry,
    alerts: alerts.length,
    errorSample: (alerts[0]?.textContent ?? '').trim().slice(0, 100),
    retry: retry ? retry.textContent.trim().slice(0, 40) : null,
    blank,
    mainText: mainText.length,
    reads: r ? { mode: r.mode, calls: r.calls, failed: r.failed, pending: r.pending, pendingNames: [...new Set(r.pendingNames)] } : null,
  }
}

export const probeState = (page) => page.evaluate(probeStateInPage).catch((e) => ({ probeError: String(e.message ?? e).slice(0, 120) }))

/**
 * Click every visible retry-like control (a screen can have one per panel
 * that failed); returns the first one's label and how many, or null.
 */
export const clickRetry = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('button,[role="button"],a')].filter((n) => {
    const r = n.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && !n.closest('[data-fixture]') && /^(try again|retry|check again|reload|load again|refresh)\b/i.test(n.textContent.trim())
  }).slice(0, 12)
  if (!els.length) return null
  for (const el of els) el.click()
  return `${els[0].textContent.trim().slice(0, 40)}${els.length > 1 ? ` (x${els.length})` : ''}`
}).catch(() => null)

export const setReads = (page, mode, delayMs) => page.evaluate((mode, delayMs) => {
  const r = window.__fixtureReads
  if (!r) return false
  r.mode = mode
  if (delayMs) r.delayMs = delayMs
  return true
}, mode, delayMs ?? null).catch(() => false)

export const hideFixturePanel = (page) => page.evaluate(() => {
  for (const el of document.querySelectorAll('[data-fixture]')) el.style.display = 'none'
}).catch(() => {})
