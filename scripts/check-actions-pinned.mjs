#!/usr/bin/env node
/**
 * check-actions-pinned.mjs: every `uses:` in the workflow files names a full commit (owner/repo@<40 hex>), never a
 * tag or branch.
 *
 * Why: a tag can be moved to other code by whoever controls the action's repository, and the deploy job holds the
 * Cloudflare token. A pinned commit cannot change under us. Local actions (`./`) are allowed.
 *
 * usage: node scripts/check-actions-pinned.mjs [--dir <workflows-dir>] | --self-test
 * Exit codes: 0 clean; 1 an action is not pinned (or the self-test failed); 2 usage.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/
const USES = /^\s*-?\s*uses:\s*(\S+)/

export function loose(text) {
  const out = []
  text.split('\n').forEach((line, i) => {
    const m = USES.exec(line)
    if (m && !m[1].startsWith('./') && !PINNED.test(m[1])) out.push(`line ${i + 1}: ${m[1]}`)
  })
  return out
}

const args = process.argv.slice(2)
if (args[0] === '--self-test') {
  const bad = loose('    - uses: actions/checkout@v4\n    - uses: actions/setup-node@main\n')
  const good = loose('    - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4\n    - uses: ./local\n')
  const ok = bad.length === 2 && good.length === 0
  console.log(`check-actions-pinned self-test: ${ok ? 'pass' : 'FAIL'}`)
  process.exit(ok ? 0 : 1)
}
if (args.length && !(args[0] === '--dir' && args[1])) { console.error('usage: check-actions-pinned.mjs [--dir <dir>] | --self-test'); process.exit(2) }
const dir = args[1] || '.github/workflows'
const problems = []
let count = 0
for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
  const text = readFileSync(join(dir, f), 'utf8')
  count += text.split('\n').filter((l) => USES.test(l)).length
  for (const p of loose(text)) problems.push(`${f} ${p}`)
}
for (const p of problems) console.log(`FAIL ${p}: pin it to a full commit`)
console.log(`check-actions-pinned: ${count} uses, ${problems.length} not pinned`)
process.exit(problems.length || !count ? 1 : 0)
