import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readLevel1Evidence, verificationSteps } from '../src/level1-evidence.js';

function fixture(t, harness = 'codex', rulesFile = 'AGENTS.md') {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'evidence test-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const file = join(project, 'report.json');
  const context = { harness, project, rulesFile, dir: join(project, 'rules', 'local') };
  const base = { harness, project };
  const loaded = { rulesFile, guide: 'rules/local/ORCHESTRATOR.md' };
  function read(input) {
    writeFileSync(file, typeof input === 'string' || Buffer.isBuffer(input) ? input : JSON.stringify({ ...base, ...input }));
    return readLevel1Evidence(file, context);
  }
  return { base, context, file, loaded, read };
}

const done = { role: 'reader', status: 'completed' };
const worker = { ...done, model: 'provider/model:one' };

test('a fresh-session report does not imply a handoff or model', t => {
  const { read, loaded } = fixture(t, 'codex', 'AGENTS.override.md');
  assert.deepEqual(read({ loaded }), {
    source: 'supplied-evidence', loaded: 'reported', handoff: 'unknown', role: '', history: []
  });
});

test('a supplied handoff can lack a rule observation or a worker model', t => {
  const { read } = fixture(t, 'agy', 'GEMINI.md');
  assert.deepEqual(read({ worker: done }), {
    source: 'supplied-evidence', loaded: 'unknown', handoff: 'reported-completed', role: 'reader', history: []
  });
  assert.deepEqual(read({ worker }).history, [worker.model]);
});

test('combine reported instructions and completed worker with ordered model changes', t => {
  const { read, loaded } = fixture(t, 'claude-code', 'CLAUDE.md');
  const history = [worker.model, 'another-id', worker.model];
  assert.deepEqual(read({ loaded, worker: { ...worker, role: 'code-reviewer', history } }), {
    source: 'supplied-evidence', loaded: 'reported', handoff: 'reported-completed', role: 'code-reviewer', history
  });
});

test('Hermes accepts shared and mapped task roles, but does not infer other workers', t => {
  const { read, loaded } = fixture(t, 'hermes', '.hermes.md');
  for (const role of ['reader', 'builder', 'deep-planner']) {
    assert.equal(read({ loaded, worker: { ...worker, role } }).role, role);
  }
  assert.throws(() => read({ worker: { ...worker, role: 'code-reviewer' } }), /role/);
  const manual = fixture(t, 'hermes', null);
  assert.throws(() => manual.read({ loaded: manual.loaded }), /active project rule/);
  assert.equal(manual.read({ worker }).loaded, 'unknown');
});

test('reports must match this harness, root, active file and exact guide reference', t => {
  const { read, base, loaded } = fixture(t);
  for (const mismatch of [{ harness: 'agy' }, { project: '.' }, { project: base.project + '/other' }]) {
    assert.throws(() => read({ worker, ...mismatch }), /match this install/);
  }
  for (const mismatch of [{ rulesFile: 'AGENTS.override.md' }, { guide: '../ORCHESTRATOR.md' }, { guide: 'ORCHESTRATOR.md' }]) {
    assert.throws(() => read({ worker, loaded: { ...loaded, ...mismatch } }), /guide path/);
  }
  assert.throws(() => fixture(t, 'grok', null).read({ worker }), /unsupported harness/);
});

test('reject unknown fields, duplicate claims, raw records and invalid input without echoing content', t => {
  const { base, read, loaded } = fixture(t);
  const marker = 'private text should never appear';
  const duplicate = JSON.stringify({ ...base, worker }).replace('"worker"', '"work\\u0065r":null,"worker"');
  assert.throws(() => read(duplicate), /duplicate fields/);
  for (const invalid of [
    {}, 'null', '[]', '{' + marker, Buffer.from([0xff]), { loaded: true }, { loaded: {} }, { worker: null },
    { worker, prompt: marker }, { loaded: { ...loaded, settings: marker } },
    { worker: { ...worker, config: { apiKey: marker } } }, { worker: { ...worker, model: marker } },
    { worker: { ...worker, history: [worker.model, { prompt: marker }] } }, { worker, transcript: marker },
    '{"__proto__":{}}'
  ]) {
    assert.throws(() => read(invalid), err => err.message.startsWith('Level 1 evidence:') && !err.message.includes(marker));
  }
});

test('only completed, known roles with optional plain model IDs and consistent history', t => {
  const { read } = fixture(t);
  for (const claim of [
    { role: 'reader' }, { ...worker, status: 'running' }, { ...worker, status: 'failed' },
    { ...worker, role: 'unknown' }, { ...worker, role: ['reader'] }, { ...worker, role: '__proto__' },
    { ...done, history: [worker.model] }, { ...worker, history: null }, { ...worker, history: [] },
    { ...worker, history: ['other'] }, { ...worker, history: [worker.model, worker.model] },
    { ...worker, history: [worker.model, 'bad value'] }, { ...worker, history: Array.from({ length: 65 }, (_, i) => i % 2 ? 'other' : worker.model) }
  ]) assert.throws(() => read({ worker: claim }), /role|model|history/);
  for (const model of [null, {}, '', 'a'.repeat(129), 'unknown', 'inherit', 'API_KEY', '../file', 'model\u001b', 'https://example.org', '--arg']) {
    assert.throws(() => read({ worker: { ...worker, model } }), /model/);
  }
  assert.throws(() => fixture(t, 'agy').read({ worker: { ...done, model: 'flash' } }), /model/);
  assert.throws(() => fixture(t, 'claude-code').read({ worker: { ...done, model: 'sonnet' } }), /model/);
});

test('only bounded regular local files under canonical directories', t => {
  const { read, context, file } = fixture(t);
  assert.throws(() => read(' '.repeat(16 * 1024 + 1)), /byte limit/);
  assert.throws(() => readLevel1Evidence(context.project, context), /regular file/);
  assert.throws(() => readLevel1Evidence(file + '\n', context), /file path/);
  if (process.platform !== 'win32') {
    const link = join(context.project, 'alias');
    symlinkSync(file, link);
    assert.throws(() => readLevel1Evidence(link, context), /symlink/);
    const alias = join(context.project, 'parent');
    symlinkSync(context.project, alias);
    assert.throws(() => readLevel1Evidence(join(alias, 'report.json'), context), /canonical/);
  }
});

test('fresh-session checks and authorized handoff checks are separate and client-specific', () => {
  for (const [client, rule, check, result] of [
    ['claude-code', 'CLAUDE.md', '/context all', '/tasks'],
    ['codex', 'AGENTS.override.md', '/status', '/subagents'],
    ['agy', 'GEMINI.md', '/context', 'invoke_subagent'],
    ['hermes', 'HERMES.md', '/context', 'delegate_task']
  ]) {
    const steps = verificationSteps(client, rule);
    assert.equal(steps.length, 2);
    assert.ok(steps[0].includes(check) && steps[0].includes(rule));
    assert.match(steps[0], /Before opening files/);
    assert.ok(steps[1].includes(result));
    if (client === 'agy') assert.ok(steps[1].includes('agy --add-dir "<absolute project path>" agents'));
    assert.match(steps[1], /approved/);
    assert.match(steps[1], /model/);
  }
  assert.match(verificationSteps('hermes', null)[0], /active project rule/);
  assert.match(verificationSteps('grok', null)[0], /pasted instructions/);
});
