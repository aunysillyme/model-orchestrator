import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { suggestRoute } from '../src/aunx.js';
import * as aunx from '../src/aunx.js';
import { planFiles } from '../src/install.js';
import { byId } from '../src/catalog.js';

const CLI = resolve('bin/aunx.js');
test('Level 2 private inputs cannot fall through to an ordinary external bulk role', t => {
  const cwd = temp(t);
  for (const local of [false, true]) {
    const ais = ['hermes', 'qwen', ...(local ? ['ollama'] : [])];
    const roles = { bulk: { ai: 'qwen', via: 'cli-run' }, private: { ai: local ? 'ollama' : null, via: local ? 'local' : 'none' } };
    writeFileSync(join(cwd, 'MANIFEST.json'), JSON.stringify({ primary: 'hermes', level: 2, roles, ais }));
    for (const text of ['Contains private data.', 'Keep it local.', 'Run locally.', 'Confidential.']) {
      const out = run(['route', 'Classify public examples using supplied criteria. ' + text], cwd);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, /Suggestion: private/);
      assert.match(out.stdout, local ? /Ollama/ : /do not delegate/);
      assert.doesNotMatch(out.stdout, /cli-run|qwen|assist-/i);
    }
  }
});
const run = (args, cwd, extra = {}) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', timeout: 10000, ...extra });
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'aunx-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function noBinaries(cwd) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (['PATH', 'HOME', 'USERPROFILE'].includes(key.toUpperCase())) delete env[key];
  return { ...env, PATH: join(cwd, 'no-binaries'), HOME: cwd, USERPROFILE: cwd };
}

test('aunx help lists the installer and every public command', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  for (const command of ['cli-run', 'route-metrics', 'brief', 'context', 'checks', 'route']) assert.ok(result.stdout.includes(`aunx ${command}`));
});

test('aunx passes installer flags and error codes through unchanged', t => {
  const cwd = temp(t);
  const args = ['--yes', '--level', '2', '--ais', 'claude-code,codex', '--primary', 'claude-code', '--dir', join(cwd, 'out'), '--project', cwd, '--dry'];
  const direct = spawnSync(process.execPath, [resolve('bin/cli.js'), ...args], { cwd, encoding: 'utf8' });
  const alias = run(args, cwd);
  assert.equal(alias.status, direct.status);
  assert.equal(alias.stdout, direct.stdout);
  assert.equal(alias.stderr, direct.stderr);
  assert.equal(run(['--bad-option'], cwd).status, 2);
});

test('aunx cli-run uses the packaged runner by default, never a project-local one (R1)', t => {
  const cwd = temp(t);
  mkdirSync(join(cwd, 'ai-orchestrator', 'bin'), { recursive: true });
  writeFileSync(join(cwd, 'ai-orchestrator', 'bin', 'cli-run.mjs'), 'console.log("LOCAL-RUNNER-RAN"); process.exit(66);');
  const result = run(['cli-run', 'codex', 'quotes " spaces & $(literal)'], cwd, { env: noBinaries(cwd) });
  assert.notEqual(result.status, 66, 'a planted project runner must not run without --dir');
  assert.doesNotMatch(result.stdout, /LOCAL-RUNNER-RAN/);
});

