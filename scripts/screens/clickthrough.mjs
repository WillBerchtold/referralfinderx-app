#!/usr/bin/env node
/**
 * Click-through (dev-only, not shipped): every logged screen state (the face
 * files under WORK_DIR, see faces.mjs), replayed from a fresh load at
 * every size in both themes, checked while and after its steps run.
 *
 *   node scripts/screens/clickthrough.mjs [--faces all|<face file>,<face id>,...]
 *        [--sizes six|pd|WxH,...] [--themes dark,light] [--pages 3]
 *        [--stress] [--stress-only] [--stress-size 1440x900]
 *        [--no-confirm] [--base http://localhost:5182] [--out <dir>]
 *
 * Per state x size x theme (motion on, so the steps' own motion runs):
 *   replay       a step not understood, or its target never appears: reported
 *                as "face needs updating", apart from app failures
 *   layout       layout-check's measure() once the steps settle: doc-scroll,
 *                scroller, overflow-x, too-wide, rail-scroll fail everywhere;
 *                text-overlap and banned-word fail on owned routes only
 *                (checks/owned-routes.txt), else reported
 *   page-error   an uncaught exception;  crash: the app root emptied
 *   console-error  console.error while loading or replaying
 *   failed-request a request that failed (not an abort) or answered >= 400
 *   external-request  a request to any origin but localhost (reported)
 *   slow-frame   a requestAnimationFrame delta over 20 ms while the steps
 *                ran (one missed vsync at 60 Hz, 3.3 ms jitter allowance).
 *                Three pages share the CPU, so these are re-run alone at the
 *                end (warm-up first); only a frame that repeats alone fails.
 *
 * --stress adds, once per state at --stress-size in dark:
 *   resize       390x844 -> 1920x1080 -> back, measured at each (layout
 *                kinds, page errors, crash)
 *   rapid        the last click step again, 5 clicks in 500 ms; then page
 *                errors, crash and layout
 *   slow reads   (/ui-shell only; the fixture's ?reads=slow, src/dev/
 *                fixtureReads.ts) reload with every read held 3 s: a blank
 *                main with no loading state while reads are out fails
 *                (no-loading-state); a step whose read is out with no loading
 *                state anywhere is reported; the steps must still replay
 *   failed reads (/ui-shell only; ?reads=fail) every read rejects on load:
 *                the screen must show an error (no-error-state), not crash,
 *                and recover once reads work and its retry is pressed
 *                (no-recovery; needing more than one round of retry presses
 *                is partial-recovery; no retry control at all is reported
 *                as no-retry). Then again with only the last step's reads
 *                failing. A failed read nobody catches (an unhandled
 *                rejection) fails as unhandled-read-failure.
 *
 * Writes <out>/results.json and <out>/summary.md (default: the stress/
 * folder under WORK_DIR). Exit 1 when any app failure is found; replay failures alone do
 * not fail the run. One browser, --pages pages (each in its own context,
 * reused across jobs), closed in a finally.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BASE_URL, CHECKS_DIR, WORK_DIR, readList } from './paths.mjs'
import { measure } from './layout-check.mjs'
import { DEFAULT_BASE, SIZE_SETS, argValue, launch, openRoute, parseSize, routeUrl, sleep } from './browser.mjs'
import {
  ReplayError, clickRetry, describeTarget, faceUrl, forcedSize, hideFixturePanel, loadFaces, markFrames, newIsolatedPage,
  planSteps, presetOf, probeState, resolveTarget, runAction, selectFaces, setReads, setupPage, startFrames, stopFrames,
} from './faces.mjs'

const FAIL_EVERYWHERE = new Set(['doc-scroll', 'scroller', 'overflow-x', 'too-wide', 'rail-scroll'])
const FAIL_OWNED = new Set(['banned-word', 'text-overlap'])
const FRAME_BUDGET = 20
const SETTLE_MS = 900
const STRESS_READ_MS = 3000
const FIXTURE_FAILURE = 'Fixture read failed'
const isShell = (face) => faceUrl(face).startsWith('/ui-shell')

// ─── One page's event sink ────────────────────────────────────────────────

function attachSink(page) {
  page.__sink = { console: [], pageErrors: [], failed: [], external: [] }
  page.on('console', (m) => { if (m.type() === 'error') page.__sink.console.push(m.text().slice(0, 300)) })
  page.on('pageerror', (e) => page.__sink.pageErrors.push(String(e?.message ?? e).split('\n')[0].slice(0, 300)))
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText ?? ''
    if (!/ERR_ABORTED/.test(f)) page.__sink.failed.push(`${r.method()} ${r.url().slice(0, 160)} ${f}`)
  })
  page.on('response', (r) => { if (r.status() >= 400) page.__sink.failed.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 160)}`) })
  page.on('request', (r) => {
    try {
      const u = new URL(r.url())
      if (/^(https?|wss?):$/.test(u.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) page.__sink.external.push(u.origin)
    } catch { /* data: and the like */ }
  })
}
const resetSink = (page) => { for (const k of Object.keys(page.__sink)) page.__sink[k] = [] }
const drainSink = (page) => {
  const s = page.__sink
  const out = { console: [...new Set(s.console)], pageErrors: [...new Set(s.pageErrors)], failed: [...new Set(s.failed)], external: [...new Set(s.external)] }
  resetSink(page)
  return out
}

