import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inferSetup } from '../bin/cli.js';
import { byId } from '../src/catalog.js';
import { planFiles, readManifest, writeFiles } from '../src/install.js';
import { assignRoles } from '../src/roles.js';

const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const read = file => readFileSync(file, 'utf8');
const pin = 'example/family/model-a';
const selected = [byId.opencode];

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'oc-install-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, 'project');
  const home = join(root, 'home');
  const dir = join(project, 'custom rules');
  const config = join(dir, 'bin/lanes.json');
  mkdirSync(project);
  mkdirSync(home);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(path|home|userprofile|node_options)$/i.test(key)));
  Object.assign(env, { PATH: home, HOME: home, USERPROFILE: home });
  const run = (args, input = '', status = 0, target = project) => {
    const r = spawnSync(process.execPath, [cli, '--dir', dir, '--project', target, ...args],
      { cwd: root, input, env, encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, status, r.stdout + r.stderr);
    return r.stdout + r.stderr;
  };
  const lanes = () => JSON.parse(read(config));
  const refresh = (options = {}) => {
    const opts = { dir, project, level: 2, primary: byId.opencode, selected, prevManifest: readManifest(dir), ...options };
    return writeFiles(planFiles(opts), opts);
  };
  return { root, project, home, dir, config, run, lanes, refresh };
}

test('OpenCode is visible during detection but requires an explicit Level 2 or 3 selection', t => {
  const detect = bin => ['opencode', 'codex'].includes(bin) ? '/example/' + bin : null;
  const result = inferSetup({ detect });
  assert.ok(result.detected.has('opencode'));
  assert.deepEqual(result.selected, [byId.codex]);
  assert.equal(inferSetup({ selected, detect }).level, 2);
  const { run, dir, project, home, root, lanes } = fixture(t);
  const win = process.platform === 'win32';
  writeFileSync(join(home, win ? 'opencode.cmd' : 'opencode'), win ? '@echo called>called\r\n' : '#!/bin/sh\necho called > called\n', { mode: 0o755 });
  assert.match(run(['--yes', '--ais', 'opencode', '--level', '1'], '', 2), /opencode needs level 2/);
  assert.ok(!existsSync(dir));
  const output = run([], 'opencode\ny\n');
  assert.match(output, /OpenCode requires an explicit selection/);
  assert.match(output, /activation manual/);
  assert.ok(!existsSync(join(root, 'called')));
  assert.ok(!existsSync(join(project, 'AGENTS.md')));
  assert.ok(existsSync(join(dir, 'AGENTS.snippet.md')));
  assert.deepEqual(lanes().enabled, ['opencode']);
  assert.deepEqual(lanes().defaults, {});
  assert.match(lanes().defaultsNote, /defaults\.opencode\.model/);
  assert.deepEqual(readManifest(dir).tools, []);
  assert.match(read(join(dir, 'README.md')), /opencode models \| aunx opencode/);
  assert.ok(read(join(dir, 'README.md')).includes("aunx cli-run --dir 'custom rules' opencode --model '<provider>/<model-id>'"));
  assert.match(read(join(dir, 'CLI-RUN.md')), /aunx opencode --discover/);
});

test('switching main agents leaves OpenCode rules manual unless the user opts in', t => {
  const { project, dir, run } = fixture(t);
  const path = join(project, 'AGENTS.md');
  writeFileSync(path, 'Existing project rules\n');
  const output = run(['--ais', 'codex,opencode', '--primary', 'codex'], 'e\n3\n2\ny\n');
  assert.equal(readManifest(dir).primary, 'opencode');
  assert.match(output, /activation automatic[\s\S]*activation manual/);
  assert.equal(read(path), 'Existing project rules\n');
  run(['--ais', 'codex,opencode', '--primary', 'codex', '--no-apply'], 'e\n8\ne\n3\n2\ny\n');
  assert.equal(read(path), 'Existing project rules\n');
  run(['--ais', 'opencode'], 'e\n8\ny\n');
  assert.match(read(path), /^Existing project rules[\s\S]*<!-- model-orchestrator:start -->/);
});