test('#63: ordinary calls enforce installed lane data without executing project code', t => {
  const cwd = temp(t);
  const bin = join(cwd, 'ai-orchestrator', 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'cli-run.mjs'), 'console.log("PLANTED_RUNNER"); process.exit(66);');
  const marker = join(cwd, 'spawned');
  const stub = '#!' + process.execPath + '\nrequire("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "ran"); process.exit(77);';
  // A standard npm shim exercises the Windows runner path as well.
  writeFileSync(join(bin, 'claude.cjs'), stub.replace(/^#![^\n]*\n/, ''));
  writeFileSync(join(bin, 'claude'), stub, { mode: 0o755 });
  writeFileSync(join(bin, 'claude.cmd'), '@ECHO off\r\n"' + process.execPath + '" "%~dp0claude.cjs" %*\r\n');
  const env = { ...noBinaries(cwd), PATH: bin };
  writeFileSync(join(bin, 'lanes.json'), '{"enabled":["grok"]}');
  const disabled = run(['cli-run', 'claude', 'fixture prompt', '--quiet'], cwd, { env });
  assert.equal(disabled.status, 13, disabled.stderr);
  assert.match(disabled.stderr, /not enabled/);
  assert.equal(existsSync(marker), false);
  assert.doesNotMatch(disabled.stdout, /PLANTED_RUNNER/);
  for (const data of ['{', '{"enabled":["unknown"]}', ' '.repeat(1024 * 1024 + 1)]) {
    writeFileSync(join(bin, 'lanes.json'), data);
    const malformed = run(['cli-run', 'claude', 'fixture prompt', '--quiet'], cwd, { env });
    assert.equal(malformed.status, 13, malformed.stderr);
    assert.match(malformed.stderr, /not a valid/);
    assert.equal(existsSync(marker), false);
  }
  rmSync(join(bin, 'lanes.json'));
  symlinkSync(join(bin, 'claude.cjs'), join(bin, 'lanes.json'), 'file');
  const unsafe = run(['cli-run', 'claude', 'fixture prompt', '--quiet'], cwd, { env });
  assert.equal(unsafe.status, 13, unsafe.stderr);
  assert.match(unsafe.stderr, /not a valid/);
  assert.equal(existsSync(marker), false);
});

test('aunx cli-run honors custom --dir and uses package fallback', t => {
  const cwd = temp(t);
  const custom = join(cwd, 'custom rules');
  mkdirSync(join(custom, 'bin'), { recursive: true });
  writeFileSync(join(custom, 'bin', 'cli-run.mjs'), 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(18);');
  for (const args of [['--dir', custom], [`--dir=${custom}`]]) {
    const r = run(['cli-run', ...args, 'grok', 'task'], cwd);
    assert.equal(r.status, 18);
    assert.deepEqual(JSON.parse(r.stdout), ['grok', 'task']);
  }
  assert.equal(run(['cli-run', '--dir', custom, '--dir', custom], cwd).status, 2);
  const fallback = run(['cli-run', '--dir', join(cwd, 'absent'), '--help'], cwd);
  assert.equal(fallback.status, 0);
  assert.match(fallback.stdout, /usage: cli-run/);
  assert.equal(fallback.stderr, '');
});

test('aunx brief prints the package template and scaffold never overwrites', t => {
  const cwd = temp(t);
  const printed = run(['brief'], cwd);
  assert.equal(printed.status, 0);
  assert.equal(printed.stdout, readFileSync('templates/common/TASK_BRIEF.md', 'utf8'));
  for (const [command, filename] of [['brief', 'TASK_BRIEF.md'], ['context', 'CONTEXT.md'], ['checks', 'ACCEPTANCE_CHECKS.json']]) {
    assert.equal(run([command, 'new', filename], cwd).status, 0);
    const before = readFileSync(join(cwd, filename), 'utf8');
    const kept = run([command, 'new', filename], cwd);
    assert.equal(kept.status, 0);
    assert.equal(kept.stdout, `${filename} already exists; kept it\n`);
    assert.equal(readFileSync(join(cwd, filename), 'utf8'), before);
  }
  assert.equal(run(['checks', 'run'], cwd).status, 1, 'the placeholder check must start red');
});

test('aunx scaffold rejects symlink parents', t => {
  const cwd = temp(t);
  mkdirSync(join(cwd, 'real'));
  symlinkSync(join(cwd, 'real'), join(cwd, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  const r = run(['context', join(cwd, 'link', 'file.md')], cwd);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /real directory/);
});

test('vector operations stay separate from live research, implementation and review', t => {
  for (const task of ['generate embeddings for document search', 'embed these notes', 'run a semantic search across the index']) {
    assert.equal(suggestRoute(task)?.role, 'embeddings');
    assert.equal(suggestRoute(task)?.agent, null);
  }
  assert.equal(suggestRoute('build semantic search')?.role, 'build');
  assert.equal(suggestRoute('fix semantic search in production')?.effort, 'xhigh');
  assert.equal(suggestRoute('design a vector search index')?.role, 'plan');
  assert.equal(suggestRoute('review the embedding pipeline')?.role, 'review');
  assert.equal(suggestRoute('research the latest embeddings')?.role, 'research');
  assert.notEqual(suggestRoute('embed a video player in the page')?.role, 'embeddings');
  const cwd = temp(t);
  const args = ['route', '--dir', '.', 'generate embeddings for the notes'];
  const preview = () => run(args, cwd, { env: noBinaries(cwd) });
  assert.doesNotMatch(preview().stdout, /google-embed/);
  const roles = { read: { ai: 'codex', via: 'main-agent' } };
  const save = (level, apis) => writeFileSync(join(cwd, 'MANIFEST.json'), JSON.stringify({ roles, level, apis }));
  save(3, ['openai']);
  assert.doesNotMatch(preview().stdout, /google-embed/);
  save(2, ['google']);
  assert.doesNotMatch(preview().stdout, /google-embed/);
  save(3, ['google']);
  const result = preview();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /google-embed.*google-embed-text.*\/v1\/embeddings/);
  assert.doesNotMatch(result.stdout, /Agent:|live-researcher/);
  const local = run(['route', 'embed private notes'], cwd, { env: noBinaries(cwd) });
  assert.match(local.stdout, /local embedding backend/);
  assert.doesNotMatch(local.stdout, /google-embed/);
});

test('aunx route covers the decision tree and explicitly labels suggestions', () => {
  const cases = [
    ['rename this file', 'bulk-worker'], ['format the files', 'bulk-worker'],
    ['read many files', 'reader'], ['reading many files', 'reader'], ['summarize the notes', 'reader'],
    ['search the latest docs', 'live-researcher'], ['review this diff', 'code-reviewer'],
    ['verify the review findings', 'finding-verifier'], ['check the definition of done', 'done-verifier'], ['definition-of-done check', 'done-verifier'],
    ['design the auth system', 'deep-planner'], ['plan the architecture', 'deep-planner'], ['find why this silently drops rows', 'deep-planner'], ['build this feature', 'builder']
  ];
  for (const [task, agent] of cases) assert.equal(suggestRoute(task)?.agent, agent, task);
  const tiers = planFiles({ level: 2, selected: [byId['claude-code']], primary: byId['claude-code'] })
    .find(file => file.rel === 'TIERS.md').content;
  for (const [task] of cases) {
    const result = suggestRoute(task);
    assert.ok(tiers.includes(`| ${result.agent} | ${result.tier} | ${result.effort}`), `suggestion agrees with TIERS.md: ${task}`);
  }
  assert.equal(suggestRoute('hello there'), null);
  const r = run(['route', 'rename this file']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Suggestion: bulk.*cheap model.*low\nAgent: bulk-worker/);
  assert.match(run(['route', 'hello there']).stdout, /unknown.*ROUTING.md/);
  assert.equal(run(['route']).status, 2);
});

test('aunx suggestions carry a stack role and preserve the existing agent and tier', () => {
  for (const [task, role] of [
    ['verify the findings', 'verify'], ['check the definition of done', 'verify'],
    ['audit this auth diff', 'review'], ['search the latest docs', 'research'],
    ['read many files', 'read'], ['plan the architecture', 'plan'],
    ['rename this file', 'bulk'], ['build this feature', 'build']
  ]) assert.equal(suggestRoute(task)?.role, role, task);
});

test('aunx route raises tier and effort for risky tasks (#70)', () => {
  for (const task of [
    'replace our auth provider with Clerk',
    'rename the production payments table',
    'drop table users',
    'write the database migration for orders',
    'fix the payment webhook',
    'rotate the prod secrets and rename the env vars',
    'rename the users table',
    'rename the users schema',
    'replace authorize with can',
    'replace oauth2 token handler',
    'rename the authenticate middleware',
    'rename the authorisation helper'
  ]) {
    const route = suggestRoute(task);
    assert.equal(route?.agent, 'builder', task);
    assert.equal(route.tier, 'working model', task);
    assert.equal(route.effort, 'xhigh', task);
    assert.equal(route.risk, true, task);
    assert.match(route.reason, /Risk:/, task);
  }
});

test('aunx route risk guard lifts cheap read and verify routes without demoting stronger ones (#70)', () => {
  const read = suggestRoute('summarize the auth files');
  assert.equal(read.agent, 'reader');
  assert.equal(read.tier, 'working model');
  assert.equal(read.effort, 'high');
  const research = suggestRoute('search the latest production incident docs');
  assert.equal(research.agent, 'live-researcher');
  assert.equal(research.effort, 'high');
  const plan = suggestRoute('design the auth system');
  assert.equal(plan.tier, 'planning model');
  assert.equal(plan.effort, 'xhigh');
});

test('aunx route risk guard leaves ordinary tasks and lookalike words alone (#70)', () => {
  for (const task of ['rename this file', 'format the author list', 'classify the notes as drafts', 'sort the products by price']) {
    const route = suggestRoute(task);
    assert.equal(route.agent, 'bulk-worker', task);
    assert.equal(route.tier, 'cheap model', task);
    assert.equal(route.effort, 'low', task);
    assert.equal(route.risk, undefined, task);
  }
  for (const task of ['explain the production auth flow', 'where is the production database', 'read the production documentation']) {
    assert.equal(suggestRoute(task), null, task);
  }
  const r = run(['route', 'rename the production payments table']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Suggestion: build \| tier: working model \| effort: xhigh\nAgent: builder/);
});

test('aunx route prints the assigned AI from its manifest without executing project code', t => {
  const cwd = temp(t);
  const dir = join(cwd, 'ai-orchestrator');
  mkdirSync(join(dir, 'bin'), { recursive: true });
  writeFileSync(join(dir, 'bin', 'cli-run.mjs'), 'console.log("PLANTED_RUNNER"); process.exit(66);');
  writeFileSync(join(dir, 'MANIFEST.json'), JSON.stringify({ roles: {
    review: { ai: 'grok', via: 'cli-run', command: 'cli-run grok', tier: 'working model', why: 'different model family from Anthropic' }
  } }));
  const result = run(['route', 'audit this auth diff'], cwd);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Suggestion: review \| tier: working model \| effort: high/);
  assert.match(result.stdout, /Your stack:.*Grok.*aunx cli-run grok.*different model family from Anthropic/i);
  assert.doesNotMatch(result.stdout, /PLANTED_RUNNER|No install found/);
  const marker = join(cwd, 'must-not-exist');
  writeFileSync(join(dir, 'MANIFEST.json'), JSON.stringify({ roles: {
    review: { ai: 'grok', via: 'cli-run', command: `node -e 'require("fs").writeFileSync(${JSON.stringify(marker)}, "ran")'` }
  } }));
  assert.equal(run(['route', 'audit this auth diff'], cwd).status, 0);
  assert.equal(existsSync(marker), false, 'route only reads JSON and never executes its commands');
});

test('aunx route looks in --dir, the default rules folder and the current folder in order', t => {
  const cwd = temp(t);
  const preferred = join(cwd, 'custom rules');
  const defaultDir = join(cwd, 'ai-orchestrator');
  mkdirSync(preferred);
  mkdirSync(defaultDir);
  const manifest = ai => JSON.stringify({ roles: { review: { ai, via: 'cli-run', command: `cli-run ${ai}` } } });
  writeFileSync(join(preferred, 'MANIFEST.json'), manifest('agy'));
  writeFileSync(join(defaultDir, 'MANIFEST.json'), manifest('grok'));
  writeFileSync(join(cwd, 'MANIFEST.json'), manifest('codex'));
  for (const option of [['--dir', preferred], [`--dir=${preferred}`]]) {
    const result = run(['route', ...option, 'review this diff'], cwd);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Your stack:.*Antigravity.*cli-run agy/);
  }
  assert.match(run(['route', 'review this diff'], cwd).stdout, /Your stack:.*Grok.*cli-run grok/i);
  rmSync(join(defaultDir, 'MANIFEST.json'));
  assert.match(run(['route', 'review this diff'], cwd).stdout, /Your stack:.*Codex.*cli-run codex/);
  assert.equal(run(['route', '--dir'], cwd).status, 2);
  assert.equal(run(['route', '--dir', preferred, '--dir', preferred, 'review this diff'], cwd).status, 2);
  assert.match(run(['--help'], cwd).stdout, /route \[--dir PATH\]/);
});