// ─── Replaying one state ──────────────────────────────────────────────────

/**
 * Fresh load of the face, then its steps (all, or up to `stopBefore`), with
 * frames recorded from just before the first step until the screen settles.
 */
async function replay(page, face, plan, { base, w, h, theme, reducedMotion = false, query = {}, stopBefore = plan.length, timeout = 6000, settle = SETTLE_MS, record = true }) {
  await setupPage(page, { w, h, theme, reducedMotion, preset: presetOf(plan) })
  resetSink(page)
  const load = await openRoute(page, base, faceUrl(face, query), { settleMs: 500 })
  const frames = { frames: 0, slow: [], worst: 0 }
  const addFrames = (f) => { frames.frames += f.frames; frames.slow.push(...f.slow); frames.worst = Math.max(frames.worst, f.worst ?? 0) }
  if (record) { await startFrames(page); await sleep(80) }
  let replayError = null
  const hooks = {
    beforeReload: async () => { if (record) addFrames(await stopFrames(page, FRAME_BUDGET)) },
    afterReload: async () => { await hideFixturePanel(page); if (record) await startFrames(page) },
  }
  for (const [i, a] of plan.slice(0, stopBefore).entries()) {
    if (record) await markFrames(page, `step ${i + 1}: ${a.raw}`.slice(0, 120))
    try {
      await runAction(page, a, { timeout, hooks })
    } catch (e) {
      replayError = e instanceof ReplayError
        ? { step: i + 1, raw: e.raw, why: e.message, via: e.via }
        : { step: i + 1, raw: a.raw, why: `step threw: ${String(e.message ?? e).split('\n')[0].slice(0, 160)}` }
      break
    }
  }
  if (record) await markFrames(page, 'settling')
  await sleep(settle)
  if (record) addFrames(await stopFrames(page, FRAME_BUDGET))
  return { load, replayError, frames }
}

async function layoutFindings(page, words, owned, face) {
  const h = page.viewport()?.height ?? 900
  let v
  try {
    await hideFixturePanel(page)
    v = await page.evaluate(measure, { banned: words.banned, review: words.review ?? [], railCheck: h <= 768 })
  } catch (e) {
    return [{ kind: 'measure-error', fail: true, detail: String(e.message ?? e).slice(0, 160) }]
  }
  const isOwned = owned.has(face.route)
  return v.map((x) => ({ ...x, fail: FAIL_EVERYWHERE.has(x.kind) || (isOwned && FAIL_OWNED.has(x.kind)) }))
}

function eventFindings(ev, { ignoreFixtureFailures = false } = {}) {
  const out = []
  for (const e of ev.pageErrors) {
    if (e.includes(FIXTURE_FAILURE)) out.push({ kind: 'unhandled-read-failure', fail: true, detail: e })
    else out.push({ kind: 'page-error', fail: true, detail: e })
  }
  for (const c of ev.console) {
    if (ignoreFixtureFailures && c.includes(FIXTURE_FAILURE)) continue
    out.push({ kind: 'console-error', fail: true, detail: c })
  }
  for (const f of ev.failed) out.push({ kind: 'failed-request', fail: true, detail: f })
  for (const o of ev.external) out.push({ kind: 'external-request', fail: false, detail: o })
  return out
}

