import { join, isAbsolute } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { laneConfig, badRouteValue, validOpenCodeModel } from '../bin/cli-run.mjs';
import { byId } from './catalog.js';
import { which } from './detect.js';
import { readRegularFile, MANIFEST_BYTE_CAP } from './bounded-file.js';
import { sha256 } from './install/shared.js';
import { preflight, realRoot } from './install/paths.js';
import { level2Setup } from './activation-ownership.js';
import { stackContext } from './install/routing.js';
import { assignRoles, manifestRoles } from './roles.js';
import { instructionStatus, checkHooks } from './level1-verify.js';
import { describeClients, readReport } from './level2.js';

function sameLocation(value, root) {
  return typeof value === 'string' && isAbsolute(value) && realRoot(value).root === realRoot(root).root;
}

function inspect(dir, rel, expected) {
  try {
    const file = join(...rel.split('/'));
    if (preflight([{ rel: file }], dir).length) return 'unavailable';
    return sha256(readRegularFile(join(dir, file), MANIFEST_BYTE_CAP)) === expected ? 'current' : 'changed';
  } catch (error) {
    return error.code === 'ENOENT' ? 'missing' : 'unavailable';
  }
}

// An operator's observation can corroborate the specified assignment. It
// never proves coverage, permission, or that a future call will succeed.
function compareEvidence(path, project, primary, worker) {
  if (!path) return { source: 'none', observed: false, comparison: 'unknown' };
  if (!worker) throw new Error('--evidence requires --worker with a selected worker ID at Level 2.');
  const data = readReport(path, '--evidence');
  const keys = ['project', 'primary', 'worker', 'role', 'status', 'resultChecked', 'model', 'provider', 'fallback'];
  if (Object.keys(data).length !== keys.length || !keys.every(key => Object.hasOwn(data, key))) {
    throw new Error('Expected a Level 2 evidence record with exactly these fields: ' + keys.join(', '));
  }
  const problems = [];
  if (!sameLocation(data.project, project)) problems.push('wrong-project');
  if (data.primary !== primary) problems.push('wrong-coordinator');
  if (data.worker !== worker.id) problems.push('wrong-worker');
  if (!worker.roles.includes(data.role)) problems.push('wrong-role');
  if (data.status !== 'completed' || data.resultChecked !== true) problems.push('incomplete');
  if (data.fallback !== false) problems.push('fallback-or-unknown');
  if (data.model !== null && (worker.id === 'opencode' ? !validOpenCodeModel(data.model) : badRouteValue('model', data.model))) {
    throw new Error('Use an observed model ID or null.');
  }
  if (data.provider !== null && badRouteValue('provider', data.provider)) throw new Error('Use an observed provider ID or null.');
  if (worker.model && data.model !== worker.model) problems.push('model-mismatch');
  if (worker.provider && data.provider !== worker.provider) problems.push('provider-mismatch');
  const comparison = problems.length ? 'mismatch' : worker.model ? 'matched' : 'unknown';
  return { source: 'user-report', observed: !problems.length, comparison, problems,
    model: data.model, provider: data.provider, role: worker.roles.includes(data.role) ? data.role : null };
}

