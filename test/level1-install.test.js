import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const aunx = fileURLToPath(new URL('../bin/aunx.js', import.meta.url));
const manifest = 'ai-orchestrator/MANIFEST.json';
const reader = '.codex/agents/reader.toml';
const builder = '.codex/agents/builder.toml';
const install = id => ['--yes', '--level', '1', '--ais', id, '--apply-snippets'];

function fixture(t, bins = []) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'level1-install-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, 'project');
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  for (const dir of [cwd, home, bin]) mkdirSync(dir);
  // Isolate both PATH and the home-relative directories searched by which().
  // Even a login-status probe can resolve only to a synthetic stub.
  const env = { HOME: home, USERPROFILE: home, PATH: bin, PATHEXT: '.CMD' };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  for (const id of bins) {
    const win = process.platform === 'win32';
    writeFileSync(join(bin, id + (win ? '.cmd' : '')), win ? '@exit /b 0\r\n' : '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  }
  function run(args, { input = '', code = 0, script = cli } = {}) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd, env, input, encoding: 'utf8', timeout: 15000 });
    assert.ifError(result.error);
    assert.equal(result.status, code, result.stderr + result.stdout);
    return result.stdout;
  }
  const verify = (code = 0, ...args) => JSON.parse(run(['--verify', '--json', ...args], { code }));
  const read = name => readFileSync(join(cwd, name), 'utf8');
  const write = (name, text) => writeFileSync(join(cwd, name), text);
  const has = name => existsSync(join(cwd, name));
  return { run, verify, read, write, has };
}

test('interactive detection asks for one client and installs only the selected Level 1 harness', t => {
  const { run, read, has } = fixture(t, ['claude', 'codex', 'agy']);
  const output = run([], { input: 'codex\ny\n' });
  assert.match(output, /Several tools found/);
  const saved = JSON.parse(read(manifest));
  assert.equal(saved.level, 1);
  assert.equal(saved.primary, 'codex');
  assert.deepEqual(saved.ais, ['codex']);
  assert.deepEqual(saved.detected, ['codex']);
  assert.ok(has(reader));
  assert.match(read('AGENTS.md'), /ai-orchestrator\/ORCHESTRATOR\.md/);
  for (const name of ['.claude', '.agents', 'GEMINI.md', 'CLAUDE.md', 'ai-orchestrator/bin', 'ai-orchestrator/ROUTING.md']) {
    assert.ok(!has(name), name);
  }
});

test('Codex imports a pipe, verifies the installed request, reports a mismatch and points route to Level 1', t => {
  const { run, verify, read, write } = fixture(t, ['codex']);
  write('AGENTS.md', 'Existing fallback\n');
  write('AGENTS.override.md', 'Active guidance\n');
  const input = JSON.stringify({ models: [
    { slug: 'covered', visibility: 'list', supported_reasoning_levels: [{ effort: 'high' }, { effort: 'low' }], base_instructions: 'raw private text' },
    { slug: 'uncertain', visibility: 'list', supported_reasoning_levels: [{ effort: 'xhigh' }] },
    { slug: 'hidden-choice', visibility: 'hide' }
  ] });
  const output = run([...install('codex'), '--roster', '-', '--included', 'covered'], { input });
  assert.doesNotMatch(output + read(manifest), /raw private text|hidden-choice/);
  const saved = JSON.parse(read(manifest));
  assert.deepEqual(saved.level1.models.map(row => [row.id, row.access]), [['covered', 'included'], ['uncertain', 'unknown']]);
  assert.equal(read('AGENTS.md'), 'Existing fallback\n');
  assert.match(read('AGENTS.override.md'), /^Active guidance[\s\S]*ai-orchestrator\/ORCHESTRATOR\.md/);
  assert.match(read(reader), /^model = "covered"$/m);
  assert.match(read(reader), /^model_reasoning_effort = "low"$/m);
  assert.match(read('.codex/agents/deep-planner.toml'), /^model_reasoning_effort = "high"$/m);
  const report = verify();
  assert.equal(report.harness, 'codex');
  assert.equal(report.client, 'detected');
  assert.equal(report.rulesFile, 'AGENTS.override.md');
  assert.equal(report.rules, 'located');
  assert.equal(report.filesReady, true);
  assert.equal(report.loaded, 'unknown');
  assert.equal(report.observation.comparison, 'unknown');
  assert.equal(report.workers.length, 8);
  assert.ok(report.workers.every(worker => worker.status === 'current' && worker.requested === 'covered'));
  const mismatch = verify(1, '--role', 'reader', '--observed-model', 'other');
  assert.equal(mismatch.observation.source, 'user-report');
  assert.equal(mismatch.observation.comparison, 'different-id');
  assert.equal(mismatch.observation.requested, 'covered');
  assert.equal(mismatch.observation.observed, 'other');
  const route = run(['route', 'summarize these files'], { script: aunx });
  assert.match(route, /ORCHESTRATOR\.md/);
  assert.doesNotMatch(route, /ROUTING\.md|uncertain/);
  assert.match(route, /covered.*low.*unknown/i);
});

