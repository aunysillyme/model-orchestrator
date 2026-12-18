import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
  const list = (name = '.') => readdirSync(join(cwd, name)).sort();
  return { run, verify, read, write, has, list };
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

test('coverage shows user-confirmed models, supported efforts and unassigned roles without installing', t => {
  const { run, list } = fixture(t);
  const input = JSON.stringify({ models: [
    { slug: 'standard-choice', supported_reasoning_levels: [{ effort: 'high' }, { effort: 'low' }], base_instructions: 'private catalog text' },
    { slug: 'listed-only', access: 'included', supported_reasoning_levels: [{ effort: 'high' }] },
    { slug: 'paid-only', supported_reasoning_levels: [{ effort: 'xhigh' }] },
    { slug: 'hidden-choice', visibility: 'hide' }
  ] });
  const flags = ['--coverage', '--ais', 'codex', '--roster', '-', '--metered', 'paid-only'];
  const pending = JSON.parse(run([...flags, '--json'], { input }));
  assert.equal(pending.source, 'user-supplied');
  assert.equal(pending.harness, 'codex');
  assert.equal(pending.roles.length, 3);
  assert.ok(pending.roles.every(row => row.choice === null));
  assert.match(pending.check, /codex debug models/);
  assert.match(pending.question, /included/i);

  const choices = [...flags, '--included', 'standard-choice'];
  const confirmed = JSON.parse(run([...choices, '--json'], { input }));
  assert.deepEqual(confirmed.models.map(row => [row.id, row.access]), [
    ['standard-choice', 'included'], ['listed-only', 'unknown'], ['paid-only', 'metered']
  ]);
  const fast = confirmed.roles.find(row => row.roles.includes('reader'));
  const deep = confirmed.roles.find(row => row.roles.includes('deep-planner'));
  assert.deepEqual(fast.choice, { model: 'standard-choice', effort: 'low' });
  assert.deepEqual(deep.choice, { model: 'standard-choice', effort: 'high' });
  const human = run(choices, { input });
  assert.match(human, /standard-choice \(included\) low, high/);
  assert.match(human, /listed-only \(unknown\)/);
  assert.match(human, /paid-only \(metered\)/);
  assert.match(human, /fast .*reader.*standard-choice \/ low/);
  assert.match(human, /--included.*--metered/);
  assert.doesNotMatch(human + JSON.stringify([pending, confirmed]), /private catalog text|hidden-choice/);
  assert.deepEqual(list(), []);
});

test('invalid or mixed coverage and map flags leave project and existing instructions intact', t => {
  const { run, read, write, list } = fixture(t, ['codex', 'hermes']);
  const rules = 'Existing instructions only.\n';
  write('AGENTS.md', rules);
  write('../routes.json', JSON.stringify({ harness: 'hermes', backend: 'model_map', routes: [
    { tier: 'fast', alias: 'lookup', model: 'provider/org/read' }
  ] }));
  const check = ['--coverage', '--ais', 'codex'];
  for (const args of [
    [...check, '--included', 'first', '--metered', 'first'],
    [...check, '--included', 'provider/org/read'],
    [...check, '--level', '2'], [...check, '--verify'], [...check, '--apply-snippets'],
    [...check, '--yes'], [...check, '--uninstall'], ['--coverage', '--ais', 'codex,hermes'],
    [...install('codex'), '--hermes-map', '../routes.json'],
    [...install('hermes'), '--included', 'provider/org/read,second'],
    [...install('hermes'), '--hermes-map', '../routes.json', '--included', 'provider/org/read', '--metered', 'provider/org/read']
  ]) {
    run(args, { code: 2 });
    assert.deepEqual(list(), ['AGENTS.md']);
    assert.equal(read('AGENTS.md'), rules);
  }
});

