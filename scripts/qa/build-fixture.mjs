#!/usr/bin/env node
/**
 * The QA fixture build: a dev-flavored static build of this
 * checkout for `journeys.mjs --dist DIR`.
 *
 *   node scripts/qa/build-fixture.mjs --outDir DIR
 *
 * Its build values come only from the committed scripts/qa/fixture-env.json (fictional .example hosts,
 * labels in place of keys). It reads no .env file: Vite's envDir is pointed at an empty folder, and any
 * VITE_ value already in the shell is dropped. It refuses to run if the fixture is missing, names a value
 * the app does not read, or holds anything that is not a fictional value.
 * Exit 0 built, 2 refused or failed.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const FIXTURE = join(HERE, 'fixture-env.json')
export const NAMES = ['VITE_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_TURNSTILE_SITE_KEY']
const URL_NAMES = new Set(['VITE_API_URL', 'VITE_SUPABASE_URL'])

/** Problems with a parsed fixture; empty when every value is fictional. */
export function fixtureProblems(fx) {
  if (!fx || typeof fx !== 'object' || Array.isArray(fx)) return ['the fixture is not an object']
  const out = []
  for (const k of Object.keys(fx)) if (k !== '_note' && !NAMES.includes(k)) out.push(`${k}: not a value the app reads`)
  for (const k of NAMES) {
    const v = fx[k]
    if (typeof v !== 'string' || !v) { out.push(`${k}: missing`); continue }
    if (URL_NAMES.has(k)) {
      let u = null
      try { u = new URL(v) } catch {}
      if (!u || u.protocol !== 'https:' || u.username || u.password || !u.hostname.endsWith('.example')) out.push(`${k}: must be an https address under .example, with no user or password`)
    } else if (!/^qa-fixture-[a-z-]+$/.test(v)) out.push(`${k}: must be a qa-fixture- label`)
  }
  return out
}

/** The build empties its out folder, so it only ever writes into a new folder, an empty one, or one it made
 * itself (holding MARKER). Any other folder, the checkout or anything above it included, whatever its spelling
 * (case, symlinks, trailing slash), is refused before Vite runs. */
export const MARKER = '.qa-fixture-build'
export function outDirProblem(out) {
  if (!existsSync(out)) return ''
  let st
  try { st = statSync(out) } catch { return `cannot read ${out}` }
  if (!st.isDirectory()) return `${out} is not a folder`
  const items = readdirSync(out)
  if (items.length === 0 || items.includes(MARKER)) return ''
  return `${out} is not empty and was not made by this build; give a new or empty folder`
}

export function loadFixture(file = FIXTURE) {
  if (!existsSync(file)) throw new Error(`the fixture ${file} is missing`)
  const fx = JSON.parse(readFileSync(file, 'utf8'))
  const problems = fixtureProblems(fx)
  if (problems.length) throw new Error(`the fixture is refused: ${problems.join('; ')}`)
  return Object.fromEntries(NAMES.map((k) => [k, fx[k]]))
}

async function main(argv) {
  const i = argv.indexOf('--outDir')
  const outDir = i >= 0 ? argv[i + 1] : ''
  if (!outDir || outDir.startsWith('-')) { console.error('usage: build-fixture.mjs --outDir DIR'); return 2 }
  const root = resolve(HERE, '../..')
  const out = resolve(outDir)
  const why = outDirProblem(out)
  if (why) { console.error(`refused: ${why}`); return 2 }
  let values
  try { values = loadFixture() } catch (e) { console.error(`refused: ${e.message}`); return 2 }
  for (const k of Object.keys(process.env)) if (k.startsWith('VITE_')) delete process.env[k]
  Object.assign(process.env, values, { NODE_ENV: 'development' })
  const emptyEnvDir = mkdtempSync(join(tmpdir(), 'qa-fixture-envdir-'))
  try {
    const { build } = await import('vite')
    await build({ root, mode: 'qa', envDir: emptyEnvDir, logLevel: 'warn', build: { outDir: out, emptyOutDir: true } })
  } catch (e) {
    console.error(`build failed: ${e?.message ?? e}`); return 2
  } finally {
    rmSync(emptyEnvDir, { recursive: true, force: true })
  }
  writeFileSync(join(out, MARKER), 'Made by scripts/qa/build-fixture.mjs; it may empty this folder on the next build.\n')
  console.log(`built ${out} from scripts/qa/fixture-env.json`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c))
}
