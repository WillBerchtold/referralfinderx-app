#!/usr/bin/env node
// "Dependency audit (high)": `npm audit --audit-level=high` with dated passes read from scripts/audit-passes.json.
//
// A pass is data, not code: { id, package, reason, added, ends } with days as YYYY-MM-DD. The list is refused (the
// check fails) when an entry misses a field, was added later than today, has a severity other than high (a critical
// can never be passed), is a runtime dependency in package.json, ends more than 14 days after it was added, names a package that ships
// (the runtime audit, `npm audit --omit=dev`, must stay clean of it) or has a patched release (fixAvailable).
// A pass covers its advisory through the end of its last day (Eastern); every other high or critical advisory fails.
// The runtime audit is a separate step and has no pass.
//
//   node scripts/audit-high.mjs                          runs npm audit --json in this checkout
//   node scripts/audit-high.mjs --from FILE [--runtime-from FILE] [--passes FILE] [--package FILE] [--now ISO]
//                                                        reads saved `npm audit --json` output (for checking this script)
// Exit: 0 nothing blocking, 1 a blocking advisory, a refused pass, or an audit that could not be read.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAX_PASS_DAYS = 14;
const BLOCKING = new Set(['high', 'critical']);

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const now = new Date(opt('--now') ?? Date.now());
const root = fileURLToPath(new URL('..', import.meta.url));

function readAudit(from, cmdArgs) {
  let raw;
  if (from) raw = readFileSync(from, 'utf8');
  else {
    try {
      raw = execFileSync('npm', cmdArgs, { encoding: 'utf8', maxBuffer: 64 << 20 });
    } catch (e) {
      raw = e.stdout; // npm audit exits non-zero when it finds anything; the JSON is still on stdout
    }
  }
  let report;
  try {
    report = JSON.parse(raw);
  } catch {
    console.error('audit-high: npm audit did not return JSON; failing');
    process.exit(1);
  }
  if (report.error || typeof report.vulnerabilities !== 'object') {
    console.error('audit-high: npm audit returned an error; failing', report.error ?? '');
    process.exit(1);
  }
  return report;
}

const report = readAudit(opt('--from'), ['audit', '--json']);
// What ships: the runtime audit. With --from and no --runtime-from there is nothing to read (a check of this script).
const runtime = opt('--from') && !opt('--runtime-from') ? { vulnerabilities: {} } : readAudit(opt('--runtime-from'), ['audit', '--omit=dev', '--json']);
// The lock file says which packages are not dev-only (read in a real run, or with --lock).
const lockPath = opt('--lock') ?? (opt('--from') ? undefined : `${root}package-lock.json`);
const lock = lockPath ? JSON.parse(readFileSync(lockPath, 'utf8')) : undefined;

const pkgJson = JSON.parse(readFileSync(opt('--package') ?? `${root}package.json`, 'utf8'));
const declaredRuntime = new Set(Object.keys(pkgJson.dependencies ?? {}));

const DAY = 86400000;
const dayMs = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? Date.parse(`${d}T00:00:00Z`) : NaN);
const easternDay = (at) => at.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// The pass list: every entry is checked, whether or not its advisory is in today's audit.
const refused = [];
const passes = new Map();
const list = JSON.parse(readFileSync(opt('--passes') ?? `${root}scripts/audit-passes.json`, 'utf8'));
for (const [n, p] of (Array.isArray(list) ? list : list.passes ?? []).entries()) {
  const label = `pass ${n + 1} (${p?.id ?? 'no id'})`;
  const missing = ['id', 'package', 'reason', 'added', 'ends'].filter((k) => !p?.[k] || typeof p[k] !== 'string');
  if (missing.length) { refused.push(`${label} is missing ${missing.join(', ')}`); continue; }
  const added = dayMs(p.added);
  const ends = dayMs(p.ends);
  if (Number.isNaN(added) || Number.isNaN(ends)) { refused.push(`${label} needs added and ends as YYYY-MM-DD`); continue; }
  if (p.added > easternDay(now)) { refused.push(`${label} was added ${p.added}, later than today (${easternDay(now)})`); continue; }
  const auditedSeverities = (report.vulnerabilities[p.package]?.via ?? []).filter((v) => typeof v === 'object' && String(v.url ?? '').split('/').pop() === p.id).map((v) => v.severity);
  if ((p.severity !== undefined && p.severity !== 'high') || auditedSeverities.some((sv) => sv !== 'high')) { refused.push(`${label} has severity ${p.severity !== undefined && p.severity !== 'high' ? p.severity : auditedSeverities.find((sv) => sv !== 'high')}; only a high can be passed, never a critical`); continue; }
  if (ends - added > MAX_PASS_DAYS * DAY) { refused.push(`${label} ends ${Math.round((ends - added) / DAY)} days after it was added; the limit is ${MAX_PASS_DAYS} days`); continue; }
  const shipsInAudit = Object.hasOwn(runtime.vulnerabilities, p.package);
  const shipsInLock = lock && Object.entries(lock.packages ?? {}).some(([k, v]) => k.split('node_modules/').pop() === p.package && !v.dev && !v.devOptional);
  if (declaredRuntime.has(p.package)) { refused.push(`${label} names ${p.package}, a runtime dependency in package.json; the runtime audit must stay clean`); continue; }
  if (shipsInAudit || shipsInLock) { refused.push(`${label} names ${p.package}, which ships; the runtime audit must stay clean`); continue; }
  if (report.vulnerabilities[p.package]?.fixAvailable) { refused.push(`${label}: ${p.package} has a patched release; bump it instead`); continue; }
  passes.set(p.id, p);
}

// The advisories themselves are the `via` entries that are objects; string entries point at another package.
const blocking = [];
const accepted = [];
const today = easternDay(now);
for (const [pkg, v] of Object.entries(report.vulnerabilities)) {
  for (const via of v.via ?? []) {
    if (typeof via !== 'object' || !BLOCKING.has(via.severity)) continue;
    const id = String(via.url ?? '').split('/').pop();
    const pass = passes.get(id);
    if (pass && pass.package === pkg && today <= pass.ends) accepted.push(`${id} (${pkg} ${via.range}) until ${pass.ends}: ${pass.reason}`);
    else blocking.push(`${via.severity} ${id || via.title} in ${pkg} ${via.range ?? ''}`.trim());
  }
}
// A package rated high or critical with no advisory of its own that resolves to the list above still counts.
const counted = (report.metadata?.vulnerabilities?.high ?? 0) + (report.metadata?.vulnerabilities?.critical ?? 0);
if (counted > 0 && blocking.length === 0 && accepted.length === 0) blocking.push(`${counted} high or critical, no advisory listed`);

for (const a of [...new Set(accepted)]) console.log(`pass (listed in audit-passes.json): ${a}`);
for (const r of refused) console.error(`refused: ${r}`);
if (blocking.length || refused.length) {
  for (const b of [...new Set(blocking)]) console.error(`blocking: ${b}`);
  process.exit(1);
}
console.log('audit-high: no blocking advisory');
