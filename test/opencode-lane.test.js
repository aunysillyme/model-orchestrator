import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aunx = fileURLToPath(new URL('../bin/aunx.js', import.meta.url));
const model = 'example/team/test-coder';
const prompt = 'Return the label for “blue”.\nKeep punctuation: "blue" & green.';
const explicit = ['opencode', '--model', model, prompt];
const listArgs = ['models', '--standalone'];
const quota = JSON.stringify({ type: 'error', error: { name: 'APIError', data: { statusCode: 429 } } }) + '\n';

function events(text) {
  return [
    { type: 'step_start', part: { type: 'step-start' } },
    { type: 'text', part: { type: 'text', text } },
    { type: 'step_finish', part: { type: 'step-finish', reason: 'stop' } }
  ].map(event => JSON.stringify(event)).join('\n') + '\n';
}

function assertRun(calls, expectedModel) {
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { args: listArgs, input: '' });
  const { args, input } = calls[1];
  assert.equal(args[0], 'run');
  assert.ok(args.includes('--standalone'));
  assert.equal(args[args.indexOf('--format') + 1], 'json');
  assert.equal(args[args.indexOf('--model') + 1], expectedModel);
  // A session label or archival flag is fine. Never grant additional permissions.
  const allowed = new Set(['--standalone', '--format', '--model', '--title', '--archived']);
  assert.deepEqual(args.filter(arg => arg.startsWith('-') && !allowed.has(arg)), []);
  assert.ok(!args.includes(prompt));
  assert.equal(input, prompt);
}

// A real child behind a synthetic executable. Only these stubs are on PATH.
// Windows uses the npm shim shape resolved by the packaged runner.
function stub(bin, name, body) {
  if (process.platform === 'win32') {
    writeFileSync(join(bin, name + '.cjs'), body);
    writeFileSync(join(bin, name + '.cmd'), `"%_prog%" "%dp0%${name}.cjs" %*\r\n`);
  } else writeFileSync(join(bin, name), `#!${process.execPath}\n${body}`, { mode: 0o755 });
}

const script = `
const fs = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
const reply = JSON.parse(fs.readFileSync(join(__dirname, 'reply.json'), 'utf8'));
// The listing has no stdin. Only the run command receives a pipe.
function replyToCommand(input) {
  fs.appendFileSync(join(__dirname, 'calls.jsonl'), JSON.stringify({ args, input }) + '\\n');
  if (args[0] === 'models') {
    if (reply.delay) setTimeout(() => {}, reply.delay);
    process.stdout.write(reply.list);
    process.exitCode = reply.listCode || 0;
  } else if (args[0] === 'run') {
    process.stdout.write(reply.output);
    process.exitCode = reply.exitCode || 0;
  } else process.exitCode = 99;
}
if (args[0] === 'run' && !reply.skipInput) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => { input += chunk; });
  process.stdin.on('end', () => replyToCommand(input));
} else replyToCommand('');
`;

function records(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
}

function setup(t, { installed = true } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'runner-opencode-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const bin = join(cwd, 'stubs');
  const rules = join(cwd, 'ai-orchestrator');
  mkdirSync(bin);
  mkdirSync(join(rules, 'bin'), { recursive: true });
  if (installed) stub(bin, 'opencode', script);
  const configure = (enabled, defaults = {}) => writeFileSync(join(rules, 'bin', 'lanes.json'), JSON.stringify({ enabled, defaults }));
  configure(['opencode']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(systemroot|windir|tmp|temp|tmpdir|pathext)$/i.test(key)));
  Object.assign(env, { PATH: bin, HOME: cwd, USERPROFILE: cwd });
  const callsFile = join(bin, 'calls.jsonl');
  const run = (args = explicit, reply = {}) => {
    rmSync(callsFile, { force: true });
    writeFileSync(join(bin, 'reply.json'), JSON.stringify({ list: 'example/other\r\n' + model + '\r\n', output: events('blue'), ...reply }));
    const result = spawnSync(process.execPath, [aunx, 'cli-run', ...args], { cwd, env, encoding: 'utf8', timeout: 15000 });
    assert.ifError(result.error);
    assert.equal(result.signal, null, result.stderr);
    return { ...result, calls: records(callsFile), logs: records(join(cwd, '.ai-orchestrator', 'cli-run.log.jsonl')) };
  };
  return { bin, rules, run, configure };
}

test('OpenCode lists models before sending the prompt on stdin and grants no automatic permissions', t => {
  const { run } = setup(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'blue\n');
  assertRun(result.calls, model);
  assert.equal(result.logs.length, 1);
  const [log] = result.logs;
  assert.equal(log.lane, 'opencode');
  assert.equal(log.model_requested, model);
  assert.equal(log.model_source, 'flag');
  assert.equal(log.cli_rc, 0);
  assert.equal(log.class, 'ok');
  assert.equal(log.prompt_chars, prompt.length);
  assert.doesNotMatch(JSON.stringify(log), /blue/);
});

test('OpenCode honors a configured model, with an explicit pin taking precedence', t => {
  const { run, configure } = setup(t);
  configure(['opencode'], { opencode: { model: 'example/other' } });
  const pinned = run(['opencode', prompt]);
  assert.equal(pinned.status, 0, pinned.stderr);
  assertRun(pinned.calls, 'example/other');
  assert.equal(pinned.logs.at(-1).model_source, 'lanes.json');
  assert.equal(pinned.logs.at(-1).model_requested, 'example/other');
  const overridden = run();
  assert.equal(overridden.status, 0, overridden.stderr);
  assertRun(overridden.calls, model);
  assert.equal(overridden.logs.at(-1).model_source, 'flag');
});

