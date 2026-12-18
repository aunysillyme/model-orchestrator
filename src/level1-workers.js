import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { AIS, MODEL_POLICY } from './catalog.js';
import { MANIFEST_BYTE_CAP, readRegularFile } from './bounded-file.js';
import { backupPath } from './install/backups.js';
import { toPosixRel } from './install/ownership.js';
import { preflight, realRoot } from './install/paths.js';
import { sha256 } from './install/shared.js';
import { level1Agents } from './level1-agents.js';

const refuse = message => { throw Object.assign(new Error(message), { code: 'PREFLIGHT' }); };
const roles = new Map();
for (const ai of AIS) {
  const folder = ai.level1?.facts.agentDefinitions || ai.facts.agentDefinitions;
  if (!folder) continue;
  for (const [tier, policy] of Object.entries(MODEL_POLICY.tiers)) {
    for (const id of policy.agents) {
      const path = folder + '/' + id + (ai.id === 'codex' ? '.toml' : '.md');
      roles.set(path, { id, tier, harness: ai.id });
    }
  }
}

function checkPath(root, rel) {
  if (lstatSync(resolve(root), { throwIfNoEntry: false })?.isSymbolicLink()) refuse('Use a project and rules folder without symlinks.');
  const problems = preflight([{ rel }], root);
  if (problems.length) refuse(problems.join('\n'));
}

function read(root, rel) {
  checkPath(root, rel);
  try { return readRegularFile(join(root, rel), MANIFEST_BYTE_CAP); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function modelId(value, harness) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value) || value.includes('..')) return null;
  if (/^(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|api[_-]?key|bearer|secret|token|password)/i.test(value)) return null;
  if (harness === 'agy' && !['flash', 'pro', 'inherit'].includes(value)) return null;
  return value;
}

function effortId(value, harness) {
  if (harness === 'agy') return null;
  if (['low', 'medium', 'high', 'xhigh', 'max'].includes(value)) return value;
  return harness === 'codex' && ['none', 'minimal', 'ultra', 'persistent'].includes(value) ? value : null;
}