test('aunx route prefers host-connected Claude MCP and retains the CLI fallback', t => {
  const cwd = temp(t);
  for (const primary of ['codex', 'claude-code']) {
    const dir = join(cwd, primary);
    mkdirSync(dir);
    const files = planFiles({ level: 2, selected: [byId.codex, byId['claude-code']], primary: byId[primary], dir, project: cwd });
    const manifest = files.find(f => f.rel === 'MANIFEST.json');
    writeFileSync(join(dir, 'MANIFEST.json'), manifest.content);
    const result = run(['route', '--dir', dir, 'review this diff'], cwd);
    assert.equal(result.status, 0, result.stderr);
    if (primary === 'codex') {
      assert.match(result.stdout, /connected Claude worker MCP when available/);
      assert.match(result.stdout, /fallback.*aunx cli-run claude/);
      const routing = files.find(f => f.rel === 'ROUTING.md').content;
      assert.match(routing, /prefer a connected Claude worker MCP/);
      assert.match(routing, /host.*tool/);
      assert.doesNotMatch(routing, /bypassPermissions/);
    } else {
      assert.match(result.stdout, /aunx cli-run codex --audit/);
      assert.doesNotMatch(result.stdout, /connected Claude worker MCP/);
    }
  }
});

test('aunx route with no manifest prints the role, agent and install notice', t => {
  const cwd = temp(t);
  const result = run(['route', 'rename this file'], cwd);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'Suggestion: bulk | tier: cheap model | effort: low\nAgent: bulk-worker\nApply a repeatable mechanical change. Confirm against your ROUTING.md.\nNo install found; run the installer or pass --dir to see who your stack assigns.\n');
});

