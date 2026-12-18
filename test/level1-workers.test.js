import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { byId } from '../src/catalog.js';
import { planFiles, readManifest, writeFiles } from '../src/install.js';
import { sha256 } from '../src/install/shared.js';
import { MANIFEST_BYTE_CAP } from '../src/bounded-file.js';
import { level1Agents } from '../src/level1-agents.js';
import { inspectWorker, prepareWorkerRepair, workerChange } from '../src/level1-workers.js';

const reader = '.codex/agents/reader.toml';
const builder = '.codex/agents/builder.toml';
const key = '[project] ' + reader;
const read = path => readFileSync(path, 'utf8');

function temporary(t) {
  const project = mkdtempSync(join(realpathSync(tmpdir()), 'level1-worker-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  return project;
}

function fixture(t) {
  const project = temporary(t);
  const dir = join(project, 'ai-orchestrator');
  const manifest = join(dir, 'MANIFEST.json');
  const path = join(project, reader);
  const plan = (model = 'approved') => planFiles({
    project, dir, level: 1, primary: byId.codex, selected: [byId.codex],
    level1: { assignments: { fast: { model, effort: 'low' } } }
  });
  const options = () => ({ project, dir, id: 'reader', prevManifest: readManifest(dir) });
  writeFiles(plan(), { project, dir });
  const initial = read(path);
  return { project, dir, manifest, path, initial, plan, options };
}

test('worker inspection reads only safe routing fields from the header for each native format', t => {
  const project = temporary(t);
  for (const [path, text, model, effort] of [
    [reader, 'model = "before"\r\nmodel_reasoning_effort = "high"\r\ndeveloper_instructions = """\nmodel = "unrelated"\n"""', 'before', 'high'],
    ['.claude/agents/reader.md', '---\nmodel: "sonnet"\neffort: low\n---\nmodel: unrelated\n', 'sonnet', 'low'],
    ['.agents/agents/reader.md', '---\nmodel: flash\n---\neffort: unrelated\n', 'flash', null]
  ]) {
    const proposal = { path, hash: sha256(text), requested: 'pro', effort: 'medium' };
    assert.equal(inspectWorker(project, proposal).status, 'missing');
    const file = join(project, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    assert.equal(inspectWorker(project, proposal).status, 'current');
    const item = inspectWorker(project, { ...proposal, hash: sha256('replacement') });
    assert.equal(item.status, 'different');
    assert.deepEqual(item.existing, { model, effort });
    assert.match(workerChange(item), new RegExp('model ' + model + ' -> pro'));
    if (effort) assert.match(workerChange(item), new RegExp('effort ' + effort + ' -> medium'));
    assert.doesNotMatch(JSON.stringify(item), /unrelated/);
    assert.equal(read(file), text);
  }
});

test('untrusted fields, body text, unsafe paths and oversized files never reach a worker report', t => {
  const project = temporary(t);
  const path = join(project, reader);
  mkdirSync(dirname(path), { recursive: true });
  for (const text of ['model = "private note"', 'model = "private"\nmodel = "other"', 'model_reasoning_effort = "private"', 'model = "password-private"',
    'model = "private\x1b[31m"', '[table]\nmodel = "private"']) {
    writeFileSync(path, text);
    const item = inspectWorker(project, { path: reader, requested: 'private note', effort: 'private' });
    assert.doesNotMatch(JSON.stringify(item) + workerChange(item), /private/);
  }
  for (const path of ['../outside', '.codex/agents/custom.toml', '.codex/agents/../config.toml', 'AGENTS.md']) {
    assert.throws(() => inspectWorker(project, { path }), /worker path/);
  }
  assert.throws(() => inspectWorker(homedir(), { path: reader }), /global agent configuration/);
  writeFileSync(path, Buffer.alloc(MANIFEST_BYTE_CAP + 1));
  assert.throws(() => inspectWorker(project, { path: reader }), /byte limit/);
});

test('a Claude Code role with an inherited model keeps its template effort on repair', t => {
  const project = temporary(t);
  const { path, content } = level1Agents('claude-code').find(w => w.id === 'reader');
  const file = join(project, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content + '\nLocal notes\n');
  const item = inspectWorker(project, { path, hash: sha256(content) });
  assert.deepEqual(item.changes, ['definition changed']);
  assert.equal(item.requested, null);
});

test('repair after a refresh restores one tracked worker, retaining all other edits and ownership', t => {
  const { project, dir, path, plan, options } = fixture(t);
  const edited = 'model = "different"\nmodel_reasoning_effort = "high"\n# user edit\n';
  writeFileSync(path, edited);
  writeFileSync(join(project, builder), 'keep this worker\n');
  writeFileSync(join(dir, 'README.md'), 'keep this guide\n');
  const refresh = writeFiles(plan('next'), { ...options(), updateDocs: true });
  assert.ok(refresh.docsConflict.includes(key));
  const opts = options();
  const before = structuredClone(opts.prevManifest);
  const requested = before.level1.workers.find(w => w.id === 'reader').hash;
  assert.notEqual(before.files[key], requested);
  const review = prepareWorkerRepair(plan('next'), opts);
  assert.match(workerChange(review.item), /model different -> next, effort high -> low/);
  assert.doesNotMatch(JSON.stringify(review), /user edit/);
  const preview = writeFiles(plan('next'), { ...opts, repairWorker: review, dry: true });
  assert.deepEqual(preview.written, [key, 'MANIFEST.json']);
  assert.deepEqual(preview.backups, [review.backup]);
  assert.equal(existsSync(review.backup), false);
  assert.equal(read(path), edited);
  assert.deepEqual(readManifest(dir), before);
  const result = writeFiles(plan('next'), { ...opts, repairWorker: review });
  assert.deepEqual(result.written, preview.written);
  assert.deepEqual(result.backups, preview.backups);
  assert.equal(read(review.backup), edited);
  assert.equal(sha256(read(path)), requested);
  assert.equal(read(join(project, builder)), 'keep this worker\n');
  assert.equal(read(join(dir, 'README.md')), 'keep this guide\n');
  assert.deepEqual(opts.prevManifest, before);
  before.files[key] = requested;
  assert.deepEqual(readManifest(dir), before);
});

test('repair of a body edit keeps the original manifest bytes and reports a single change', t => {
  const { manifest, path, initial, plan, options } = fixture(t);
  const before = read(manifest);
  writeFileSync(path, initial + '\n# local note\n');
  const opts = options();
  const review = prepareWorkerRepair(plan(), opts);
  assert.match(workerChange(review.item), /definition changed/);
  const output = writeFiles(plan(), { ...opts, repairWorker: review });
  assert.deepEqual(output.written, [key]);
  assert.equal(read(manifest), before);
  assert.equal(read(path), initial);
  assert.equal(read(review.backup), initial + '\n# local note\n');
});

test('repair refuses unknown, untracked, missing, current, foreign or mismatched definitions', t => {
  const { path, manifest, plan, options } = fixture(t);
  const opts = options();
  const files = plan();
  assert.throws(() => prepareWorkerRepair(files, opts), /current/);
  rmSync(path);
  assert.throws(() => prepareWorkerRepair(files, opts), /missing/);
  writeFileSync(path, 'local\n');
  assert.throws(() => prepareWorkerRepair(files, { ...opts, id: 'unknown' }), /Unknown/);
  assert.throws(() => prepareWorkerRepair(files, { ...opts, project: join(opts.project, 'other') }), /project/);
  assert.throws(() => prepareWorkerRepair(files, { ...opts, dir: join(opts.dir, 'other') }), /folder/);
  assert.throws(() => prepareWorkerRepair(plan('other'), opts), /model choices/);
  for (const change of [
    data => { data.generator = 'foreign'; },
    data => { data.level = 2; },
    data => { data.level1.harness = 'agy'; },
    data => { data.level1.workers.find(w => w.id === 'reader').path = '../outside'; },
    data => { data.files[key] = 'bad'; },
    data => { delete data.files[key]; }
  ]) {
    const saved = structuredClone(opts.prevManifest);
    change(saved);
    writeFileSync(manifest, JSON.stringify(saved));
    assert.throws(() => prepareWorkerRepair(files, options()), /Level 1|untracked/);
  }
  assert.equal(read(path), 'local\n');
});

test('a second plan cannot replace or reauthorize the worker or its ownership after review', t => {
  const { path, manifest, plan, options } = fixture(t);
  writeFileSync(path, 'approved edit\n');
  const opts = options();
  const review = prepareWorkerRepair(plan(), opts);
  const apply = (files = plan(), extra = {}) => writeFiles(files, { ...opts, repairWorker: review, ...extra });
  assert.throws(() => apply(plan('other')), /model choices/);
  assert.throws(() => apply(plan(), { force: true }), /on its own/);
  assert.throws(() => apply(plan(), { repairWorker: { ...review } }), /reviewed/);
  writeFileSync(path, 'later edit\n');
  assert.throws(() => apply(), /changed since preview/);
  assert.equal(read(path), 'later edit\n');
  writeFileSync(path, 'approved edit\n');
  writeFileSync(manifest, read(manifest) + '\n');
  assert.throws(() => apply(), /changed since preview/);
  assert.equal(existsSync(review.backup), false);
});

test('after making the backup, repair keeps concurrent edits and rolls back on manifest failure', t => {
  for (const target of ['worker', 'manifest']) {
    const { path, manifest, plan, options } = fixture(t);
    writeFileSync(path, 'before\n');
    const opts = options();
    const review = prepareWorkerRepair(plan(), opts);
    const onBackup = () => writeFileSync(target === 'worker' ? path : manifest, 'later edit\n');
    assert.throws(() => writeFiles(plan(), { ...opts, repairWorker: review, onBackup }), /changed since preview/);
    assert.equal(read(review.backup), 'before\n');
    assert.equal(read(path), target === 'worker' ? 'later edit\n' : 'before\n');
    if (target === 'manifest') assert.equal(read(manifest), 'later edit\n');
  }
});

test('worker preview and repair never follow a symlink', { skip: process.platform === 'win32' }, t => {
  const { path, dir, plan, options } = fixture(t);
  const outside = join(dir, 'README.md');
  const original = read(outside);
  rmSync(path);
  symlinkSync(outside, path);
  assert.throws(() => inspectWorker(options().project, { path: reader }), /symlink/);
  assert.throws(() => prepareWorkerRepair(plan(), options()), /symlink/);
  assert.equal(read(outside), original);
});