/** The matrix job: one state at one size and theme. */
async function runJob(page, job, ctx) {
  const { face, plan } = job
  const { w, h } = parseSize(job.size)
  const r = { face: face.key, file: face.file, route: face.route, size: job.size, theme: job.theme, reached: false, findings: [] }
  try {
    const { load, replayError, frames } = await replay(page, face, plan, { base: ctx.base, w, h, theme: job.theme })
    if (load.theme && load.theme !== job.theme) r.findings.push({ kind: 'load-error', fail: true, detail: `asked for ${job.theme}, page painted ${load.theme}` })
    if (replayError) r.replay = replayError
    else r.reached = true
    const probe = await probeState(page)
    if (probe.blank) r.findings.push({ kind: 'crash', fail: true, detail: 'the app root is empty' })
    if (r.reached) r.findings.push(...await layoutFindings(page, ctx.words, ctx.owned, face))
    r.findings.push(...eventFindings(drainSink(page)))
    // a step that could not run because the app broke is the app's failure, not the face's
    if (r.replay && r.findings.some((f) => f.kind === 'page-error' || f.kind === 'crash')) r.replay.blockedByApp = true
    r.frames = { count: frames.frames, worst: frames.worst, over: frames.slow.length }
    if (frames.slow.length) {
      const worst = frames.slow.reduce((a, b) => (b.ms > a.ms ? b : a))
      r.findings.push({ kind: 'slow-frame', fail: false, detail: `${frames.slow.length} frame(s) over ${FRAME_BUDGET} ms, worst ${worst.ms} ms during ${worst.during}`, slow: frames.slow.slice(0, 8) })
    }
  } catch (e) {
    r.findings.push({ kind: 'load-error', fail: true, detail: String(e.message ?? e).split('\n')[0].slice(0, 200) })
  }
  return r
}

// ─── Stress, once per state ───────────────────────────────────────────────

const STRESS_LAYOUT = new Set([...FAIL_EVERYWHERE])

async function stressLayout(page, kindPrefix, where, ctx, face) {
  const out = []
  const probe = await probeState(page)
  if (probe.blank) out.push({ kind: `${kindPrefix}-crash`, fail: true, detail: `${where}: the app root is empty` })
  for (const f of await layoutFindings(page, ctx.words, ctx.owned, face)) {
    if (STRESS_LAYOUT.has(f.kind)) out.push({ kind: `${kindPrefix}-layout`, fail: true, detail: `${where}: ${f.kind} ${f.el ?? ''} ${f.detail}`.trim() })
  }
  return out
}

async function waitRecovered(page, ms = 4000) {
  const end = Date.now() + ms
  let p
  do {
    await sleep(300)
    p = await probeState(page)
    if (!p.blank && !p.errorStrict && !p.loading) return { ok: true, probe: p }
  } while (Date.now() < end)
  return { ok: false, probe: p }
}

/**
 * With reads working again, press the screen's retry control(s) and wait for
 * it to recover. Up to 3 rounds: a screen that needs more than one press (a
 * retry that brings back panels still showing the old failure) recovers, but
 * is reported as partial-recovery.
 */
async function recover(page, where, errorShown) {
  await setReads(page, 'ok')
  const findings = []
  let first = null
  let rec = null
  let rounds = 0
  for (; rounds < 3; rounds++) {
    const retry = await clickRetry(page)
    if (!retry) break
    first ??= retry
    rec = await waitRecovered(page, 3500)
    if (rec.ok) { rounds++; break }
  }
  if (!first) {
    if (errorShown) findings.push({ kind: 'no-retry', fail: false, detail: `${where}: error shown, no retry control to recover with` })
    return { findings, summary: 'no retry control' }
  }
  if (!rec?.ok) {
    const pr = rec?.probe
    findings.push({ kind: 'no-recovery', fail: true, detail: `${where}: pressed "${first}" ${rounds} time(s) with reads working again; still ${pr?.blank ? 'blank' : pr?.loading ? 'loading' : `showing an error ("${pr?.errorSample || 'error text'}", ${pr?.alerts ?? 0} alert(s))`}` })
    return { findings, summary: `retry "${first}", not recovered` }
  }
  if (rounds > 1) findings.push({ kind: 'partial-recovery', fail: true, detail: `${where}: recovered only after ${rounds} rounds of retry presses (the first "${first}" brought back parts still showing the failure)` })
  return { findings, summary: `retry "${first}", recovered${rounds > 1 ? ` after ${rounds} rounds` : ''}` }
}

