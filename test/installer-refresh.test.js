import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { byId, providerById } from '../src/catalog.js';
import { resolveModels } from '../src/models.js';

const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const read = path => readFileSync(path, 'utf8');
const manifest = dir => JSON.parse(read(join(dir, 'MANIFEST.json')));

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'mo-reconfigure-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  mkdirSync(home);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|home|userprofile|node_options)$/i.test(k)));
  Object.assign(env, { PATH: home, HOME: home, USERPROFILE: home });
  const run = (args, input, status = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, input, env, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  return { root, run };
}

function pinned(t) {
  const { root, run } = fixture(t);
  const file = join(root, 'snapshot.json');
  const snapshot = resolveModels({
    opus: { id: 'claude-opus-5-5', price_in: 4, price_out: 20 },
    sonnet: { id: 'claude-sonnet-5-5', price_in: 2, price_out: 10 },
    haiku: { id: 'claude-haiku-5-5', price_in: .1, price_out: .5 }
  });
  writeFileSync(file, JSON.stringify(snapshot));
  const project = join(root, 'pinned');
  const dir = join(project, 'rules');
  const args = ['--level', '2', '--ais', 'claude-code,codex', '--primary', 'claude-code', '--no-apply', '--update-docs'];
  const paths = ['--dir', dir, '--project', project];
  run([...args, ...paths, '--yes', '--models', file]);
  const switchTo = (folder, target, extra = [], code = 0) =>
    run([...args, ...extra], 'e\n5\n' + folder + '\n' + target + '\ny\n', code);
  return { root, run, file, project, dir, args, paths, switchTo, snapshot };
}

test('interactive edits take inherited pins only from the destination and honor explicit overrides', t => {
  const { root, file, project, dir, paths, switchTo, snapshot } = pinned(t);
  const other = join(root, 'other');
  const otherDir = join(other, 'rules');
  switchTo(otherDir, other, paths);
  assert.equal(manifest(otherDir).models, undefined);
  const agent = join(other, '.claude/agents/deep-planner.md');
  assert.doesNotMatch(read(agent), /^model:/m);
  assert.match(switchTo(dir, project), /models\s+.*from this installation/);
  assert.deepEqual(manifest(dir).models, snapshot);
  switchTo(otherDir, other, ['--models', file]);
  assert.deepEqual(manifest(otherDir).models, snapshot);
  assert.match(read(agent), /^model: claude-opus-5-5$/m);
  switchTo(dir, project, ['--models', 'none']);
  assert.equal(manifest(dir).models, undefined);
  assert.doesNotMatch(read(join(project, '.claude/agents/deep-planner.md')), /^model:/m);
});

test('switching the main agent drops inherited Claude pins and switching back restores them before confirmation', t => {
  const { run, dir, args, paths, snapshot, file } = pinned(t);
  const explicit = run([...args, ...paths, '--models', file], 'e\n3\n2\n3\n1\ny\n');
  assert.match(explicit, /--models requires Claude Code as the main agent/);
  assert.deepEqual(manifest(dir).models, snapshot);
  const output = run([...args, ...paths], 'e\n3\n2\ne\n3\n1\ny\n');
  assert.match(output, /no snapshot selected[\s\S]*from this installation/);
  assert.deepEqual(manifest(dir).models, snapshot);
  run([...args, ...paths], 'e\n3\n2\ny\n');
  assert.equal(manifest(dir).primary, 'codex');
  assert.equal(manifest(dir).models, undefined);
});

test('moving only the project root leaves inherited pins behind', t => {
  const { dir, root, paths, switchTo } = pinned(t);
  const replacement = join(root, 'replacement');
  switchTo(dir, replacement, paths);
  assert.equal(manifest(dir).models, undefined);
  assert.doesNotMatch(read(join(replacement, '.claude/agents/deep-planner.md')), /^model:/m);
});

test('moving the preview to an installation with expired evidence refuses the write', t => {
  const { dir, project, switchTo } = pinned(t);
  const path = join(dir, 'MANIFEST.json');
  const stale = manifest(dir);
  stale.models.as_of = new Date(Date.now() - 96 * 3600000).toISOString();
  writeFileSync(path, JSON.stringify(stale));
  assert.match(switchTo(dir, project, [], 1), /snapshot timestamp is stale/);
  assert.deepEqual(manifest(dir), stale);
});

