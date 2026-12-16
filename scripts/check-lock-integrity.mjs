#!/usr/bin/env node
/**
 * check-lock-integrity.mjs -- every installed entry of package-lock.json carries an integrity hash (sha512) and
 * comes from the public npm registry over https.
 *
 * Why beside `npm ci`: npm ci already refuses a download whose bytes do not match the lock's integrity
 * (EINTEGRITY), but an entry with no integrity at all is installed unchecked, and a git, file or other-host
 * source bypasses the registry. This fails on either, naming the entry. Workspace links are not downloads and
 * are skipped.
 *
 *   node scripts/check-lock-integrity.mjs [package-lock.json]
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REGISTRY = 'https://registry.npmjs.org/';

export function checkLock(lock) {
  const failures = [];
  if (!lock || typeof lock.packages !== 'object' || (lock.lockfileVersion ?? 0) < 2) {
    return { failures: ['the lock has no `packages` map (lockfileVersion 2 or 3 is required)'], checked: 0 };
  }
  let checked = 0;
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (key === '' || entry.link) continue;
    checked += 1;
    const name = key || '(root)';
    if (typeof entry.integrity !== 'string' || !entry.integrity.startsWith('sha512-')) {
      failures.push(`${name}@${entry.version ?? '?'}: no sha512 integrity in the lock`);
      continue;
    }
    if (typeof entry.resolved !== 'string' || !entry.resolved.startsWith(REGISTRY)) {
      failures.push(`${name}@${entry.version ?? '?'}: resolved from ${entry.resolved ?? 'nowhere'}, not ${REGISTRY}`);
    }
  }
  return { failures, checked };
}

function main(argv) {
  const file = argv[0] ?? 'package-lock.json';
  const { failures, checked } = checkLock(JSON.parse(readFileSync(file, 'utf8')));
  for (const line of failures) console.log(line);
  console.log(`lock integrity: ${checked} packages, each with a sha512 integrity from ${REGISTRY}; ${failures.length} failures`);
  return failures.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