async function runStress(page, job, ctx) {
  const { face, plan } = job
  const { w, h } = parseSize(forcedSize(plan) ?? ctx.stressSize)
  const r = { face: face.key, file: face.file, route: face.route, size: `${w}x${h}`, theme: 'dark', parts: {}, findings: [] }
  const add = (part, list) => { r.findings.push(...list.map((f) => ({ ...f, part }))) }
  const base = { base: ctx.base, w, h, theme: 'dark' }
  const shell = isShell(face)
  try {
    // 1. reach the state (counting reads on /ui-shell so the later parts can compare)
    const first = await replay(page, face, plan, { ...base, query: shell ? { reads: 'ok' } : {} })
    if (first.replayError) {
      const ev = eventFindings(drainSink(page))
      const broken = ev.some((f) => f.kind === 'page-error') || (await probeState(page)).blank
      r.parts.reach = broken ? 'blocked: the app broke before the state' : 'face needs updating'
      r.replay = { ...first.replayError, blockedByApp: broken || undefined }
      add('reach', ev)
      return r
    }
    r.parts.reach = 'ok'
    add('reach', eventFindings(drainSink(page)))

    // 2. resize 390 <-> 1920 mid-state, then back
    const resize = []
    for (const [rw, rh] of [[390, 844], [1920, 1080], [w, h]]) {
      await page.setViewport({ width: rw, height: rh, deviceScaleFactor: 1 })
      await sleep(700)
      resize.push(...await stressLayout(page, 'resize', `${rw}x${rh}`, ctx, face))
    }
    resize.push(...eventFindings(drainSink(page)).map((f) => ({ ...f, kind: `resize-${f.kind}` })))
    add('resize', resize)
    r.parts.resize = resize.some((f) => f.fail) ? 'fail' : 'ok'

    // 3. the last click, 5 times in 500 ms
    const lastClick = [...plan].reverse().find((a) => a.op === 'click')
    if (!lastClick) r.parts.rapid = 'no click step to repeat'
    else {
      const rapid = []
      await startFrames(page)
      await markFrames(page, 'rapid clicks')
      let clicks = 0
      for (let i = 0; i < 5; i++) {
        const el = await resolveTarget(page, lastClick.target, 400)
        if (el) {
          await el.click({ delay: 10 }).then(() => clicks++).catch(() => {})
          await el.dispose().catch(() => {})
        }
        await sleep(Math.max(0, 100 - 20))
      }
      await sleep(1000)
      const f = await stopFrames(page, FRAME_BUDGET)
      rapid.push(...await stressLayout(page, 'rapid', `after ${clicks} rapid clicks on ${describeTarget(lastClick.target)}`, ctx, face))
      rapid.push(...eventFindings(drainSink(page)).map((x) => ({ ...x, kind: `rapid-${x.kind}` })))
      if (clicks < 5) rapid.push({ kind: 'rapid-target-gone', fail: false, detail: `${clicks} of 5 clicks landed: after the first, ${describeTarget(lastClick.target)} was gone or renamed (a toggle that changes its own name)` })
      if (f.slow.length) rapid.push({ kind: 'rapid-slow-frame', fail: false, detail: `${f.slow.length} frame(s) over ${FRAME_BUDGET} ms during rapid clicks, worst ${Math.max(...f.slow.map((s) => s.ms))} ms` })
      add('rapid', rapid)
      r.parts.rapid = rapid.some((x) => x.fail) ? 'fail' : `ok (${clicks} clicks landed)`
    }

    if (!shell) {
      r.parts.slow = r.parts.failLoad = r.parts.failStep = 'not a /ui-shell state (the fixture read flag is /ui-shell only)'
      return r
    }

    // 4. slow reads: every read held STRESS_READ_MS
    {
      const slow = []
      await setupPage(page, { ...base, reducedMotion: false, preset: presetOf(plan) })
      resetSink(page)
      await page.goto(routeUrl(ctx.base, faceUrl(face, { reads: 'slow', readsMs: STRESS_READ_MS })), { waitUntil: 'load', timeout: 30_000 }).catch(() => {})
      await hideFixturePanel(page)
      let p
      const until = Date.now() + 2500
      do { await sleep(200); p = await probeState(page) } while (!(p.reads?.pending > 0) && Date.now() < until)
      await sleep(400)
      p = await probeState(page)
      if (p.reads?.pending > 0) {
        if (!p.loading && (p.blank || p.mainText < 40)) slow.push({ kind: 'no-loading-state', fail: true, detail: `on load: main shows nothing and no loading state while ${p.reads.pending} read(s) are out (${p.reads.pendingNames.join(', ')})` })
        r.parts.slowLoad = p.loading ? 'loading state shown' : 'no loading state'
      } else r.parts.slowLoad = 'no read out when checked'
      await sleep(STRESS_READ_MS)
      let stepFailed = null
      for (const [i, a] of plan.entries()) {
        const before = (await probeState(page)).reads?.calls ?? 0
        try { await runAction(page, a, { timeout: 6000 + STRESS_READ_MS * 2, hooks: { afterReload: () => hideFixturePanel(page) } }) } catch (e) {
          stepFailed = { step: i + 1, raw: a.raw, why: e.message }
          break
        }
        if (a.op === 'click' || a.op === 'press' || a.op === 'type') {
          const q = await probeState(page)
          if ((q.reads?.calls ?? 0) > before && q.reads?.pending > 0 && !q.loading) {
            slow.push({ kind: 'no-loading-state-step', fail: false, detail: `step ${i + 1} "${a.raw}": ${q.reads.pending} read(s) out (${q.reads.pendingNames.join(', ')}) and no loading state on screen` })
          }
        }
      }
      if (stepFailed) slow.push({ kind: 'slow-replay', fail: true, detail: `with reads held ${STRESS_READ_MS} ms the state is not reached: step ${stepFailed.step} "${stepFailed.raw}" -- ${stepFailed.why}` })
      await sleep(STRESS_READ_MS + 500)
      slow.push(...await stressLayout(page, 'slow', 'after the slow replay', ctx, face))
      slow.push(...eventFindings(drainSink(page)).map((x) => ({ ...x, kind: `slow-${x.kind}` })))
      add('slow', slow)
      r.parts.slow = slow.some((x) => x.fail) ? 'fail' : 'ok'
    }

    // 5. failed reads on load, then recovery
    {
      const fail = []
      await setupPage(page, { ...base, reducedMotion: false, preset: presetOf(plan) })
      resetSink(page)
      await page.goto(routeUrl(ctx.base, faceUrl(face, { reads: 'fail' })), { waitUntil: 'load', timeout: 30_000 }).catch(() => {})
      await hideFixturePanel(page)
      await sleep(1800)
      const p = await probeState(page)
      if (!(p.reads?.failed > 0)) r.parts.failLoad = 'no read on load'
      else {
        if (p.blank) fail.push({ kind: 'crash', fail: true, detail: `${p.reads.failed} failed read(s) on load emptied the app` })
        else if (!p.error) fail.push({ kind: 'no-error-state', fail: true, detail: `${p.reads.failed} read(s) failed on load and the screen shows no error` })
        const rc = await recover(page, 'reads failed on load', p.error)
        fail.push(...rc.findings)
        r.parts.failLoad = `${p.error ? 'error shown' : 'no error shown'}; ${rc.summary}`
      }
      fail.push(...eventFindings(drainSink(page), { ignoreFixtureFailures: true }).filter((x) => x.kind !== 'console-error').map((x) => ({ ...x, kind: x.kind === 'unhandled-read-failure' ? x.kind : `fail-${x.kind}` })))
      add('failLoad', fail)
    }

    // 6. only the last step's reads fail, then recovery
    {
      const fail = []
      // the last thing the person does (a click, key, typing or choice);
      // any waits after it are left out, they wait for what the read brings
      const ACTS = ['click', 'press', 'type', 'choose']
      const last = plan.map((a) => ACTS.includes(a.op)).lastIndexOf(true)
      const lastAct = plan[last]
      if (!lastAct) r.parts.failStep = 'no action to fail'
      else {
        const run = await replay(page, face, plan, { ...base, query: { reads: 'ok' }, stopBefore: last, record: false, settle: 300 })
        if (run.replayError) r.parts.failStep = 'could not reach the step before the last action'
        else {
          const before = (await probeState(page)).reads?.failed ?? 0
          await setReads(page, 'fail')
          try { await runAction(page, lastAct, { timeout: 6000 }) } catch { /* the target may depend on the read */ }
          await sleep(1200)
          const p = await probeState(page)
          const failed = (p.reads?.failed ?? 0) - before
          if (failed <= 0) r.parts.failStep = 'the last action reads nothing'
          else {
            if (p.blank) fail.push({ kind: 'crash', fail: true, detail: `step ${last + 1} "${lastAct.raw}": a failed read emptied the app` })
            else if (!p.error) fail.push({ kind: 'no-error-state', fail: true, detail: `step ${last + 1} "${lastAct.raw}": ${failed} read(s) failed and the screen shows no error` })
            const rc = await recover(page, `step ${last + 1} "${lastAct.raw}"`, p.error)
            fail.push(...rc.findings)
            r.parts.failStep = `${p.error ? 'error shown' : 'no error shown'}; ${rc.summary}`
          }
        }
      }
      fail.push(...eventFindings(drainSink(page), { ignoreFixtureFailures: true }).filter((x) => x.kind !== 'console-error').map((x) => ({ ...x, kind: x.kind === 'unhandled-read-failure' ? x.kind : `fail-${x.kind}` })))
      add('failStep', fail)
      await setReads(page, 'ok')
    }
  } catch (e) {
    r.findings.push({ kind: 'stress-error', fail: true, detail: String(e.message ?? e).split('\n')[0].slice(0, 200) })
  }
  return r
}

