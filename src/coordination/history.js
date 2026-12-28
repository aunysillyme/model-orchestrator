import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readRegularFile } from '../bounded-file.js';
import { aggregate, validId } from './plan.js';

const cap = 16 * 1024 * 1024;
export const digest = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export const storePath = () => join(homedir(), '.ai-orchestrator', 'tasks-' + digest(process.cwd()) + '.json');

export function history(path = storePath(), optional = true) {
  let bytes;
  try {
    bytes = readRegularFile(path, cap);
  } catch (e) {
    if (optional && e.code === 'ENOENT') return [];
    throw e;
  }
  let rows;
  try {
    rows = JSON.parse(bytes.toString('utf8'));
  } catch {
    /* refuse below */
  }
  if (
    !Array.isArray(rows) ||
    !rows.every(
      (r) =>
        r &&
        [r.session, r.worker, r.role, r.pool].every(validId) &&
        [r.tokens, r.ms, r.micros].every((n) => Number.isSafeInteger(n) && n >= 0) &&
        ['passed', 'pending', 'failed', 'unverified'].includes(r.result)
    )
  )
    throw new Error('Invalid task history');
  return rows;
}

// Serialize planning and dispatch. An interrupted writer leaves an explicit lock and a pending reservation.
export async function transaction(fn) {
  mkdirSync(join(homedir(), '.ai-orchestrator'), { recursive: true, mode: 0o700 });
  const path = storePath();
  const lock = path + '.lock';
  writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  try {
    const rows = history();
    const save = (next) => {
      const data = JSON.stringify(next);
      if (Buffer.byteLength(data) > cap) throw new Error('Export and reset full history before running again');
      const tmp = path + '.' + randomUUID();
      writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
      renameSync(tmp, path);
    };
    return await fn(rows, save);
  } finally {
    unlinkSync(lock);
  }
}

export function summary(rows) {
  const tasks = new Map();
  const groups = aggregate(rows);
  for (const r of rows) tasks.set(r.id, r);
  const last = [...tasks.values()];
  const accepted = last.filter((r) => r.complete && r.result === 'passed').length;
  const estimatedUsd = rows.reduce((a, r) => a + r.micros, 0) / 1e6;
  const known = rows.filter((r) => Number.isFinite(r.reportedUsd));
  const total = known.reduce((a, r) => a + r.reportedUsd, 0);
  const reportedUsd = rows.length && rows.length === known.length ? total : null;
  const recommendations = groups
    .filter((g) => g.checks >= 5)
    .map((g) => ({
      key: g.key,
      action: g.passed === g.checks ? 'Keep for this workload' : 'Inspect failed checks before expanding usage'
    }));
  return {
    tasks: last.length,
    accepted,
    escalated: last.filter((r) => r.attempt > 1).length,
    calls: rows.length,
    subscriptionCalls: rows.filter((r) => r.billing === 'subscription').length,
    estimatedUsd,
    estimatedPerAccepted: accepted ? estimatedUsd / accepted : null,
    reportedUsd,
    reportedPerAccepted: accepted && reportedUsd !== null ? reportedUsd / accepted : null,
    missingPrices: rows.length - known.length,
    ms: rows.reduce((a, r) => a + r.ms, 0),
    groups,
    recommendations
  };
}

const escapeHtml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function dashboard(rows) {
  const s = summary(rows);
  const money = (n) => (n == null ? 'Unknown' : '$' + n.toFixed(5));
  const cards = [
    ['Verified tasks', s.accepted + ' / ' + s.tasks],
    ['Escalated tasks', s.escalated],
    ['Estimated per verified task', money(s.estimatedPerAccepted)],
    ['Provider reported', money(s.reportedUsd)],
    ['Calls without prices', s.missingPrices],
    ['Subscription calls', s.subscriptionCalls]
  ];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Routing outcomes</title><style>
body{background:#08120e;color:#e5f7ed;font:16px system-ui;margin:5% auto;max-width:960px;padding:1rem}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem}
article,td,th{background:#12241b;padding:1rem;text-align:left}strong{display:block;font-size:2rem;color:#65eea6}
table{width:100%;overflow-wrap:anywhere}article{border-radius:12px}td,th{padding:.6rem}meter{width:100%}
</style><h1>Routing outcomes</h1><p>Local snapshot · All sessions · ${s.calls} worker and review calls</p>
<section>${cards.map(([k, v]) => '<article>' + k + '<strong>' + v + '</strong></article>').join('')}</section>
<h2>Acceptance checks</h2><table><tr><th>Role / difficulty / worker</th><th>Passed</th><th>Mean duration</th></tr>
${s.groups
  .map(
    (g) => `<tr><td>${escapeHtml(g.key)}</td><td>${g.passed}/${g.checks}
<meter value="${g.passed}" max="${g.checks}"></meter></td><td>${Math.round(g.ms / g.checks)} ms</td></tr>`
  )
  .join('')}</table>
<p>Estimated total ${money(s.estimatedUsd)}. Subscription calls do not establish cash savings.</p>
<h2>Recommendations</h2>
${s.recommendations.map((r) => '<p>' + escapeHtml(r.key) + ' · ' + r.action + '</p>').join('') || 'Collect five checks per group.'}</html>`;
}