test('plain dry run distinguishes edited and managed runtime files without writing', t => {
  const { root, run } = fixture(t);
  const args = ['--yes', '--level', '3', '--ais', 'codex', '--dir', 'rules'];
  const gateway = join(root, 'rules/vm/gateway.config.yaml');
  const compose = join(root, 'rules/vm/docker-compose.yml');
  run([...args, '--apis', 'google,openai']);
  const original = read(compose);
  const edited = read(gateway) + '# custom\n';
  writeFileSync(gateway, edited);
  const preview = run([...args, '--apis', 'google', '--dry-run']);
  assert.match(preview, /would keep vm\/gateway\.config\.yaml \(CONFLICT/);
  assert.match(preview, /would write vm\/docker-compose\.yml/);
  assert.match(preview, /Check gateway\.config\.yaml against docker-compose\.yml/);
  assert.doesNotMatch(preview, /would back up .*docker-compose/);
  assert.equal(read(gateway), edited);
  assert.equal(read(compose), original);
  assert.equal(existsSync(join(root, 'rules/.backups')), false);
  const upgrade = run([...args, '--apis', 'google', '--upgrade-runtime', '--dry']);
  assert.match(upgrade, /would write vm\/gateway\.config\.yaml/);
  assert.doesNotMatch(upgrade, /would keep vm\/gateway|Check gateway/);
});

test('a downgraded or cleared plan loses automatic effort, including in the runner', t => {
  const { root, run } = fixture(t);
  const dir = join(root, 'rules');
  const args = ['--yes', '--level', '2', '--ais', 'codex', '--dir', dir, '--plans'];
  const high = byId.codex.plans.find(p => p.headroom === 'max');
  for (const plan of ['codex=plus', 'none']) {
    run([...args, 'codex=' + high.id, '--effort-auto']);
    assert.deepEqual(manifest(dir).effortAuto, ['codex']);
    run([...args, plan]);
    assert.equal(manifest(dir).effortAuto, undefined);
    assert.deepEqual(JSON.parse(read(join(dir, 'bin/lanes.json'))).defaults, {});
  }
});

test('the catalog and selected gateway preview show current provider guidance', t => {
  const { run } = fixture(t);
  const google = providerById.google;
  const list = run(['--list']);
  for (const [alias, id] of google.lanes) assert.ok(list.includes(alias + ' -> ' + id));
  assert.ok(list.includes(google.modelsExpires) && list.includes(google.pricingSource));
  const preview = apis => run(['--yes', '--level', '3', '--ais', 'codex', '--dir', 'rules', '--apis', apis, '--dry-run']);
  assert.ok(preview('google').includes(google.pricingNote));
  assert.ok(!preview('openai').includes(google.pricingNote));
});

test('the CLI catalog labels Hermes billing', t => {
  const { run } = fixture(t);
  assert.match(run(['--list']), /^hermes[^\n]+\n[^\n]+provider-dependent billing/m);
});

test('repeated command-line selections produce one entry each, in first-seen order', t => {
  const { root, run } = fixture(t);
  const dir = join(root, 'rules');
  run(['--yes', '--level', '3', '--ais', 'codex,claude-code,codex', '--tools', 'context7,context7',
    '--apis', 'google,openai,google', '--dir', dir]);
  const m = manifest(dir);
  assert.deepEqual(m.ais, ['codex', 'claude-code']);
  assert.deepEqual(m.apis, ['google', 'openai']);
  assert.deepEqual(m.tools, ['context7']);
  assert.equal(read(join(dir, 'vm/gateway.config.yaml')).match(/model_name: long-context/g).length, 1);
});

test('doctor and output checks use the chosen rules folder from the project root', t => {
  const { root, run } = fixture(t);
  const args = ['--yes', '--level', '2', '--ais', 'codex'];
  run([...args, '--dir', 'custom rules']);
  const doc = read(join(root, 'custom rules/README.md'));
  assert.ok(doc.includes("aunx cli-run --dir 'custom rules' --doctor"));
  assert.ok(doc.includes("aunx cli-run --dir 'custom rules' <lane>"));
  run(args);
  assert.ok(read(join(root, 'ai-orchestrator/README.md')).includes('aunx cli-run --doctor'));
});