// ─── Confirming slow frames alone ─────────────────────────────────────────

async function confirmFrames(page, results, ctx, log) {
  const flagged = new Map()
  for (const r of results) {
    const f = r.findings.find((x) => x.kind === 'slow-frame')
    if (!f || !r.reached) continue
    const prev = flagged.get(r.face)
    if (!prev || r.frames.worst > prev.frames.worst) flagged.set(r.face, r)
  }
  const out = []
  for (const r of flagged.values()) {
    const job = ctx.jobsByFace.get(r.face)
    const { w, h } = parseSize(r.size)
    // warm-up, then two measured runs, alone: a slow frame counts only when
    // both runs have one (one stray frame on a busy machine is noise)
    await replay(page, job.face, job.plan, { base: ctx.base, w, h, theme: r.theme, record: false })
    drainSink(page)
    const runs = []
    for (let i = 0; i < 2; i++) {
      runs.push((await replay(page, job.face, job.plan, { base: ctx.base, w, h, theme: r.theme })).frames)
      drainSink(page)
    }
    const repeated = runs.every((f) => f.slow.length > 0)
    const aloneWorst = Math.min(...runs.map((f) => f.worst ?? 0))
    const worst = repeated ? runs[1].slow.reduce((a, b) => (b.ms > a.ms ? b : a)) : null
    out.push({ face: r.face, size: r.size, theme: r.theme, parallelWorst: r.frames.worst, aloneWorst, aloneRuns: runs.map((f) => f.worst), repeated, during: worst?.during ?? null })
    for (const x of results.filter((y) => y.face === r.face)) {
      for (const f of x.findings) if (f.kind === 'slow-frame') { f.fail = repeated; f.confirm = repeated ? `repeated alone twice: worst ${runs.map((q) => q.worst).join(' / ')} ms, e.g. during ${worst.during}` : `not repeated alone (worst ${runs.map((q) => q.worst).join(' / ')} ms)` }
    }
    log(`  frames alone ${repeated ? 'SLOW' : 'ok  '} ${r.face} ${r.size} ${r.theme}: parallel worst ${r.frames.worst} ms, alone worst ${runs.map((q) => q.worst).join(' / ')} ms`)
  }
  return out
}

