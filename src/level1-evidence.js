import { lstatSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { readRegularFile } from './bounded-file.js';
import { MODEL_POLICY } from './catalog.js';

const MAX_BYTES = 16 * 1024;
const workerRoles = new Set(Object.values(MODEL_POLICY.tiers).flatMap(tier => tier.agents));
const hermesRoles = new Set(['reader', 'builder', 'deep-planner']);
const fail = message => { throw new Error('Level 1 evidence: ' + message); };

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    fail('use only the documented fields in each object. Omit prompts, credentials, settings and raw client data.');
  }
  return Object.keys(value).length;
}

function readReport(file) {
  if (typeof file !== 'string' || !file || /[\x00-\x1f\x7f-\x9f]/.test(file)) fail('expected a local JSON file path.');
  const path = resolve(file);
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (!lstatSync(dir).isDirectory()) fail('use a canonical directory without symlinks.');
    if (dir === dirname(dir)) break;
  }
  const bytes = readRegularFile(path, MAX_BYTES);
  let raw, report;
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    report = JSON.parse(raw);
  } catch {
    // Parser errors can contain excerpts of a supplied file.
    fail('expected one UTF-8 JSON object.');
  }
  let count = fields(report, ['harness', 'project', 'loaded', 'worker']);
  if (report.loaded !== undefined) count += fields(report.loaded, ['rulesFile', 'guide']);
  if (report.worker !== undefined) count += fields(report.worker, ['role', 'status', 'model', 'history']);
  // JSON.parse silently replaces repeated keys. Outside of quoted strings
  // every colon must belong to exactly one of the fields checked above.
  if (raw.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length !== count + 1) fail('duplicate fields or unexpected nested data.');
  return report;
}

function modelId(id, harness) {
  if (typeof id !== 'string' || id.length > 128 || id.includes('..') || !/^[a-z0-9][a-z0-9._-]*(?:[/:][a-z0-9][a-z0-9._-]*)*$/i.test(id)) return false;
  if (/(?:^|[/:])(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|api[_-]?key|bearer|secret|token|password)/i.test(id)) return false;
  if (/^(?:auto|inherit|unknown|none|null)$/i.test(id)) return false;
  if (harness === 'agy' && /^(?:flash|pro)$/i.test(id)) return false;
  return harness !== 'claude-code' || !/^(?:haiku|sonnet|opus)$/i.test(id);
}

function modelHistory(worker, harness) {
  const roles = harness === 'hermes' ? hermesRoles : workerRoles;
  if (!roles.has(worker.role) || worker.status !== 'completed') fail('expected a supported role and status "completed".');
  if (worker.model === undefined && worker.history === undefined) return [];
  if (!modelId(worker.model, harness)) fail('use the observed worker model ID or omit model and history.');
  const history = worker.history === undefined ? [worker.model] : worker.history;
  if (!Array.isArray(history) || history.length > 64 || history[0] !== worker.model ||
    history.some((id, i) => !modelId(id, harness) || id === history[i - 1])) {
    fail('history must start with model and contain at most 64 observed IDs in order, without consecutive repeats.');
  }
  return history;
}

// This is a supplied report, never an independent observation. Only the
// explicit input file is read. No path or command from its contents is used.
export function readLevel1Evidence(file, { harness, project, rulesFile, dir }) {
  if (!['claude-code', 'codex', 'agy', 'hermes'].includes(harness)) fail('unsupported harness.');
  const { harness: client, project: root, loaded, worker } = readReport(file);
  if (client !== harness || root !== resolve(project)) fail('harness and absolute project must match this install.');
  if (!loaded && !worker) fail('supply loaded, worker or both.');
  if (loaded) {
    const guide = relative(resolve(project), join(resolve(dir), 'ORCHESTRATOR.md')).split(sep).join('/');
    if (!rulesFile || loaded.rulesFile !== rulesFile || loaded.guide !== guide) {
      fail('expected the active project rule and its exact project-relative guide path.');
    }
  }
  return {
    source: 'supplied-evidence',
    loaded: loaded ? 'reported' : 'unknown',
    handoff: worker ? 'reported-completed' : 'unknown',
    role: worker?.role || '',
    history: worker ? modelHistory(worker, harness) : []
  };
}

const checks = {
  'claude-code': ['Claude Code /context all under Memory files',
    'During approved work, check the worker model in /tasks. Confirm the result finished and note any model changes.'],
  codex: ['Codex /status at the project root',
    'For approved work, use /subagents to select the worker. Check its result and /status there. Leave an unshown model unknown.'],
  agy: ['Antigravity CLI /context',
    'List project roles with agy --add-dir "<absolute project path>" agents. ' +
    'For approved work, follow invoke_subagent in /agents. Confirm its result. A tier alone leaves the worker model unknown.'],
  hermes: ['Hermes /context',
    'For approved work, check the completed delegate_task result for route.model and fallback_activated. Leave a missing worker model unknown.']
};

export function verificationSteps(harness, rulesFile) {
  if (!Object.hasOwn(checks, harness)) return ['Check the pasted instructions in a fresh session. Use the model picker to confirm the active choice.'];
  const [client, worker] = checks[harness];
  const target = rulesFile || 'the active project rule';
  return [
    'Confirm coverage. In a fresh session check ' + client + '. Before opening files, ask which guide ' + target + ' names.',
    worker
  ];
}