// Only inspect the simple scalar fields emitted by the installer. Stop before
// TOML tables, multiline strings or Markdown instructions. Never print a line
// of the file, even when a value is malformed or repeated.
function fields(bytes, harness) {
  const lines = bytes.toString('utf8').split(/\r?\n/);
  const toml = harness === 'codex';
  const end = toml ? lines.findIndex(line => /^\s*\[|"""|'''/.test(line)) : lines.indexOf('---', 1);
  if (!toml && (lines[0] !== '---' || end < 0)) return null;
  const values = { model: null, effort: null };
  const seen = new Set();
  for (const line of lines.slice(toml ? 0 : 1, end < 0 ? lines.length : end)) {
    const match = toml ? line.match(/^\s*(model|model_reasoning_effort)\s*=(.*)$/)
      : line.match(/^(model|effort):(.*)$/);
    if (!match) continue;
    const key = match[1] === 'model' ? 'model' : 'effort';
    if (seen.has(key)) return null;
    seen.add(key);
    const raw = match[2].trim();
    const quoted = /^(['"])([^'"]*)\1$/.exec(raw);
    const value = quoted ? quoted[2] : toml ? null : raw;
    values[key] = key === 'model' ? modelId(value, harness) : effortId(value, harness);
    if (!values[key]) return null;
  }
  return values;
}

function describe(bytes, { path, hash, requested, effort }) {
  const { harness } = roles.get(path);
  requested = modelId(requested, harness);
  effort = effortId(effort, harness);
  const status = !bytes ? 'missing' : sha256(bytes) === hash ? 'current' : 'different';
  const existing = bytes ? fields(bytes, harness) : null;
  const changes = [];
  if (status === 'different') {
    if (!existing) changes.push('cannot confirm model or effort');
    else {
      // Unpinned Claude Code roles can still set a template effort. Only
      // describe that default when this exact definition is the proposal.
      if (harness === 'claude-code' && !requested && !effort) {
        const template = level1Agents(harness).find(w => w.path === path);
        if (template && sha256(template.content) === hash) effort = fields(Buffer.from(template.content), harness)?.effort ?? null;
      }
      if (existing.model !== requested) changes.push(`model ${existing.model || 'inherit'} -> ${requested || 'inherit'}`);
      if (existing.effort !== effort) changes.push(`effort ${existing.effort || 'default'} -> ${effort || 'default'}`);
    }
    if (!changes.length) changes.push('definition changed');
  }
  return { path, status, requested, effort, existing, changes };
}

export function inspectWorker(project, proposal) {
  if (!roles.has(proposal.path)) refuse('Expected a supported project worker path.');
  return describe(read(project, proposal.path), proposal);
}

export function workerChange(item) {
  const details = [...item.changes];
  if (!item.existing || details.includes('definition changed')) {
    details.push('requested ' + (item.requested || 'inherit') + (item.effort ? ' / ' + item.effort : ''));
  }
  return item.path + ' ' + item.status + (details.length ? ' (' + details.join(', ') + ')' : '');
}

// The CLI may render a new plan after preview. Keep approval separate from the
// generated file objects and bind it to both reviewed files and both roots.
const approvals = new WeakMap();
const manifestName = 'MANIFEST.json';
const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash);

function parseManifest(raw) {
  try { return JSON.parse(raw); }
  catch { refuse('Invalid installation manifest. Check the rules folder and preview again.'); }
}

function recorded(manifest, { id, project, dir }) {
  if (manifest?.generator !== 'model-orchestrator' || manifest.level !== 1 || !Array.isArray(manifest.ais)
    || manifest.ais.length !== 1 || manifest.ais[0] !== manifest.primary || manifest.level1?.harness !== manifest.primary
    || !Array.isArray(manifest.level1.workers)) refuse('Worker repair requires a single-harness Level 1 installation.');
  if (manifest.project !== resolve(project) || manifest.dir !== resolve(dir)) refuse('Different project or rules folder. Check --project and --dir.');
  const entries = manifest.level1.workers.filter(w => w?.id === id);
  const worker = entries[0];
  const role = roles.get(worker?.path);
  if (entries.length !== 1 || !role || role.id !== id || role.tier !== worker.tier || role.harness !== manifest.primary
    || !validHash(worker.hash) || manifest.level1.workers.some(w => w !== worker && w?.path === worker.path)) {
    refuse('Unknown or invalid Level 1 worker. Use the ID of one recorded role.');
  }
  if (!validHash(manifest.files?.['[project] ' + worker.path])) refuse('This worker is untracked. Keep it and review the file manually.');
  return worker;
}

function target(files, { path, hash }) {
  const matches = files.filter(f => f.root === 'project' && toPosixRel(f.rel) === path);
  if (matches.length !== 1 || typeof matches[0].content !== 'string' || sha256(matches[0].content) !== hash) {
    refuse('The proposed definition differs from the recorded worker. Repeat the original model choices or refresh first.');
  }
  return { root: 'project', rel: join(...path.split('/')), content: matches[0].content };
}

export function prepareWorkerRepair(files, options) {
  const { id, project, dir, prevManifest } = options;
  const worker = recorded(prevManifest, options);
  const { path, hash, tier } = worker;
  const planned = files.find(file => file.rel === manifestName && file.root === 'dir');
  const next = recorded(planned && parseManifest(planned.content), options);
  if (next.path !== path || next.hash !== hash) refuse('Repeat the recorded harness and worker model choices or refresh first.');
  const proposed = target(files, worker);
  const generated = level1Agents(prevManifest.primary, prevManifest.level1.assignments).find(w => w.id === id);
  if (!generated || proposed.content !== generated.content) refuse('This worker cannot be restored from the saved choices. Refresh first.');
  const manifest = read(dir, manifestName);
  if (!manifest || !isDeepStrictEqual(parseManifest(manifest.toString('utf8')), prevManifest)) refuse('The installation manifest changed. Preview again.');
  const bytes = read(project, path);
  const choice = prevManifest.level1.assignments?.[tier];
  const item = describe(bytes, { path, hash, requested: choice?.model, effort: choice?.effort });
  if (choice?.model && choice.model !== item.requested) refuse('Unrecognized worker model. Review it manually.');
  if (item.status !== 'different') refuse('Only an existing changed worker can be repaired. This worker is ' + item.status + '.');
  read(dir, '.backups/.gitignore');
  const backup = backupPath(dir, join(project, path));
  const review = { item: { id, tier, ...item }, backup };
  approvals.set(review, { path, hash, backup, before: sha256(bytes), manifest: sha256(manifest),
    project: realRoot(project).root, dir: realRoot(dir).root });
  return review;
}

// Give writeFiles just the selected worker and the original ownership record.
// Reread the approved bytes before writing, including after any backup callback.
export function workerRepairPlan(files, { project, dir, repairWorker, prevManifest, force, updateDocs, upgradeRuntime }) {
  const approved = approvals.get(repairWorker);
  if (!approved || realRoot(project).root !== approved.project || realRoot(dir).root !== approved.dir
    || force || updateDocs || upgradeRuntime) refuse('Use a reviewed worker repair on its own in the original project.');
  const { path, hash, backup } = approved;
  const worker = target(files, approved);
  const check = file => {
    const root = file.root === 'project' ? project : dir;
    const bytes = read(root, file.rel);
    if (!bytes || sha256(bytes) !== (file.root === 'project' ? approved.before : approved.manifest)) {
      refuse('Worker or installation manifest changed since preview. Preview the repair again.');
    }
    return bytes;
  };
  const entry = { rel: manifestName, root: 'dir' };
  const old = check(entry).toString('utf8');
  const saved = parseManifest(old);
  if (!isDeepStrictEqual(saved, prevManifest)) refuse('The installation manifest changed since preview. Preview the repair again.');
  const key = '[project] ' + path;
  const changed = saved.files[key] !== hash;
  saved.files[key] = hash;
  const manifest = { ...entry, content: changed ? JSON.stringify(saved, null, 2) + '\n' : old };
  if (Buffer.byteLength(manifest.content) > MANIFEST_BYTE_CAP) refuse('The updated manifest exceeds its byte limit.');
  read(dir, '.backups/.gitignore');
  check(worker);
  return { files: [worker, manifest], backup, check };
}