test('interactive c previews a covered choice and blank clears previous coverage before confirmation', t => {
  const args = ['--level', '1', '--ais', 'codex', '--roster', '../models.json'];
  const roster = JSON.stringify({ harness: 'codex', models: [{ id: 'choice', efforts: ['low', 'high'] }] });
  const included = fixture(t, ['codex']);
  included.write('../models.json', roster);
  const selected = included.run(args, { input: 'c\nbad-id\nchoice\ny\n' });
  assert.match(selected, /missing or hidden/);
  assert.match(selected, /Type c.*subscription/);
  assert.match(selected, /choice \(unknown\)[\s\S]*Covered IDs[\s\S]*choice \(included\)/);
  assert.match(included.read(reader), /^model = "choice"$/m);
  assert.match(included.read(reader), /^model_reasoning_effort = "low"$/m);

  const blank = fixture(t, ['codex']);
  blank.write('../models.json', roster);
  const cleared = blank.run([...args, '--included', 'choice'], { input: 'c\n\ny\n' });
  assert.match(cleared, /choice \(included\)[\s\S]*blank clears all[\s\S]*choice \(unknown\)/);
  assert.doesNotMatch(blank.read(reader), /^model(?:_reasoning_effort)? =/m);
  const plan = JSON.parse(blank.read(manifest)).level1;
  assert.equal(plan.models[0].access, 'unknown');
  assert.deepEqual(plan.assignments, { fast: {}, standard: {}, deep: {} });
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

test('verify compares supplied evidence without turning files or a worker report into a loaded session', t => {
  const { run, verify, read, write } = fixture(t, ['codex']);
  const input = JSON.stringify({ harness: 'codex', models: [{ id: 'covered', efforts: ['low'] }] });
  run([...install('codex'), '--roster', '-', '--included', 'covered'], { input });
  const saved = read(manifest);
  const base = { harness: 'codex', project: JSON.parse(saved).project };
  const loaded = { rulesFile: 'AGENTS.md', guide: 'ai-orchestrator/ORCHESTRATOR.md' };
  const worker = { role: 'reader', status: 'completed', model: 'covered' };
  const flags = ['--evidence', '../report.json'];
  const supply = value => write('../report.json', JSON.stringify({ ...base, ...value }));

  supply({ loaded });
  const rules = verify(0, ...flags);
  assert.equal(rules.loaded, 'reported');
  assert.equal(rules.handoff, 'unknown');
  assert.equal(rules.observation.source, 'supplied-evidence');
  assert.equal(rules.observation.observed, null);
  assert.deepEqual(rules.observation.history, []);

  supply({ worker: { role: 'reader', status: 'completed' } });
  const completed = verify(0, ...flags);
  assert.equal(completed.loaded, 'unknown');
  assert.equal(completed.handoff, 'reported-completed');
  assert.equal(completed.observation.observed, null);
  assert.equal(completed.observation.comparison, 'unknown');

  supply({ loaded, worker });
  const matching = verify(0, ...flags);
  assert.equal(matching.loaded, 'reported');
  assert.equal(matching.handoff, 'reported-completed');
  assert.equal(matching.observation.source, 'supplied-evidence');
  assert.equal(matching.observation.role, 'reader');
  assert.equal(matching.observation.requested, 'covered');
  assert.equal(matching.observation.observed, 'covered');
  assert.equal(matching.observation.comparison, 'same-id');
  const text = run(['--verify', ...flags]);
  assert.match(text, /supplied|reported/i);
  assert.match(text, /reader/);
  assert.match(text, /covered/);

  const history = ['covered', 'other'];
  supply({ loaded, worker: { ...worker, history } });
  const changed = verify(1, ...flags);
  assert.equal(changed.filesReady, true);
  assert.deepEqual(changed.observation.history, history);
  assert.equal(changed.observation.comparison, 'changed-during-run');

  for (const mismatch of [
    { harness: 'agy' }, { project: join(base.project, 'other') },
    { loaded: { ...loaded, rulesFile: 'AGENTS.override.md' } }, { loaded: { ...loaded, guide: 'other/ORCHESTRATOR.md' } }
  ]) {
    supply({ loaded, worker, ...mismatch });
    run(['--verify', ...flags], { code: 1 });
  }
  const fresh = verify();
  assert.equal(fresh.loaded, 'unknown');
  assert.equal(fresh.handoff, 'unknown');
  assert.equal(fresh.observation.source, 'unknown');
  assert.equal(read(manifest), saved);
});

test('verify refuses mixing supplied evidence with a role, manual observation or Claude event', t => {
  const { run, write, read } = fixture(t, ['claude']);
  run(install('claude-code'));
  const project = JSON.parse(read(manifest)).project;
  write('../report.json', JSON.stringify({
    project, harness: 'claude-code', worker: { role: 'reader', status: 'completed', model: 'first' }
  }));
  write('../event.json', JSON.stringify({
    cwd: project, hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'reader' },
    tool_response: { status: 'completed', resolvedModel: 'first' }
  }));
  const flags = ['--verify', '--evidence', '../report.json'];
  run(flags);
  for (const extra of [
    ['--role', 'reader'], ['--observed-model', 'first'], ['--role', 'reader', '--observed-model', 'first'],
    ['--claude-event', '../event.json']
  ]) run([...flags, ...extra], { code: 2 });
});

test('Codex holds the edited reader until a scoped repair restores its model and effort', t => {
  const { run, verify, read, write, has, list } = fixture(t, ['codex']);
  const choices = ['--roster', '../roster.json', '--included', 'covered'];
  write('../roster.json', JSON.stringify({ harness: 'codex', models: [{ id: 'covered', efforts: ['low', 'high'] }] }));
  run([...install('codex'), ...choices]);
  const original = read(reader);
  const edited = original.replace('model = "covered"', 'model = "manual-choice"')
    .replace('model_reasoning_effort = "low"', 'model_reasoning_effort = "high"') + '\n# Keep this local note private\n';
  write(reader, edited);
  const saved = read(manifest);
  const other = read(builder);
  const rule = read('AGENTS.md');
  const backups = 'ai-orchestrator/.backups';
  const copies = () => has(backups) ? list(backups).filter(f => f.startsWith('reader.toml.bak-')) : [];
  const changes = /model manual-choice -> covered.*effort high -> low/;
  const report = verify(1);
  const item = report.workers.find(entry => entry.id === 'reader');
  assert.equal(report.filesReady, false);
  assert.equal(item.status, 'different');
  assert.deepEqual(item.existing, { model: 'manual-choice', effort: 'high' });
  assert.equal(item.requested, 'covered');
  assert.equal(item.effort, 'low');
  assert.match(item.changes.join(', '), changes);
  const warning = run(['--verify'], { code: 1 });
  assert.match(warning, changes);
  const installPreview = run([...install('codex'), ...choices, '--dry-run']);
  assert.match(installPreview, changes);
  const route = () => run(['route', 'summarize these files'], { script: aunx });
  const held = route();
  assert.match(held, /blocked|withheld|keep the current session|do not delegate|hold|idle/i);
  assert.doesNotMatch(held, /Requested model:/i);

  const repair = ['--level', '1', '--ais', 'codex', '--repair-worker', 'reader', ...choices];
  const preview = run([...repair, '--dry-run']);
  assert.match(preview, /reader\.toml/);
  assert.match(preview, changes);
  assert.doesNotMatch(warning + JSON.stringify(report) + installPreview + preview + held, /Keep this local note private/);
  assert.equal(read(reader), edited);
  assert.equal(read(manifest), saved);
  assert.deepEqual(copies(), []);

  run([...repair, '--yes']);
  assert.equal(read(reader), original);
  assert.equal(read(builder), other);
  assert.equal(read('AGENTS.md'), rule);
  assert.equal(copies().length, 1);
  assert.equal(read(join(backups, copies()[0])), edited);
  const repaired = verify();
  assert.equal(repaired.filesReady, true);
  assert.equal(repaired.workers.find(entry => entry.id === 'reader').status, 'current');
  assert.match(route(), /covered.*low.*unknown/i);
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

test('Hermes advises two covered model_map choices and leaves the metered tier inline', t => {
  const { run, read, write, verify, has } = fixture(t, ['hermes']);
  const routes = [
    { tier: 'fast', alias: 'scan-files', model: 'provider/org/reader' },
    { tier: 'standard', alias: 'code-work', model: 'provider/org/builder' },
    { tier: 'deep', alias: 'paid-plan', model: 'provider/org/extra' }
  ];
  const map = JSON.stringify({ harness: 'hermes', backend: 'model_map', routes });
  write('../options.json', map);
  const choices = ['--hermes-map', '../options.json', '--included', 'provider/org/reader,provider/org/builder', '--metered', 'provider/org/extra'];
  const report = JSON.parse(run(['--coverage', '--ais', 'hermes', ...choices, '--json']));
  assert.deepEqual(report.assignments, {
    fast: { model: 'provider/org/reader', alias: 'scan-files' },
    standard: { model: 'provider/org/builder', alias: 'code-work' },
    deep: {}
  });
  assert.equal(report.roles.find(row => row.tier === 'deep').choice, null);
  assert.match(report.warnings.join(' '), /deep stays inline/i);
  assert.ok(!has('HERMES.md') && !has('ai-orchestrator'));
  run([...install('hermes'), ...choices]);
  const plan = JSON.parse(read(manifest)).level1;
  assert.equal(plan.hermes.backend, 'model_map');
  assert.deepEqual(plan.assignments, report.assignments);
  assert.deepEqual(plan.workers, []);
  assert.equal(read('../options.json'), map);
  assert.ok(!has('../home/.hermes') && !has('.hermes'));
  const guide = read('ai-orchestrator/ORCHESTRATOR.md');
  assert.match(guide, /tasks\[\]\.option/);
  assert.match(guide, /"option":"scan-files".*provider\/org\/reader/);
  assert.match(guide, /"option":"code-work".*provider\/org\/builder/);
  assert.doesNotMatch(guide, /paid-plan|provider\/org\/extra/);

  const confirmed = verify(0, '--role', 'builder', '--observed-model', 'provider/org/builder');
  assert.equal(confirmed.observation.requested, 'provider/org/builder');
  assert.equal(confirmed.observation.comparison, 'same-id');
  const mismatch = verify(1, '--role', 'builder', '--observed-model', 'provider/org/reader');
  assert.equal(mismatch.observation.comparison, 'different-id');
  const route = task => run(['route', task], { script: aunx });
  assert.match(route('summarize these files'), /tasks\[\]\.option "scan-files".*provider\/org\/reader/);
  const build = route('implement a parser');
  assert.match(build, /advisory.*tasks\[\]\.option "code-work".*provider\/org\/builder.*fallback.*unknown/i);
  assert.doesNotMatch(build, /scan-files|paid-plan|provider\/org\/extra/);
  const planning = route('design a parser');
  assert.match(planning, /keep the current session/i);
  assert.doesNotMatch(planning, /tasks\[\]\.option|paid-plan|provider\/org\/extra/);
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
