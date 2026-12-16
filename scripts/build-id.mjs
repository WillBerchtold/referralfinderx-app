#!/usr/bin/env node
/**
 * build-id.mjs: a build's fingerprint.
 *
 *   node scripts/build-id.mjs <dir>     writes <dir>/build-id.txt (64 hex and a newline) and prints the id
 *
 * The id is the sha256 hex of the sorted lines `relpath\0sha256(file)\n`, one per file under <dir> except
 * <dir>/build-id.txt itself. relpath uses `/` on every platform. Deterministic: no time, no commit, no file
 * order, no modes. Two builds with the same bytes get the same id; one changed byte anywhere changes it.
 *
 * A deploy job can compare it with the live one and skip a part
 * whose build equals what is live. `npm run build` ends with `node scripts/build-id.mjs
 * dist`, `npm run build:console` with `node scripts/build-id.mjs dist-console`.
 *
 * Exit codes: 0 written; 2 usage or an unreadable directory.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BUILD_ID_FILE = 'build-id.txt'

/** Every file under dir as a `/`-joined relative path, depth first. Symlinks are not followed. */
function listFiles(dir, prefix = '') {
  const out = []
  for (const e of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...listFiles(dir, rel))
    else if (e.isFile()) out.push(rel)
  }
  return out
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** The build id of dir (64 hex). Throws when dir cannot be read. */
export function buildId(dir) {
  const lines = listFiles(dir)
    .filter((rel) => rel !== BUILD_ID_FILE)
    .map((rel) => `${rel}\0${sha256(readFileSync(join(dir, rel)))}\n`)
    .sort()
  return sha256(lines.join(''))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const dir = process.argv[2]
  if (!dir || process.argv.length > 3) {
    console.error('usage: node scripts/build-id.mjs <dir>')
    process.exit(2)
  }
  let id
  try {
    id = buildId(dir)
  } catch (err) {
    console.error(`build-id: cannot read ${dir}: ${err.message}`)
    process.exit(2)
  }
  writeFileSync(join(dir, BUILD_ID_FILE), `${id}\n`)
  console.log(`build-id ${dir}: ${id}`)
}
