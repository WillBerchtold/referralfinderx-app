#!/usr/bin/env node
// "Fixed dates in tests": a test line that ADDS a date literal near the run date (from 14 days before to 60 days
// after it) goes stale as the calendar moves, so the light checks refuse it unless its file really freezes the clock
// (vi.useFakeTimers or vi.setSystemTime in code; a comment naming them, or any marker comment, does not count).
// Names file and line.
//
// Diff mode (the default): only lines added since the merge base with origin/main (committed, staged, unstaged or in a
// new file) are judged. The whole-tree count of older hits is printed as information and is never red.
//
//   node scripts/check-fixed-dates.mjs [--root DIR] [--today YYYY-MM-DD] [--base REF] [--list] [--all]
//   --base REF  the branch to compare with (default origin/main)
//   --all       the whole-tree run: every hit is red
//   --list      print each hit and exit 0
// Exit: 0 none, 1 at least one hit (a read error counts as a hit), 2 bad arguments.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const BEFORE_DAYS = 14;
const AFTER_DAYS = 60;
const FREEZE = /\bvi\.(useFakeTimers|setSystemTime)\b/;
const TEST_FILE = /\.(test|node-test|spec)\.(m?[jt]sx?)$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);
// 2026-11-21, 2026-11-21T12:00:00Z: a four-digit year, month 01-12, day 01-31, not part of a longer digit run.
const ISO = /(?<![\d.])(20\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?!\d)/g;

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const root = opt('--root') ?? fileURLToPath(new URL('..', import.meta.url));
const base = opt('--base') ?? 'origin/main';
const all = args.includes('--all');
const listOnly = args.includes('--list');
const today = new Date(`${opt('--today') ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`);
if (Number.isNaN(today.getTime())) { console.error('check-fixed-dates: --today must be YYYY-MM-DD'); process.exit(2); }
const lo = today.getTime() - BEFORE_DAYS * 86400000;
const hi = today.getTime() + AFTER_DAYS * 86400000;
const todayText = today.toISOString().slice(0, 10);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) yield* walk(p);
    else if (TEST_FILE.test(name)) yield p;
  }
}

// A real freeze only: comments are blanked first (same length, so line numbers hold), so a comment cannot freeze a file.
function frozen(text) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return FREEZE.test(text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:'"`])\/\/[^\n]*/g, (m, a) => a + blank(m.slice(a.length))));
}

function near(line) {
  const out = [];
  for (const m of line.matchAll(ISO)) {
    const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
    if (t >= lo && t <= hi) out.push(m[0]);
  }
  return out;
}

const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// Whole tree: every near date in an unfrozen test file.
function wholeTree() {
  const hits = [];
  for (const file of walk(root)) {
    let text;
    try { text = readFileSync(file, 'utf8'); } catch (e) { hits.push(`${relative(root, file)}:0: unreadable (${e.code ?? e.message})`); continue; }
    if (frozen(text)) continue;
    text.split('\n').forEach((line, i) => { for (const d of near(line)) hits.push(`${relative(root, file)}:${i + 1}: ${d}`); });
  }
  return hits;
}

// Diff mode: lines added since the merge base. Any git failure is a hit, never a pass.
function addedLines() {
  const mb = git('merge-base', 'HEAD', base).trim();
  const out = new Map(); // file -> Set of line numbers
  const add = (f, n) => { if (!out.has(f)) out.set(f, new Set()); out.get(f).add(n); };
  const diff = git('diff', '-U0', '--no-color', '--no-ext-diff', '--relative', '--diff-filter=AMR', mb, '--', '.');
  let file = null;
  let next = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l.startsWith('+++ b/') ? l.slice(6) : null; continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { next = Number(h[1]); continue; }
    if (file && l.startsWith('+') && !l.startsWith('+++')) { add(file, next); next += 1; }
  }
  for (const f of git('ls-files', '--others', '--exclude-standard', '--', '.').split('\n').filter(Boolean)) out.set(f, null); // null = every line
  return out;
}

function branchHits() {
  const hits = [];
  let added;
  try { added = addedLines(); } catch (e) { return [`git: could not compare with ${base} (${String(e.stderr || e.message).trim().split('\n')[0]})`]; }
  for (const [rel, set] of added) {
    const name = rel.split('/').pop();
    if (!TEST_FILE.test(name) || rel.split('/').some((p) => SKIP_DIRS.has(p))) continue;
    let text;
    try { text = readFileSync(join(root, rel), 'utf8'); } catch (e) { hits.push(`${rel}:0: unreadable (${e.code ?? e.message})`); continue; }
    if (frozen(text)) continue;
    text.split('\n').forEach((line, i) => { if (set === null || set.has(i + 1)) for (const d of near(line)) hits.push(`${rel}:${i + 1}: ${d}`); });
  }
  return hits;
}

const hits = all ? wholeTree() : branchHits();
if (!all) {
  let n = 0;
  try { n = wholeTree().length; } catch { n = -1; }
  console.log(`check-fixed-dates: information only, ${n < 0 ? 'unknown' : n} older date literal(s) near ${todayText} sit in test files that do not freeze the clock`);
}
if (hits.length === 0) { console.log(`check-fixed-dates: no near-today date added since the merge base with ${all ? 'the whole tree' : base} in a test that does not freeze the clock`); process.exit(0); }
for (const h of hits) console.error(h);
console.error(`check-fixed-dates: ${hits.length} near-today date(s) (${BEFORE_DAYS} days before to ${AFTER_DAYS} days after ${todayText}) added in a test that does not freeze the clock (vi.useFakeTimers or vi.setSystemTime in code; a comment does not count). Freeze the clock or use a date outside the window`);
process.exit(listOnly ? 0 : 1);