export function verifyLevel2(manifest, { project, dir, worker = '', evidence = '' }) {
  const plan = manifest?.level2;
  const ids = manifest?.ais;
  if (manifest?.generator !== 'model-orchestrator' || manifest.level !== 2 || !plan || !Array.isArray(ids) ||
    ids.length > Object.keys(byId).length || new Set(ids).size !== ids.length || !ids.includes(manifest.primary) ||
    !ids.every(id => typeof id === 'string' && Object.hasOwn(byId, id))) {
    throw new Error('Expected a Level 2 plan. Check --dir or preview a refresh with --update-docs.');
  }
  if (!sameLocation(manifest.project, project) || !sameLocation(manifest.dir, dir)) throw new Error('Check the original --project and --dir.');
  const selected = ids.map(id => byId[id]);
  const { primary } = level2Setup({ primary: byId[manifest.primary], level: 2, project });
  const rules = instructionStatus(project, primary.rulesFile, manifest);
  const hooks = checkHooks(project, manifest);
  const roles = manifestRoles(assignRoles({ selected, primary, level: 2 }), stackContext(selected, primary));
  const rolesMatch = isDeepStrictEqual(roles, manifest.roles);
  const files = {};
  for (const path of ['ROUTING.md', 'DELEGATION_MATRIX.md', 'bin/cli-run.mjs']) files[path] = inspect(dir, path, plan.hashes?.[path]);
  const lanesStatus = inspect(dir, 'bin/lanes.json', manifest.files?.['bin/lanes.json']);
  // laneConfig treats absence as all-enabled for standalone use. An installed
  // project instead requires an explicit, readable, matching allowlist.
  const active = ['changed', 'current'].includes(lanesStatus) ? laneConfig(join(dir, 'bin')) : null;
  const clients = describeClients(selected, primary, roles, active || { enabled: [], defaults: {} },
    new Set(selected.filter(ai => which(ai.bin)).map(ai => ai.id)));
  const coordinator = clients.find(row => row.id === primary.id);
  const workers = clients.filter(row => row !== coordinator);
  const target = workers.find(row => row.id === worker && row.lane);
  if (worker && !target) throw new Error('--worker must be a selected CLI other than the coordinator.');
  const routesMatch = !!active && isDeepStrictEqual(active.enabled, selected.filter(a => a.facts.cliRun).map(a => a.bin))
    && isDeepStrictEqual(active.enabled, plan.enabled) && clients.filter(row => row.lane).every(row => {
      const requested = plan.defaults?.[row.lane];
      const actual = active.defaults[row.lane];
      return ['model', 'provider', 'effort'].every(key => (requested?.[key] ?? null) === (actual?.[key] ?? null));
    });
  const observation = compareEvidence(evidence, project, primary.id, target);
  const next = [];
  if (rules !== 'located') next.push(primary.rulesFile ? 'Review ' + primary.rulesFile + ' and --apply-snippets.' : 'Check the manual paste instructions.');
  if (!['located', 'inapplicable'].includes(hooks)) next.push('Check Claude project hooks and settings.');
  if (!rolesMatch) next.push('Assignments differ from the current selection. Preview a refresh.');
  if (!routesMatch) next.push('Check bin/lanes.json, enabled workers and pins. Preview a refresh before dispatch.');
  for (const [path, state] of Object.entries(files)) {
    if (state !== 'current') next.push(path + ' is ' + state + '. Compare edits and preview --update-docs or a runtime upgrade.');
  }
  const filesReady = !next.length;
  const checks = target ? [coordinator, target] : clients.filter(c => c === coordinator || c.lane);
  for (const row of checks) if (row.state !== 'unchecked') next.push(row.id + ': ' + row.next);
  if (observation.comparison === 'mismatch') next.push('Review the reported worker result. Do not retry on a different provider.');
  if (!workers.some(row => row.lane)) next.push('No external CLI worker selected. Check local and manual routes separately.');
  const ok = !next.length;
  if (ok) next.push('Check the loaded rule in a fresh session. Verify permissions, coverage, quota and returned evidence separately.');
  return {
    level: 2, filesReady, ok, primary: primary.id, rulesFile: primary.rulesFile, rules, hooks, files, rolesMatch, routesMatch,
    lanes: active ? lanesStatus : 'unavailable', coordinator, workers, roles, observation, loaded: 'unknown', liveCalls: 0, next
  };
}

export function printLevel2Check(report) {
  console.log('Level 2 offline check: ' + (report.ok ? 'passed' : 'needs attention'));
  console.log('  ' + report.primary + ' | ' + (report.rulesFile || 'manual') + ' ' + report.rules + ' | loaded: unknown');
  for (const row of report.workers) console.log('  ' + row.id + ' | ' + row.state + ' | ' + (row.roles.join(', ') || 'no CLI job'));
  console.log('  Handoff: ' + report.observation.source + ' | model comparison: ' + report.observation.comparison);
  for (const problem of report.observation.problems || []) console.log('  ' + problem);
  report.next.forEach(step => console.log('  ' + step));
}