test('OpenCode rejects a missing or invalid pin and unsupported options before invoking the binary', t => {
  const { run } = setup(t);
  for (const flags of [
    [], ['--model', 'unqualified'], ['--model', 'example/'], ['--model', 'example//bad'], ['--model', 'example/../bad'],
    ...[['--safe-mode'], ['--audit'], ['--provider', 'example'], ['--effort', 'high'], ['--effort', 'auto']]
      .map(extra => ['--model', model, ...extra])
  ]) {
    const result = run(['opencode', ...flags, prompt]);
    assert.equal(result.status, 2, flags.join(' ') + ' ' + result.stderr);
    assert.equal(result.stdout, '');
    assert.deepEqual(result.calls, []);
  }
});

test('OpenCode needs a successful listing containing the exact model on its own line', t => {
  const { run } = setup(t);
  for (const reply of [
    { list: '' },
    { list: 'other/team/test-coder\nexample/team/test-coder-plus\nexample/team/Test-Coder\n' },
    { list: model + '\n', listCode: 7 }
  ]) {
    const result = run(explicit, reply);
    assert.equal(result.status, 13, result.stderr);
    assert.equal(result.stdout, '');
    assert.deepEqual(result.calls, [{ args: listArgs, input: '' }]);
  }
});

test('OpenCode respects the timeout during listing and never starts a run after it expires', t => {
  const { run } = setup(t);
  const expired = run([...explicit, '--timeout', '0.5'], { delay: 4000 });
  assert.equal(expired.status, 12, expired.stderr);
  assert.equal(expired.stdout, '');
  assert.ok(expired.calls.every(call => call.args[0] === 'models'));
});

test('OpenCode doctor stays passive and disabled or missing binaries return unavailable', t => {
  const { run, configure } = setup(t);
  configure(['opencode'], { opencode: { model } });
  const doctor = run(['--doctor']);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.match(doctor.stdout, /opencode\s+enabled\s+binary ok/);
  assert.ok(doctor.stdout.includes(model));
  assert.deepEqual(doctor.calls, []);
  configure([]);
  const disabled = run();
  assert.equal(disabled.status, 13, disabled.stderr);
  assert.equal(disabled.logs.at(-1).reason, 'disabled');
  assert.deepEqual(disabled.calls, []);
  const missing = setup(t, { installed: false }).run();
  assert.equal(missing.status, 13, missing.stderr);
  assert.equal(missing.stdout, '');
  assert.deepEqual(missing.calls, []);
});

test('OpenCode checks --expect-json against the answer rather than the event stream', t => {
  const { run } = setup(t);
  const args = [...explicit, '--expect-json'];
  const valid = run(args, { output: events('{"color":"blue"}') });
  assert.equal(valid.status, 0, valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout), { color: 'blue' });
  const prose = run(args);
  assert.equal(prose.status, 10, prose.stderr);
  assert.equal(prose.stdout, '');
  assert.equal(prose.logs.at(-1).reason, 'contract_unmet');
});

test('OpenCode refuses nonzero, empty and malformed results without leaking partial answers', t => {
  const { run } = setup(t);
  for (const [reply, expected] of [
    [{ exitCode: 7 }, 18],
    [{ output: '' }, 11],
    [{ output: events('   ') }, 10],
    [{ output: '{not-json}\n' }, 18]
  ]) {
    const result = run(explicit, reply);
    assert.equal(result.status, expected, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(result.calls.length, 2);
    assert.equal(result.logs.at(-1).cli_rc, reply.exitCode || 0);
    assert.equal(result.logs.at(-1).deliverable_bytes, 0);
  }
});

test('OpenCode stays out of automatic quota fallback in both directions, even when pinned and enabled', t => {
  const { bin, rules, run, configure } = setup(t);
  configure(['opencode', 'codex'], { opencode: { model } });
  stub(bin, 'codex', 'process.stderr.write("you\'ve hit your usage limit\\n"); process.exitCode = 1;');
  writeFileSync(join(rules, 'fallbacks.json'), JSON.stringify({
    lanes: { codex: [{ lane: 'opencode', pool: 'test-a' }], opencode: [{ lane: 'codex', pool: 'test-b' }] }
  }));
  const exhausted = run(explicit, { output: quota });
  assert.equal(exhausted.status, 15, exhausted.stderr);
  assert.equal(exhausted.stdout, '');
  assert.deepEqual(exhausted.logs.map(record => record.lane), ['opencode']);
  const other = run(['codex', prompt]);
  assert.equal(other.status, 15, other.stderr);
  assert.equal(other.stdout, '');
  assert.deepEqual(other.calls, []);
  assert.deepEqual(other.logs.map(record => record.lane), ['opencode', 'codex']);
});

test('OpenCode reports early auth failures even if the provider closes stdin before a large brief arrives', t => {
  const { bin, run } = setup(t);
  const file = join(bin, 'brief.txt');
  writeFileSync(file, 'large brief'.repeat(100000));
  const output = JSON.stringify({ type: 'error', error: { status: 401, message: 'private example' } });
  const result = run(['opencode', '--model', model, '--brief', file], { skipInput: true, output, exitCode: 1 });
  assert.equal(result.status, 14, result.stderr);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr + JSON.stringify(result.logs), /private example|large brief/);
});

test('OpenCode canaries require a project selection and a model pin', t => {
  const { run, rules } = setup(t);
  const unpinned = run(['--doctor', '--run']);
  assert.equal(unpinned.status, 10, unpinned.stderr);
  assert.match(unpinned.stdout, /canary skipped/);
  assert.deepEqual(unpinned.calls, []);
  rmSync(join(rules, 'bin', 'lanes.json'));
  const outside = run(['--doctor']);
  assert.doesNotMatch(outside.stdout, /opencode\s+enabled/);
  assert.deepEqual(outside.calls, []);
});
