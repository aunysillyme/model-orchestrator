import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { byId, MODEL_POLICY } from './catalog.js';
import { which } from './detect.js';
import { START, END } from './apply-snippets.js';
import { readRegularFile, MANIFEST_BYTE_CAP } from './bounded-file.js';
import { preflight } from './install/paths.js';
import { readManifest } from './install/ownership.js';
import { sha256, TEMPLATES } from './install/shared.js';
import { inspectWorker, workerChange } from './level1-workers.js';
import { readLevel1Evidence, verificationSteps } from './level1-evidence.js';
import { rulesTarget } from './level1.js';

function read(root, rel) {
  const problems = preflight([{ rel }], root);
  if (problems.length) throw new Error(problems.join('\n'));
  try { return readRegularFile(join(root, rel), MANIFEST_BYTE_CAP); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function instructionStatus(project, target, manifest) {
  if (!target) return 'manual';
  if (target !== (manifest.level === 2 ? manifest.level2 : manifest.level1).rulesFile) return 'shadowed';
  const text = read(project, target)?.toString('utf8');
  if (!text) return 'missing';
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end < start) return 'missing';
  const hash = manifest.activation?.['[project] ' + target]?.blockHash;
  if (!hash) return 'unmanaged';
  if (start !== text.lastIndexOf(START) || end !== text.lastIndexOf(END) || sha256(text.slice(start, end + END.length)) !== hash) return 'changed';
  if (manifest.primary === 'codex' && Buffer.byteLength(text.slice(0, end + END.length)) > 32768) return 'check-instruction-limit';
  return 'located';
}

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(value);
// Read only a supplied record, never search session or hook logs. The client
// names the starting model separately from any later model changes.
function completedAgent(path, project) {
  const bytes = readRegularFile(path, MANIFEST_BYTE_CAP);
  let event;
  try { event = JSON.parse(bytes.toString('utf8')); }
  catch { throw new Error('Expected one Claude Code PostToolUse JSON object.'); }
  const result = event?.tool_response;
  const role = event?.tool_input?.subagent_type;
  if (event?.hook_event_name !== 'PostToolUse' || event.tool_name !== 'Agent' || result?.status !== 'completed'
    || typeof event.cwd !== 'string' || resolve(event.cwd) !== resolve(project) || !validId(role) || !validId(result.resolvedModel)) {
    throw new Error('Use a completed foreground Agent event from this project with a role and resolved model.');
  }
  const history = result.modelsUsed ?? [result.resolvedModel];
  if (!Array.isArray(history) || history.length > 64 || history[0] !== result.resolvedModel || !history.every(validId)) {
    throw new Error('Invalid model history in Agent event.');
  }
  return { role, history };
}

export function checkHooks(project, manifest) {
  if (manifest.primary !== 'claude-code') return 'inapplicable';
  const bytes = read(project, '.claude/settings.json');
  if (!bytes) return 'missing';
  let settings;
  try { settings = JSON.parse(bytes.toString('utf8')); }
  catch { return 'invalid'; }
  if (settings?.disableAllHooks === true) return 'disabled';
  const snippet = join(TEMPLATES, 'agents', 'snippets', 'settings.hooks.snippet.json');
  const { hooks } = JSON.parse(readFileSync(snippet, 'utf8'));
  for (const [event, groups] of Object.entries(hooks)) {
    const actual = settings?.hooks?.[event];
    if (!Array.isArray(actual)) return 'missing';
    for (const group of groups) for (const hook of group.hooks) {
      if (!actual.some(g => g?.matcher === group.matcher && Array.isArray(g.hooks)
        && g.hooks.some(h => h?.type === hook.type && h.command === hook.command && JSON.stringify(h.args) === JSON.stringify(hook.args)))) {
        return 'changed';
      }
    }
  }
  for (const file of ['route-gate', 'subagent-context', 'route-metrics']) {
    const rel = `.claude/hooks/${file}.mjs`;
    const script = read(project, rel);
    if (!script || sha256(script) !== manifest.files?.['[project] ' + rel]) return 'changed';
  }
  return 'located';
}

export function verifyLevel1({ dir, project, role = '', observed = '', event = '', evidence = '' }) {
  const manifest = readManifest(dir);
  const plan = manifest?.level1;
  if (manifest?.generator !== 'model-orchestrator' || manifest.level !== 1 || !Object.hasOwn(byId, manifest.primary)
    || plan?.harness !== manifest.primary || !Array.isArray(plan.workers)) throw new Error('Expected a Level 1 manifest. Check --dir or refresh the install.');
  if (resolve(project) !== manifest.project || resolve(dir) !== manifest.dir) {
    throw new Error('This install records a different project or rules folder. Check --project and --dir.');
  }
  const ai = byId[manifest.primary];
  const hooks = checkHooks(project, manifest);
  const target = rulesTarget(ai, project);
  let history = observed ? [observed] : [];
  let supplied;
  if (evidence) {
    if (event || observed || role) throw new Error('Use only one source of session observations.');
    supplied = readLevel1Evidence(evidence, { harness: ai.id, project, rulesFile: target, dir });
    ({ role, history } = supplied);
    observed = history[0] || '';
  }
  if (event) {
    if (ai.id !== 'claude-code' || observed || role) throw new Error('--claude-event applies to Claude Code only and supplies its own role and model.');
    ({ role, history } = completedAgent(event, project));
    observed = history[0];
  }
  const rules = instructionStatus(project, target, manifest);
  const guide = read(dir, 'ORCHESTRATOR.md');
  const guideStatus = !guide ? 'missing' : sha256(guide) === plan.guideHash ? 'current' : 'changed';
  const folder = ai.level1?.facts.agentDefinitions || ai.facts.agentDefinitions;
  const workers = [];
  if (folder) for (const [tier, policy] of Object.entries(MODEL_POLICY.tiers)) {
    for (const id of policy.agents) {
      const path = folder + '/' + id + (ai.id === 'codex' ? '.toml' : '.md');
      const expected = plan.workers.find(item => item?.path === path && item.id === id && item.tier === tier);
      const choice = plan.assignments?.[tier];
      workers.push({ id, ...inspectWorker(project, { path, hash: expected?.hash, requested: choice?.model, effort: choice?.effort }) });
    }
  }
  const worker = workers.find(item => item.id === role);
  const tier = Object.keys(MODEL_POLICY.tiers).find(key => MODEL_POLICY.tiers[key].agents.includes(role));
  const mapped = ai.id === 'hermes' && plan.hermes?.backend === 'model_map';
  const hermesRole = ai.id === 'hermes' && ['reader', 'builder', 'deep-planner'].includes(role);
  if (role && !worker && !hermesRole) throw new Error('Use a role installed for this harness.');
  if (observed && (!role || !validId(observed))) throw new Error('Supply --role and a plain --observed-model ID.');
  const shared = tier && (mapped || tier === 'fast') ? plan.assignments?.[tier]?.model : null;
  const requested = worker?.requested ?? (ai.id === 'hermes' && validId(shared) ? shared : null);
  const comparison = history.length > 1 ? 'changed-during-run' : !observed || !requested ? 'unknown' : observed === requested ? 'same-id'
    : ['claude-code', 'agy'].includes(ai.id) ? 'check-alias' : 'different-id';
  const client = ai.bin ? which(ai.bin) ? 'detected' : 'missing' : 'manual';
  const problems = workers.filter(item => item.status !== 'current');
  const next = [];
  const hooksReady = ['located', 'inapplicable'].includes(hooks);
  if (!hooksReady) next.push(`Claude Code hooks ${hooks}. Inspect .claude/settings.json, .claude/hooks/ and /hooks.`);
  if (client === 'missing') next.push(`Check ${ai.bin} on PATH and sign in separately.`);
  if (rules !== 'located') next.push(target ? `Review ${target} and preview --apply-snippets.` : 'Follow PASTE-INTO-YOUR-AGENT.md.');
  if (guideStatus !== 'current' || problems.length) next.push('Review kept files. Use --update-docs with current choices for unchanged files.');
  if (['different-id', 'check-alias', 'changed-during-run'].includes(comparison)) {
    next.push('Check the resolved model, overrides and billing before another call.');
  }
  for (const item of problems) {
    if (item.status !== 'different') continue;
    const owned = manifest.files?.['[project] ' + item.path];
    const action = owned ? `Preview --level 1 --ais ${ai.id} --repair-worker ${item.id} --dry-run with the same model and folder options.`
      : 'Untracked definition. Review manually.';
    next.push(`Keep ${item.id} idle. ${action}`);
  }
  next.push(...verificationSteps(ai.id, target));
  return {
    harness: ai.id, client, hooks, guide: guideStatus, rulesFile: target, rules, loaded: supplied?.loaded || 'unknown', workers,
    handoff: event ? 'reported-completed' : supplied?.handoff || 'unknown',
    filesReady: hooksReady && rules === 'located' && guideStatus === 'current' && !problems.length,
    observation: { role: role || null, requested, observed: observed || null, history,
      source: supplied?.source || (event ? 'supplied-claude-event' : observed ? 'user-report' : 'unknown'), comparison },
    next
  };
}

export function printVerification(report) {
  const { client, guide, rules, rulesFile, workers, observation } = report;
  console.log(`Client ${client} | ORCHESTRATOR.md ${guide} | ${rulesFile || 'instructions'} ${rules} | session loading ${report.loaded}`);
  console.log(`Worker completion ${report.handoff}`);
  for (const item of workers) if (item.status !== 'current') console.log(`  ${workerChange(item)} (planned route unverified)`);
  if (observation.role) console.log(`${observation.role} requested ${observation.requested || 'inherit'}`);
  if (observation.source === 'supplied-claude-event') {
    console.log(`Supplied Agent event: ${observation.history.join(' -> ')} (${observation.comparison})`);
  } else if (observation.source === 'supplied-evidence') {
    console.log(`Supplied session report: ${observation.history.join(' -> ') || 'worker model unknown'} (${observation.comparison})`);
  } else console.log(observation.observed ? `User-reported model ${observation.observed} (${observation.comparison})` : 'Observed worker model unknown.');
  for (const step of report.next) console.log('  ' + step);
}
