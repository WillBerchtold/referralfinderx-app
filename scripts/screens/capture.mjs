#!/usr/bin/env node
/**
 * Capture pass (dev-only, not shipped): stills of every logged screen state
 * (the face files under WORK_DIR, replayed as in faces.mjs) and short
 * motion clips of the states that move, for training and marketing material.
 * Fixture data only.
 *
 *   node scripts/screens/capture.mjs [--faces all|<face file>,<face id>,...]
 *        [--sizes 390x844,1920x1080] [--themes dark,light] [--pages 3]
 *        [--no-motion | --motion-only] [--motion-ms 3000] [--fps 30]
 *        [--base http://localhost:5182] [--out <dir>]
 *
 * Stills (reduced motion on, so nothing is caught mid-move): every state at
 * each size in each theme, the viewport only (main is the one scroller), the
 * dev harness panel hidden, the pointer parked in the corner:
 *   <out>/stills/<state>-<theme>-<W>x<H>.png
 * A state whose steps set their own viewport is shot at that size only.
 *
 * Motion (states whose `motion` is not "none"; 1920x1080 dark, reduced
 * motion off, one page at a time so frames are not starved): the state's
 * steps run up to its last action, then Chrome DevTools screencast frames
 * are recorded from just before that action (or from the page load, for a
 * state with no action) for --motion-ms, resampled to a steady --fps:
 *   <out>/motion/<state>/frame-NNN.jpg + clip.json (fps, frames, caption)
 *   <out>/motion/<state>.mp4   H.264, yuv420p, faststart
 *   <out>/motion/<state>.webm  VP9
 * encoded with ffmpeg (FFMPEG env var, else `ffmpeg` on
 * the PATH). Without ffmpeg the frames and clip.json are kept.
 *
 * <out>/index.json maps each state to its files and its plain "use" line
 * (the caption); a partial run merges into the existing index.
 * Default <out>: the capture/ folder under WORK_DIR. One browser, closed in a finally.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { BASE_URL, WORK_DIR } from './paths.mjs'
import { DEFAULT_BASE, argValue, launch, openRoute, parseSize, routeUrl, sleep } from './browser.mjs'
import {
  ReplayError, faceUrl, forcedSize, hasMotion, hideFixturePanel, loadFaces, newIsolatedPage, planSteps, presetOf,
  runAction, selectFaces, setupPage,
} from './faces.mjs'

export const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'

/** True when FFMPEG runs (`ffmpeg -version`), whether it is a path or a name on PATH. */
function ffmpegRuns() {
  try { execFileSync(FFMPEG, ['-version'], { stdio: 'ignore', timeout: 10_000 }); return true } catch { return false }
}

const ACTS = new Set(['click', 'press', 'type', 'choose'])
const SETTLE_MS = 900
const slash = (p) => p.split('\\').join('/')

/** The harness panel stays hidden from the first paint (motion starts at load). */
async function hidePanelFromFirstPaint(page) {
  if (page.__panelHidden) return
  await page.evaluateOnNewDocument(() => {
    const hide = () => {
      for (const el of document.querySelectorAll('[data-fixture]')) el.style.display = 'none'
    }
    new MutationObserver(hide).observe(document, { childList: true, subtree: true })
  })
  page.__panelHidden = true
}

/** Fresh load, then the steps up to (not including) `stopBefore`. */
async function reach(page, face, plan, { base, w, h, theme, reducedMotion, stopBefore = plan.length }) {
  await setupPage(page, { w, h, theme, reducedMotion, preset: presetOf(plan) })
  const load = await openRoute(page, base, faceUrl(face), { settleMs: 500 })
  // the theme the page painted must be the one asked for, or the file name lies
  if (load.theme && load.theme !== theme) return { step: 0, raw: '(load)', why: `asked for ${theme}, page painted ${load.theme}` }
  const hooks = { afterReload: () => hideFixturePanel(page) }
  for (const [i, a] of plan.slice(0, stopBefore).entries()) {
    try { await runAction(page, a, { timeout: 8000, hooks }) } catch (e) {
      return { step: i + 1, raw: a.raw, why: e instanceof ReplayError ? e.message : String(e.message ?? e).split('\n')[0] }
    }
  }
  return null
}