test('Codex refresh preserves edits, updates untouched definitions and removes only managed content', t => {
  const { run, verify, read, write, has } = fixture(t, ['codex']);
  const flags = [...install('codex'), '--roster', '-'];
  const input = JSON.stringify({ harness: 'codex', models: [{ id: 'new-choice', efforts: ['medium'] }] });
  write('AGENTS.md', 'Existing project rules.\n');
  run(flags, { input });
  assert.doesNotMatch(read(reader), /^model(?:_reasoning_effort)? =/m);
  const edited = read(reader) + '\n# User addition\n';
  write(reader, edited);
  const update = run([...flags, '--included', 'new-choice', '--update-docs'], { input });
  assert.match(update, /CONFLICT.*reader\.toml/);
  assert.equal(read(reader), edited);
  assert.match(read(builder), /^model = "new-choice"/m);
  const report = verify(1);
  assert.equal(report.filesReady, false);
  assert.equal(report.workers.find(worker => worker.id === 'reader').status, 'different');
  assert.equal(report.workers.find(worker => worker.id === 'builder').status, 'current');
  assert.equal(report.guide, 'current');
  assert.match(run(['--uninstall', '--dry-run']), /keep edited .*reader\.toml/);
  assert.ok(has(builder));
  run(['--uninstall']);
  assert.equal(read('AGENTS.md'), 'Existing project rules.\n');
  assert.equal(read(reader), edited);
  assert.ok(!has(builder));
  assert.ok(!has('ai-orchestrator/ORCHESTRATOR.md'));
});

test('Hermes uses active AGENTS.md without shadowing it and detects later precedence changes', t => {
  const { run, verify, read, write, has } = fixture(t, ['hermes']);
  write('AGENTS.md', 'Shared guidance\n');
  run([...install('hermes'), '--included', 'existing-worker']);
  assert.ok(!has('HERMES.md') && !has('.hermes.md'));
  assert.match(read('AGENTS.md'), /^Shared guidance[\s\S]*ORCHESTRATOR\.md/);
  const report = verify(0, '--role', 'reader', '--observed-model', 'existing-worker');
  assert.equal(report.rulesFile, 'AGENTS.md');
  assert.deepEqual(report.workers, []);
  assert.equal(report.observation.comparison, 'same-id');
  write('HERMES.md', 'New higher priority rules\n');
  assert.equal(verify(1).rules, 'shadowed');
  run(['--uninstall']);
  assert.equal(read('HERMES.md'), 'New higher priority rules\n');
  assert.equal(read('AGENTS.md'), 'Shared guidance\n');
});

test('Hermes respects HERMES.md and distinguishes missing client from missing rules', t => {
  const { run, verify, read, write } = fixture(t);
  write('HERMES.md', 'Existing Hermes policy\n');
  write('AGENTS.md', 'Fallback only\n');
  run(install('hermes'));
  assert.equal(read('AGENTS.md'), 'Fallback only\n');
  assert.match(read('HERMES.md'), /^Existing Hermes policy[\s\S]*ORCHESTRATOR\.md/);
  const report = verify(1);
  assert.equal(report.rulesFile, 'HERMES.md');
  assert.equal(report.client, 'missing');
  assert.equal(report.filesReady, true);
  write('HERMES.md', 'Existing Hermes policy\n');
  assert.equal(verify(1).rules, 'missing');
});

test('manual activation cannot pass as an automatically loaded project', t => {
  const { run, verify, has } = fixture(t, ['grok']);
  run(install('grok'));
  assert.ok(has('ai-orchestrator/PASTE-INTO-YOUR-AGENT.md'));
  const report = verify(1);
  assert.equal(report.rules, 'manual');
  assert.equal(report.loaded, 'unknown');
  assert.equal(report.filesReady, false);
});

test('help and preview describe self-setup, detailed output lists worker paths and refused flags leave no files', t => {
  const { run, has } = fixture(t, ['codex']);
  const help = run(['--help']);
  for (const option of ['--level 1 --ais codex', '--response-format', '--verify', '--json', '--roster', '--included', '--metered']) {
    assert.ok(help.includes(option), option);
  }
  const preview = [...install('codex'), '--dry-run'];
  const concise = run(preview);
  const detailed = run([...preview, '--response-format', 'detailed']);
  assert.match(concise, /--response-format detailed/);
  assert.doesNotMatch(concise, /reader\.toml/);
  assert.match(detailed, /\.codex[/\\]agents[/\\]reader\.toml/);
  assert.match(detailed, /Your stack: who does what/);
  run(['--level', '1', '--ais', 'codex', '--roster', '-'], { code: 2, input: 'y\n' });
  run(install('codex,hermes'), { code: 2 });
  assert.ok(!has('ai-orchestrator') && !has('AGENTS.md') && !has('.codex'));
});

test('Claude Code checks registered hooks and separates completed event evidence from a model request', t => {
  const { run, verify, write, read } = fixture(t, ['claude']);
  run([...install('claude-code'), '--included', 'haiku']);
  assert.equal(verify().hooks, 'located');
  const event = { cwd: JSON.parse(read(manifest)).project, hook_event_name: 'PostToolUse', tool_name: 'Agent',
    tool_input: { subagent_type: 'reader' }, tool_response: {
      status: 'completed', resolvedModel: 'first', modelsUsed: ['first', 'second'], content: 'never repeat raw output'
    } };
  write('evidence.json', JSON.stringify(event));
  const result = verify(1, '--claude-event', 'evidence.json');
  assert.equal(result.observation.source, 'supplied-claude-event');
  assert.deepEqual(result.observation.history, ['first', 'second']);
  assert.equal(result.observation.comparison, 'changed-during-run');
  assert.doesNotMatch(JSON.stringify(result), /never repeat/);
  event.tool_response.status = 'async_launched';
  write('evidence.json', JSON.stringify(event));
  run(['--verify', '--claude-event', 'evidence.json'], { code: 1 });
  write('.claude/settings.json', '{}');
  assert.equal(verify(1).hooks, 'missing');
});