// ─── Report ───────────────────────────────────────────────────────────────

function summarise(report) {
  const { matrix, stress, meta } = report
  const lines = []
  const push = (s = '') => lines.push(s)
  push(`# Click-through${meta.stress ? ' and stress' : ''} pass`)
  push()
  push(`${meta.when} · ${meta.base} · ${meta.seconds} s · ${meta.pages} pages in one browser`)
  push(`Faces: ${meta.faces} states from ${meta.files.length} file(s) (${meta.files.join(', ')}); sizes ${meta.sizes.join(', ')}; themes ${meta.themes.join(', ')}.`)
  if (meta.problems.length) { push(); push('Faces log problems:'); for (const p of meta.problems) push(`- ${p.file}: ${p.detail}`) }
  push()
  push('## Coverage')
  const states = new Set(matrix.map((r) => r.face))
  const reachedStates = new Set(matrix.filter((r) => r.reached).map((r) => r.face))
  push(`- States replayed: ${reachedStates.size} of ${states.size} reached (${states.size - reachedStates.size} need their face updated).`)
  push(`- Screens checked: ${matrix.length} (state x size x theme); ${matrix.filter((r) => r.reached && !r.findings.some((f) => f.fail)).length} clean, ${matrix.filter((r) => r.findings.some((f) => f.fail)).length} with an app failure.`)
  if (stress.length) push(`- Stress: ${stress.length} states; ${stress.filter((r) => r.parts.reach === 'ok').length} reached; ${stress.filter((r) => r.findings.some((f) => f.fail)).length} with a stress failure.`)
  push()
  const byKind = (rows, label) => {
    const kinds = new Map()
    for (const r of rows) for (const f of r.findings) {
      const e = kinds.get(f.kind) ?? { fail: 0, report: 0, states: new Set(), samples: [] }
      if (f.fail) e.fail++; else e.report++
      e.states.add(r.face)
      if (e.samples.length < 6 && !e.samples.some((s) => s.startsWith(r.face))) e.samples.push(`${r.face} · ${r.size} ${r.theme}${f.part ? ` · ${f.part}` : ''} · ${f.el ? `${f.el} -- ` : ''}${f.detail}`.slice(0, 260))
      kinds.set(f.kind, e)
    }
    push(`## ${label}`)
    if (!kinds.size) { push('- None.'); push(); return }
    for (const [k, e] of [...kinds].sort((a, b) => b[1].fail - a[1].fail || a[0].localeCompare(b[0]))) {
      push(`- **${k}**: ${e.fail} failing, ${e.report} reported, on ${e.states.size} state(s)`)
      for (const s of e.samples) push(`  - ${s}`)
    }
    push()
  }
  byKind(matrix, 'App findings by kind (sizes x themes)')
  if (stress.length) {
    byKind(stress, 'Stress findings by kind')
    push('### Stress, per state')
    for (const r of stress) push(`- ${r.face}: ${Object.entries(r.parts).map(([k, v]) => `${k} ${v}`).join('; ')}`)
    push()
  }
  if (report.frames?.length) {
    push('## Slow frames, re-run alone')
    for (const f of report.frames) push(`- ${f.repeated ? 'REPEATED' : 'not repeated'} ${f.face} (${f.size} ${f.theme}): ${f.parallelWorst} ms with 3 pages, ${f.aloneWorst} ms alone${f.during ? `, during ${f.during}` : ''}`)
    push()
  }
  const replays = new Map()
  for (const r of [...matrix, ...stress]) if (r.replay && !replays.has(r.face)) replays.set(r.face, { ...r.replay, file: r.file })
  const line = ([face, rp]) => `- ${face} (${rp.file}.json): step ${rp.step} "${rp.raw}" -- ${rp.why}${rp.via ? ` (via "${rp.via}")` : ''}`
  const blocked = [...replays].filter(([, rp]) => rp.blockedByApp)
  if (blocked.length) {
    push('## States not reached because the app broke (app failures; see page-error / crash above)')
    for (const e of blocked) push(line(e))
    push()
  }
  push('## Faces that need updating (replay failures, not app failures)')
  const stale = [...replays].filter(([, rp]) => !rp.blockedByApp)
  if (!stale.length) push('- None.')
  for (const e of stale) push(line(e))
  push()
  return lines.join('\n')
}