// ─── Stills ───────────────────────────────────────────────────────────────

async function shootStill(page, job, ctx) {
  const { face, plan } = job
  const { w, h } = parseSize(job.size)

  const failed = await reach(page, face, plan, { base: ctx.base, w, h, theme: job.theme, reducedMotion: true })
  if (failed) return { face: face.key, size: job.size, theme: job.theme, error: `face needs updating: step ${failed.step} "${failed.raw}" -- ${failed.why}` }
  await sleep(SETTLE_MS)
  await hideFixturePanel(page)
  const vp = page.viewport()
  await page.mouse.move(vp.width - 1, vp.height - 1).catch(() => {})
  await sleep(150)
  // the size the state actually ended at (a step can set its own)
  const real = join(ctx.out, 'stills', `${face.key}-${job.theme}-${vp.width}x${vp.height}.png`)
  await page.screenshot({ path: real, type: 'png' })
  return { face: face.key, size: `${vp.width}x${vp.height}`, theme: job.theme, file: real }
}

// ─── Motion ───────────────────────────────────────────────────────────────

/**
 * Record a clip of `face`. Screencast frames arrive when the page repaints
 * (irregular); they are resampled onto a steady fps grid by their swap time.
 */
async function recordMotion(page, job, ctx) {
  const { face, plan } = job
  const { w, h } = parseSize(forcedSize(plan) ?? '1920x1080')
  const dir = join(ctx.out, 'motion', face.key)
  const lastAct = plan.map((a) => ACTS.has(a.op)).lastIndexOf(true)
  const res = { face: face.key, size: `${w}x${h}`, theme: 'dark' }
  await hidePanelFromFirstPaint(page)

  // warm the modules and fixture for this state, so the clip is not a cold load
  const warm = await reach(page, face, plan, { base: ctx.base, w, h, theme: 'dark', reducedMotion: false })
  if (warm) return { ...res, error: `face needs updating: step ${warm.step} "${warm.raw}" -- ${warm.why}` }

  const cdp = await page.createCDPSession()
  const frames = []
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ t: metadata.timestamp, data })
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  let t0
  const pre = 0.2
  const span = ctx.motionMs / 1000
  try {
    if (lastAct === -1) {
      // motion on arrival: record the load itself, from the app's first paint
      await setupPage(page, { w, h, theme: 'dark', reducedMotion: false, preset: presetOf(plan) })
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: w, maxHeight: h, everyNthFrame: 1 })
      await page.goto(routeUrl(ctx.base, faceUrl(face)), { waitUntil: 'domcontentloaded', timeout: 30_000 })
      await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0, { timeout: 15_000 }).catch(() => {})
      t0 = Date.now() / 1000
      await sleep(span * 1000)
      for (const a of plan) if (!ACTS.has(a.op)) await runAction(page, a, { timeout: 4000 }).catch(() => {})
    } else {
      const failed = await reach(page, face, plan, { base: ctx.base, w, h, theme: 'dark', reducedMotion: false, stopBefore: lastAct })
      if (failed) return { ...res, error: `face needs updating: step ${failed.step} "${failed.raw}" -- ${failed.why}` }
      await sleep(600)
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: w, maxHeight: h, everyNthFrame: 1 })
      await sleep(pre * 1000 + 100)
      t0 = Date.now() / 1000
      const endAt = Date.now() + span * 1000
      try {
        for (const a of plan.slice(lastAct)) await runAction(page, a, { timeout: 4000 })
      } catch (e) {
        return { ...res, error: `face needs updating: step ${e.step + 1 || lastAct + 1} "${e.raw ?? ''}" -- ${e.message}` }
      }
      await sleep(Math.max(0, endAt - Date.now()))
    }
  } finally {
    await cdp.send('Page.stopScreencast').catch(() => {})
    await cdp.detach().catch(() => {})
  }
  if (!frames.length) return { ...res, error: 'no screencast frames arrived' }

  // resample: frame k shows the latest screencast frame at or before its time
  frames.sort((a, b) => a.t - b.t)
  const start = t0 - pre
  const count = Math.min(Math.round((span + pre) * ctx.fps), Math.round(3 * ctx.fps))
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  let j = 0
  let changes = 0
  let lastIdx = -1
  for (let k = 0; k < count; k++) {
    const at = start + k / ctx.fps
    while (j + 1 < frames.length && frames[j + 1].t <= at) j++
    if (j !== lastIdx) { changes++; lastIdx = j }
    writeFileSync(join(dir, `frame-${String(k + 1).padStart(3, '0')}.jpg`), Buffer.from(frames[j].data, 'base64'))
  }
  const clip = {
    state: face.key, fps: ctx.fps, frames: count, durationMs: Math.round((count / ctx.fps) * 1000),
    width: w, height: h, theme: 'dark', reducedMotion: false,
    caption: face.use ?? '', motion: face.motion ?? '', screencastFrames: frames.length, distinctFrames: changes,
    from: lastAct === -1 ? 'page load' : `step ${lastAct + 1}: ${plan[lastAct].raw}`,
  }

  // encode
  const mp4 = join(ctx.out, 'motion', `${face.key}.mp4`)
  const webm = join(ctx.out, 'motion', `${face.key}.webm`)
  const input = ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(ctx.fps), '-i', join(dir, 'frame-%03d.jpg'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv,format=yuv420p', '-color_range', 'tv']
  if (ctx.ffmpeg) {
    try {
      execFileSync(ctx.ffmpeg, [...input, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { timeout: 120_000, stdio: 'pipe' })
      clip.mp4 = slash(relative(ctx.out, mp4))
    } catch (e) { clip.mp4Error = String(e.stderr ?? e.message).slice(0, 200) }
    try {
      execFileSync(ctx.ffmpeg, [...input, '-c:v', 'libvpx-vp9', '-crf', '34', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-pix_fmt', 'yuv420p', webm], { timeout: 180_000, stdio: 'pipe' })
      clip.webm = slash(relative(ctx.out, webm))
    } catch (e) { clip.webmError = String(e.stderr ?? e.message).slice(0, 200) }
  } else clip.encodeSkipped = `ffmpeg not found at ${FFMPEG}`
  writeFileSync(join(dir, 'clip.json'), JSON.stringify(clip, null, 1))
  return { ...res, dir, clip }
}

// ─── Main ─────────────────────────────────────────────────────────────────

async function main() {
  const started = Date.now()
  const base = argValue('base', BASE_URL ?? DEFAULT_BASE)
  const out = argValue('out', join(WORK_DIR, 'capture'))
  const { faces: allFaces } = loadFaces()
  const faces = selectFaces(allFaces, argValue('faces', 'all'))
  const sizes = String(argValue('sizes', '390x844,1920x1080')).split(',')
  const themes = String(argValue('themes', 'dark,light')).split(',')
  const pages = Math.max(1, +argValue('pages', 3))
  const motionOnly = argValue('motion-only', false) === true
  const motionOn = argValue('no-motion', false) !== true
  const ctx = {
    base, out, fps: +argValue('fps', 30), motionMs: Math.min(3000, +argValue('motion-ms', 2800)),
    ffmpeg: ffmpegRuns() ? FFMPEG : null,
  }
  mkdirSync(join(out, 'stills'), { recursive: true })
  mkdirSync(join(out, 'motion'), { recursive: true })

  const byId = new Map()
  for (const f of allFaces) { byId.set(f.key, f); if (!byId.has(f.id)) byId.set(f.id, f) }
  const jobs = faces.map((face) => ({ face, plan: planSteps(face, byId) }))
  const stillJobs = []
  if (!motionOnly) {
    for (const job of jobs) {
      const forced = forcedSize(job.plan)
      for (const size of forced ? [forced] : sizes) for (const theme of themes) stillJobs.push({ ...job, size, theme })
    }
  }
  const motionJobs = motionOn ? jobs.filter((j) => hasMotion(j.face)) : []
  console.log(`capture: ${faces.length} states, ${stillJobs.length} stills, ${motionJobs.length} motion clips on ${base}${ctx.ffmpeg ? '' : ' (no ffmpeg: frames only)'}`)

  const stills = []
  const motion = []
  const browser = await launch()
  const pool = []
  try {
    for (let i = 0; i < Math.min(pages, Math.max(1, stillJobs.length)); i++) pool.push(await newIsolatedPage(browser))
    let next = 0
    const worker = async (page) => {
      while (next < stillJobs.length) {
        const job = stillJobs[next++]
        let r
        try { r = await shootStill(page, job, ctx) } catch (e) { r = { face: job.face.key, size: job.size, theme: job.theme, error: String(e.message ?? e).split('\n')[0].slice(0, 200) } }
        stills.push(r)
        if (stills.length % 10 === 0 || stills.length === stillJobs.length) console.log(`  stills ${stills.length}/${stillJobs.length} (${Math.round((Date.now() - started) / 1000)} s)`)
      }
    }
    await Promise.all(pool.map(worker))
    // motion: one page, nothing else running in this browser
    for (const p of pool.slice(1)) await p.__close()
    const page = pool[0] ?? await newIsolatedPage(browser)
    if (!pool.length) pool.push(page)
    for (const job of motionJobs) {
      let r
      try { r = await recordMotion(page, job, ctx) } catch (e) { r = { face: job.face.key, error: String(e.message ?? e).split('\n')[0].slice(0, 200) } }
      motion.push(r)
      console.log(`  motion ${motion.length}/${motionJobs.length} ${r.face}: ${r.error ?? `${r.clip.frames} frames (${r.clip.distinctFrames} distinct)${r.clip.mp4 ? ', mp4' : ''}${r.clip.webm ? ', webm' : ''}`}`)
    }
  } finally {
    for (const p of pool) await p.__close?.().catch(() => {})
    await browser.close().catch(() => {})
  }

  // index.json: merge this run into what is there
  const indexPath = join(out, 'index.json')
  let index = { states: {} }
  try { index = JSON.parse(readFileSync(indexPath, 'utf8')) } catch { /* first run */ }
  index.states ??= {}
  for (const { face } of jobs) {
    const prev = index.states[face.key] ?? {}
    const mine = stills.filter((s) => s.face === face.key)
    const clip = motion.find((m) => m.face === face.key)
    const stillFiles = new Set([...(prev.stills ?? []), ...mine.filter((s) => s.file).map((s) => slash(relative(out, s.file)))])
    index.states[face.key] = {
      id: face.id, file: face.file, route: face.route, url: face.url, role: face.role, state: face.state, use: face.use ?? '',
      stills: [...stillFiles].sort(),
      motion: clip && !clip.error
        ? { frames: slash(relative(out, clip.dir)), clip: slash(relative(out, join(clip.dir, 'clip.json'))), mp4: clip.clip.mp4 ?? null, webm: clip.clip.webm ?? null, fps: clip.clip.fps, frameCount: clip.clip.frames }
        : (clip ? null : prev.motion ?? null),
      problems: [...mine.filter((s) => s.error).map((s) => `${s.size} ${s.theme}: ${s.error}`), ...(clip?.error ? [`motion: ${clip.error}`] : [])],
    }
  }
  index.generated = new Date().toISOString()
  index.base = base
  writeFileSync(indexPath, JSON.stringify(index, null, 1))

  const stillFails = stills.filter((s) => s.error)
  const motionFails = motion.filter((m) => m.error)
  console.log(`\nstills: ${stills.length - stillFails.length}/${stills.length} written; motion: ${motion.length - motionFails.length}/${motion.length} clips (${Math.round((Date.now() - started) / 1000)} s)`)
  for (const s of stillFails) console.log(`  still ${s.face} ${s.size} ${s.theme}: ${s.error}`)
  for (const m of motionFails) console.log(`  motion ${m.face}: ${m.error}`)
  console.log(`written: ${indexPath}`)
  process.exit(stillFails.length || motionFails.length ? 1 : 0)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) await main()