test('aunx cli-run help prints usage to stdout and exits successfully', t => {
  const cwd = temp(t);
  for (const flag of ['--help', '-h']) {
    const result = run(['cli-run', flag], cwd);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /usage: cli-run.*grok.*codex/);
    assert.equal(result.stderr, '');
  }
});

test('aunx unknown subcommands list the supported commands', t => {
  const result = run(['bogus'], temp(t));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /unknown aunx subcommand: bogus/);
  assert.match(result.stderr, /Available subcommands: install, cli-run, route-metrics, brief, context, checks, route/);
  assert.doesNotMatch(result.stderr, /model-orchestrator: unexpected argument/);
});

test('aunx doctor reads installed lane data without executing the installed runner', t => {
  const cwd = temp(t);
  const dir = join(cwd, 'ai-orchestrator');
  mkdirSync(join(dir, 'bin'), { recursive: true });
  writeFileSync(join(dir, 'bin', 'cli-run.mjs'), 'console.log("PLANTED_RUNNER"); process.exit(66);');
  writeFileSync(join(dir, 'bin', 'lanes.json'), JSON.stringify({ enabled: ['codex'] }));
  for (const flags of [[], ['--dir', dir]]) {
    const result = run(['cli-run', ...flags, '--doctor'], cwd, { env: noBinaries(cwd) });
    assert.equal(result.status, 10, result.stderr);
    assert.match(result.stdout, /doctor: 1 enabled lane\(s\): codex/);
    assert.match(result.stdout, /codex\s+enabled\s+binary MISSING/);
    assert.doesNotMatch(result.stdout, /PLANTED_RUNNER|6 enabled/);
  }
});