test('explicit OpenCode activation merges only project rules and leaves existing settings alone', t => {
  const { project, run } = fixture(t);
  const settings = join(project, 'opencode.json');
  writeFileSync(settings, '{}\n');
  const args = ['--yes', '--level', '2', '--ais', 'opencode', '--tools', 'context7', '--apply-snippets'];
  run(args);
  run(args);
  const rules = read(join(project, 'AGENTS.md'));
  assert.equal(rules.split('<!-- model-orchestrator:start -->').length, 2);
  assert.ok(rules.includes('custom rules/ROUTING.md'));
  assert.equal(read(settings), '{}\n');
  for (const file of ['.opencode', '.mcp.json', '.claude', '.agents']) assert.ok(!existsSync(join(project, file)), file);
});

test('OpenCode project activation never writes global instructions', t => {
  const { home, run, dir } = fixture(t);
  for (const target of [home, join(home, '.opencode'), join(home, '.config/opencode')]) {
    const output = run(['--yes', '--level', '2', '--ais', 'opencode', '--apply-snippets'], '', 2, target);
    assert.match(output, /global agent configuration/);
    assert.ok(!existsSync(join(target, 'AGENTS.md')));
    assert.ok(!existsSync(dir));
  }
});

test('an OpenCode worker is provider-dependent and never qualifies as private or independent by name', t => {
  const { run, dir, lanes } = fixture(t);
  run(['--yes', '--level', '3', '--ais', 'chatgpt-app,opencode', '--primary', 'chatgpt-app']);
  const roles = readManifest(dir).roles;
  assert.equal(roles.bulk.ai, 'opencode');
  assert.equal(roles.bulk.via, 'cli-run');
  assert.match(roles.bulk.why, /provider-dependent/);
  assert.equal(roles.private.ai, null);
  assert.equal(roles.review.ai, null);
  assert.deepEqual(lanes().enabled, ['opencode']);
  assert.doesNotMatch(read(join(dir, 'CLI-RUN.md')), /AGENTS\.snippet\.md/);
  assert.match(read(join(dir, 'vm/jobs/weekly-audit.sh')), /AUDIT_LANE="none"/);
  assert.equal(assignRoles({ selected: [...selected, byId.codex], primary: byId.opencode }).roles.review.ai, null);
});

test('refresh keeps a valid user pin only in the same managed project and records the actual lane hash', t => {
  const { root, config, refresh, dir, lanes } = fixture(t);
  refresh();
  const pinned = { ...lanes(), defaults: { opencode: { model: pin } } };
  writeFileSync(config, JSON.stringify(pinned));
  const before = read(config);
  refresh({ dry: true });
  assert.equal(read(config), before);
  refresh();
  assert.deepEqual(lanes().defaults, pinned.defaults);
  const manifest = readManifest(dir);
  assert.equal(manifest.files['bin/lanes.json'], createHash('sha256').update(read(config)).digest('hex'));
  assert.ok(!JSON.stringify(manifest).includes(pin));
  refresh({ project: join(root, 'another-project') });
  assert.deepEqual(lanes().defaults, {});
});

test('disabled, stale and invalid OpenCode pins do not migrate into a refreshed route', t => {
  const { config, refresh, lanes, dir } = fixture(t);
  refresh();
  const pinned = { ...lanes(), defaults: { opencode: { model: pin } } };
  for (const [data, options] of [
    [{ ...pinned, enabled: [] }, {}],
    [{ ...pinned, defaults: { opencode: { model: 'missing-provider' } } }, {}],
    [pinned, { force: true }],
    [pinned, { prevManifest: { ...readManifest(dir), generator: 'unrelated' } }],
    [pinned, { prevManifest: null }]
  ]) {
    writeFileSync(config, JSON.stringify(data));
    refresh(options);
    assert.deepEqual(lanes().defaults, {});
  }
  writeFileSync(config, JSON.stringify(pinned));
  writeFileSync(join(dir, 'bin/cli-run.mjs'), "export const LANES = ['codex'];\n");
  assert.deepEqual(refresh().lanesWithheld, ['opencode']);
  assert.deepEqual(lanes().enabled, []);
  assert.deepEqual(lanes().defaults, {});
});
