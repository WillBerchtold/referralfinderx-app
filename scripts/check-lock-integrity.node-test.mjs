// scripts/check-lock-integrity.mjs: every installed entry of package-lock.json
// carries an integrity hash and comes from the public npm registry over https. Run: node --test <this file>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkLock } from './check-lock-integrity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ok = (name) => ({
  version: '1.0.0',
  resolved: `https://registry.npmjs.org/${name}/-/${name}-1.0.0.tgz`,
  integrity: 'sha512-' + 'A'.repeat(86) + '==',
});
const lock = (packages) => ({ lockfileVersion: 3, packages: { '': { name: 'app' }, ...packages } });

test('a lock whose every entry has integrity and a registry source passes', () => {
  const { failures, checked } = checkLock(lock({ 'node_modules/a': ok('a'), 'node_modules/b': ok('b') }));
  assert.deepEqual(failures, []);
  assert.equal(checked, 2);
});

test('an entry without integrity fails and is named', () => {
  const entry = { ...ok('a') };
  delete entry.integrity;
  const { failures } = checkLock(lock({ 'node_modules/a': entry, 'node_modules/b': ok('b') }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /node_modules\/a/);
  assert.match(failures[0], /integrity/);
});

test('a sha1 integrity, a git or file source, or plain http fails', () => {
  for (const bad of [
    { ...ok('a'), integrity: 'sha1-abc=' },
    { ...ok('a'), resolved: 'git+ssh://git@example.com/a.git#abc' },
    { ...ok('a'), resolved: 'file:../a' },
    { ...ok('a'), resolved: 'http://registry.npmjs.org/a/-/a-1.0.0.tgz' },
    { ...ok('a'), resolved: 'https://example.com/a-1.0.0.tgz' },
  ]) {
    const { failures } = checkLock(lock({ 'node_modules/a': bad }));
    assert.equal(failures.length, 1, JSON.stringify(bad));
  }
});

test('workspace links are not installed packages and are skipped', () => {
  const { failures, checked } = checkLock(lock({ 'node_modules/w': { link: true, resolved: 'packages/w' } }));
  assert.deepEqual(failures, []);
  assert.equal(checked, 0);
});

test('an old lock format without a packages map fails', () => {
  const { failures } = checkLock({ lockfileVersion: 1, dependencies: {} });
  assert.equal(failures.length, 1);
});

test('the real package-lock.json passes', () => {
  const out = execFileSync(process.execPath, [path.join(here, 'check-lock-integrity.mjs')], {
    cwd: path.join(here, '..'), encoding: 'utf8',
  });
  assert.match(out, /0 failures/);
});