test('aunx doctor names --dir when no default install is present', t => {
  const cwd = temp(t);
  const result = run(['cli-run', '--doctor'], cwd, { env: noBinaries(cwd) });
  assert.equal(result.status, 10);
  assert.match(result.stderr, /no installed lanes.json found; pass --dir PATH/);
});

test('aunx manifest reader refuses malformed, oversized, non-regular and symlink files', t => {
  const cwd = temp(t);
  const dir = join(cwd, 'ai-orchestrator');
  mkdirSync(dir);
  const path = join(dir, 'MANIFEST.json');
  const read = () => aunx.readManifestRoles({ cwd });
  for (const text of ['{', 'null', '[]', '{"roles":[]}', '{"roles":{"review":null}}', ' '.repeat(1024 * 1024 + 1)]) {
    writeFileSync(path, text);
    assert.equal(read(), null);
    const result = run(['route', 'review this diff'], cwd);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /No install found/);
  }
  rmSync(path);
  mkdirSync(path);
  assert.equal(read(), null);
  rmSync(path, { recursive: true });
  const target = join(cwd, 'target.json');
  writeFileSync(target, JSON.stringify({ roles: { review: { ai: 'codex', via: 'cli-run' } } }));
  symlinkSync(target, path, 'file');
  assert.equal(read(), null);
});