// ─── Main ─────────────────────────────────────────────────────────────────

async function main() {
  const started = Date.now()
  const base = argValue('base', BASE_URL ?? DEFAULT_BASE)
  const { faces: allFaces, problems } = loadFaces()
  const faces = selectFaces(allFaces, argValue('faces', 'all'))
  const sizesArg = String(argValue('sizes', 'six'))
  const sizes = sizesArg === 'six' ? SIZE_SETS.five : SIZE_SETS[sizesArg] ?? sizesArg.split(',')
  const themes = String(argValue('themes', 'dark,light')).split(',')
  const pages = Math.max(1, +argValue('pages', 3))
  const stressOnly = argValue('stress-only', false) === true
  const stressOn = stressOnly || argValue('stress', false) === true
  const confirm = argValue('no-confirm', false) !== true
  const out = argValue('out', join(WORK_DIR, 'stress'))

  const byId = new Map()
  for (const f of allFaces) { byId.set(f.key, f); if (!byId.has(f.id)) byId.set(f.id, f) }
  const jobsByFace = new Map(faces.map((face) => [face.key, { face, plan: planSteps(face, byId) }]))
  const matrixJobs = []
  if (!stressOnly) {
    for (const job of jobsByFace.values()) {
      const forced = forcedSize(job.plan)
      for (const size of forced ? [forced] : sizes) for (const theme of themes) matrixJobs.push({ ...job, size, theme })
    }
  }
  const stressJobs = stressOn ? [...jobsByFace.values()] : []
  const ctx = {
    base, jobsByFace, stressSize: String(argValue('stress-size', '1440x900')),
    words: JSON.parse(readFileSync(join(CHECKS_DIR, 'banned-words.json'), 'utf8')),
    owned: new Set(readList('owned-routes.txt')),
  }
  console.log(`clickthrough: ${faces.length} states, ${matrixJobs.length} screens${stressOn ? `, stress on ${stressJobs.length}` : ''}, ${pages} pages on ${base}`)

  const matrix = []
  const stress = []
  let frames = []
  const browser = await launch()
  const pool = []
  try {
    for (let i = 0; i < pages; i++) { const p = await newIsolatedPage(browser); attachSink(p); pool.push(p) }
    let next = 0
    let done = 0
    const total = matrixJobs.length + stressJobs.length
    const queue = [...matrixJobs.map((j) => ['m', j]), ...stressJobs.map((j) => ['s', j])]
    const worker = async (page) => {
      while (next < queue.length) {
        const [kind, job] = queue[next++]
        if (kind === 'm') {
          const r = await runJob(page, job, ctx)
          matrix.push(r)
        } else stress.push(await runStress(page, job, ctx))
        done++
        if (done % 10 === 0 || done === total) console.log(`  ${done}/${total} (${Math.round((Date.now() - started) / 1000)} s)`)
      }
    }
    await Promise.all(pool.map(worker))
    if (confirm && matrix.some((r) => r.findings.some((f) => f.kind === 'slow-frame'))) {
      console.log('confirming slow frames with one page:')
      frames = await confirmFrames(pool[0], matrix, ctx, console.log)
    }
  } finally {
    for (const p of pool) await p.__close().catch(() => {})
    await browser.close().catch(() => {})
  }

  const order = (a, b) => a.face.localeCompare(b.face) || (a.size ?? '').localeCompare(b.size ?? '') || (a.theme ?? '').localeCompare(b.theme ?? '')
  matrix.sort(order)
  stress.sort(order)
  const meta = {
    when: new Date().toISOString(), base, seconds: Math.round((Date.now() - started) / 1000), pages,
    faces: faces.length, files: [...new Set(faces.map((f) => f.file))], sizes, themes, stress: stressOn, problems,
  }
  const failing = [...matrix, ...stress].filter((r) => r.findings.some((f) => f.fail))
  const report = { status: failing.length ? 'FAIL' : 'PASS', meta, frames, matrix, stress }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 1))
  const md = summarise(report)
  writeFileSync(join(out, 'summary.md'), md)
  console.log(`\n${md}\nwritten: ${join(out, 'results.json')} and summary.md`)
  process.exit(report.status === 'PASS' ? 0 : 1)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) await main()
