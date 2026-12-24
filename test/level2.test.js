import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AIS } from '../src/catalog.js';
import { assignRoles, helperSuggestion } from '../src/roles.js';

const clients = AIS.filter(a => a.facts.cliRun);
const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const tools = fileURLToPath(new URL('../bin/aunx.js', import.meta.url));
const tasks = { hermes: 'Extract a checklist from a public brief', qwen: 'Classify public examples', opencode: 'Summarize this public diff' };

test('all directed pairs assign work without changing review eligibility or private routing', () => {
  let pairs = 0;
  let added = 0;
  for (const primary of clients) for (const worker of clients) {
    if (worker === primary) continue;
    const selected = [primary, worker];
    const { roles } = assignRoles({ selected, primary, level: 2 });
    const jobs = Object.keys(roles).filter(k => roles[k].ai === worker.id);
    assert.ok(jobs.length, primary.id + ' to ' + worker.id);
    assert.equal(roles.private.ai, null);
    pairs++;
    if (jobs.includes('assist-' + worker.id)) {
      added++;
      assert.equal(jobs.length, 1);
      assert.equal(roles.review.ai, null);
      const manifest = { primary: primary.id, level: 2, roles, ais: selected.map(a => a.id) };
      const task = tasks[worker.id];
      assert.equal(helperSuggestion(task, manifest).role, jobs[0]);
      assert.equal(helperSuggestion('private ' + task, manifest), null);
      assert.equal(helperSuggestion('review ' + task, manifest), null);
      assert.equal(helperSuggestion('Implement a checklist component for our public site', manifest), null);
      assert.equal(helperSuggestion('Fix the code to ' + task, manifest), null);
      assert.equal(helperSuggestion(task, { ...manifest, ais: {} }), null);
      assert.equal(helperSuggestion(task, { ...manifest, level: 1 }), null);
      for (const level of [1, 3]) assert.ok(!assignRoles({ selected, primary, level }).roles[jobs[0]]);
    }
  }
  assert.equal(pairs, 42);
  assert.equal(added, 16);
});

function project(t) {
  const home = mkdtempSync(join(tmpdir(), 'level2-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
  const root = join(home, 'project');
  mkdirSync(root);
  const bin = join(root, 'tools');
  mkdirSync(bin);
  for (const client of clients) {
    const win = process.platform === 'win32';
    writeFileSync(join(bin, client.bin + (win ? '.cmd' : '')), win ? '@exit /b 0\r\n' : '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  }
  const run = (args, path = cli) => spawnSync(process.execPath, [path, ...args], {
    cwd: root, encoding: 'utf8', timeout: 15000,
    env: { ...process.env, PATH: bin, HOME: home, USERPROFILE: home }
  });
  const write = (path, obj) => writeFileSync(join(root, path), JSON.stringify(obj));
  const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const install = ['--yes', '--level', '2', '--ais', 'codex,hermes', '--primary', 'codex', '--no-tools', '--apply-snippets'];
  const check = (...args) => run(['--verify', '--json', ...args]);
  return { root, run, write, read, install, check };
}

test('plan, install, lookup and check a scoped handoff and reject mismatches', t => {
  const { root, run, write, install, check } = project(t);
  write('pins.json', { hermes: { model: 'sample', provider: 'source' } });
  const pinned = [...install, '--pins', 'pins.json'];
  const dry = run([...pinned, '--dry-run', '--json']);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(existsSync(join(root, 'ai-orchestrator')), false);
  assert.equal(existsSync(join(root, 'AGENTS.md')), false);
  const report = JSON.parse(dry.stdout);
  const [helper] = report.workers;
  assert.equal(report.liveCalls, 0);
  assert.equal(helper.coverage, 'unknown');
  assert.equal(helper.callable, 'unknown');
  assert.equal(helper.provider, 'source');
  assert.deepEqual(helper.roles, ['assist-hermes']);
  const result = run(pinned);
  assert.equal(result.status, 0, result.stderr);
  assert.match(run(['route', tasks.hermes], tools).stdout, /assist-hermes/);
  const offline = check();
  assert.equal(offline.status, 0, offline.stdout + offline.stderr);
  assert.equal(JSON.parse(offline.stdout).observation.observed, false);
  const evidence = { primary: 'codex', worker: 'hermes', project: root, role: 'assist-hermes', model: 'sample', provider: 'source',
    status: 'completed', resultChecked: true, fallback: false };
  function verify(delta) {
    write('observed.json', { ...evidence, ...delta });
    return check('--worker', 'hermes', '--evidence', 'observed.json');
  }
  assert.equal(JSON.parse(verify({}).stdout).observation.comparison, 'matched');
  for (const delta of [{ worker: 'codex' }, { role: 'review' }, { primary: 'grok' }, { status: 'partial' }, { model: 'different' },
    { provider: 'another' }, { fallback: true }, { resultChecked: false }, { project: '.' }]) {
    const mismatch = verify(delta);
    assert.equal(mismatch.status, 1);
    assert.equal(JSON.parse(mismatch.stdout).observation.observed, false);
  }
  assert.notEqual(check('--worker', 'grok').status, 0);
  assert.notEqual(check('--evidence', 'observed.json').status, 0);
  write('ai-orchestrator/bin/lanes.json', { enabled: ['codex'] });
  assert.equal(JSON.parse(check().stdout).routesMatch, false);
});

test('pins survive a refresh and explicit clearing removes the OpenCode requirement from other checks only', t => {
  const { run, write, read, install, check } = project(t);
  const stack = install.map(arg => arg === 'codex,hermes' ? 'codex,hermes,opencode' : arg);
  const pinned = [...stack, '--pins', 'pins.json'];
  for (const pins of [{ grok: { model: 'sample' } }, { opencode: { model: 'invalid' } }, { hermes: { provider: 'alone' } },
    { opencode: { effort: 'high' } }, { hermes: { model: 'ok', extra: true } }]) {
    write('pins.json', pins);
    assert.equal(run(pinned).status, 2);
  }
  const valid = { opencode: { model: 'source/sample' }, hermes: { provider: 'source', model: 'small', effort: 'high' } };
  write('pins.json', valid);
  const result = run(pinned);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(run(stack).status, 0);
  const pins = () => read('ai-orchestrator/bin/lanes.json').defaults;
  assert.deepEqual(pins(), valid);
  assert.equal(check().status, 0);
  write('pins.json', { opencode: null });
  assert.equal(run(pinned).status, 0);
  assert.deepEqual(pins(), { hermes: valid.hermes });
  assert.equal(check().status, 1);
  assert.equal(check('--worker', 'hermes').status, 0);
  assert.equal(run([...install, '--update-docs']).status, 0);
  const state = read('ai-orchestrator/MANIFEST.json');
  assert.ok(!Object.values(state.roles).some(r => r.ai === 'opencode'));
  assert.equal(check().status, 0);
  state.roles.review.ai = 'hermes';
  write('ai-orchestrator/MANIFEST.json', state);
  assert.equal(JSON.parse(check().stdout).rolesMatch, false);
});

test('approved Level 2 worker pins survive a level change and refresh', t => {
  const { run, write, read, install } = project(t);
  const pins = { hermes: { provider: 'source', model: 'small' } };
  write('pins.json', pins);
  assert.equal(run([...install, '--pins', 'pins.json']).status, 0);
  for (const level of ['3', '3', '2']) {
    const result = run([...install.map(a => a === '2' ? level : a), '--update-docs']);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read('ai-orchestrator/bin/lanes.json').defaults, pins);
  }
});