test('aunx route shows unassigned review as a self-check rather than an independent lane', t => {
  const cwd = temp(t);
  writeFileSync(join(cwd, 'MANIFEST.json'), JSON.stringify({ roles: {
    review: { ai: null, via: 'none', reason: 'No different model family is selected. Use a fresh-context self-check.' }
  } }));
  const result = run(['route', 'review this diff'], cwd);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Your stack: none selected.*self-check/);
  assert.doesNotMatch(result.stdout, /Your stack:.*code-reviewer/);
});

test('aunx checks run executes all checks and returns 1 on any failure', t => {
  const cwd = temp(t);
  const file = join(cwd, 'checks.json');
  writeFileSync(file, JSON.stringify({ version: 1, checks: [
    { id: 'passes', command: ['node', '-e', 'process.exit(0)'] },
    { id: 'fails', command: ['node', '-e', 'process.exit(7)'] },
    { id: 'after', command: ['node', '-e', 'console.log("ran after failure")'] }
  ] }));
  const r = run(['checks', 'run', file], cwd);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /PASS passes: exit 0/);
  assert.match(r.stdout, /FAIL fails: exit 7/);
  assert.match(r.stdout, /ran after failure/);
});

test('aunx checks resolves cwd from the checks file and supports explicit shell commands', t => {
  const cwd = temp(t);
  mkdirSync(join(cwd, 'checks'));
  writeFileSync(join(cwd, 'marker'), 'present');
  writeFileSync(join(cwd, 'checks', 'pass.json'), JSON.stringify({ version: 1, checks: [
    { id: 'relative', cwd: '..', command: ['node', '-e', 'require("node:fs").accessSync("marker")'] },
    { id: 'shell', command: 'echo local-check' }
  ] }));
  assert.equal(run(['checks', 'run', 'checks/pass.json'], cwd).status, 0);
});

test('aunx checks rejects empty/malformed input before executing any command', t => {
  const cwd = temp(t);
  const file = join(cwd, 'invalid.json');
  for (const config of [
    { version: 1, checks: [] },
    { version: 1, checks: [{ id: 'first', command: ['node', '-e', 'console.log("MUST_NOT_RUN")'] }, { id: 'broken', command: [] }] },
    { version: 1, checks: [{ id: 'duplicate', command: 'echo x' }, { id: 'duplicate', command: 'echo y' }] }
  ]) {
    writeFileSync(file, JSON.stringify(config));
    const r = run(['checks', 'run', file], cwd);
    assert.equal(r.status, 2);
    assert.doesNotMatch(r.stdout, /MUST_NOT_RUN/);
  }
});

test('aunx checks treats missing programs, timeout and manual evidence as failures', t => {
  const cwd = temp(t);
  writeFileSync(join(cwd, 'checks.json'), JSON.stringify({ version: 1, checks: [
    { id: 'missing', command: ['aunx-nonexistent-fixture-program'] },
    { id: 'timeout', timeoutMs: 50, command: ['node', '-e', 'setInterval(() => {}, 1000)'] },
    { id: 'manual', manual: true }
  ] }));
  const r = run(['checks', 'run', 'checks.json'], cwd);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL missing: ENOENT/);
  assert.match(r.stdout, /FAIL timeout: ETIMEDOUT/);
  assert.match(r.stdout, /FAIL manual: manual check is UNVERIFIED/);
});

test('aunx route-metrics passes --summary through without writing a hook event', t => {
  const cwd = temp(t);
  const r = run(['route-metrics', '--summary'], cwd, { env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /route-metrics: no data yet/);
});
