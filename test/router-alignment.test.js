import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planSnippetApplication } from '../src/apply-snippets.js';
import { byId } from '../src/catalog.js';
import { planFiles, routeGateTable } from '../src/install.js';
import { resolveModels, validateSnapshot } from '../src/models.js';

const aunx = fileURLToPath(new URL('../bin/aunx.js', import.meta.url));
const lineup = {
  opus: { id: 'claude-opus-5-5', price_in: 4, price_out: 20 },
  sonnet: { id: 'claude-sonnet-5-5', price_in: 2, price_out: 10 },
  haiku: { id: 'claude-haiku-5-5', price_in: 0.1, price_out: 0.5 }
};

function setup(t, ids = ['claude-code']) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'orch-route-')));
  t.after(() => rmSync(project, { recursive: true, force: true, maxRetries: 5 }));
  const dir = join(project, 'custom rules');
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const selected = ids.map(id => byId[id]);
  const primary = selected[0];
  const files = planFiles({ level: 2, selected, primary, project, dir });
  const get = rel => files.find(file => file.rel === rel).content;
  const save = (rel, value) => writeFileSync(join(dir, rel), JSON.stringify(value));
  const manifest = JSON.parse(get('MANIFEST.json'));
  save('MANIFEST.json', manifest);
  for (const rel of ['classes.json', join('bin', 'lanes.json')]) writeFileSync(join(dir, rel), get(rel));
  // Both vendors appear installed. No project runner or vendor should execute.
  writeFileSync(join(bin, 'cli-run.mjs'), 'throw new Error("project runner executed");');
  for (const lane of ['claude', 'codex']) {
    const filename = process.platform === 'win32' ? lane + '.cmd' : lane;
    writeFileSync(join(bin, filename), 'exit 99\n', { mode: 0o755 });
  }
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^(path|home|userprofile)$/i.test(key)) delete env[key];
  const route = (...args) => spawnSync(process.execPath, [aunx, 'route', '--dir', dir, ...args], {
    encoding: 'utf8', timeout: 15000, cwd: project, env: { ...env, PATH: bin, HOME: project, USERPROFILE: project }
  });
  const activated = () => planSnippetApplication({ primary, project, files }).find(file => file.rel === 'CLAUDE.md').content.toString();
  return { route, save, manifest, selected, activated, get, lanes: join(bin, 'lanes.json') };
}

test('classes honor the selected runner even when a higher preference is installed', t => {
  const { route, lanes } = setup(t);
  const run = () => route('--class', 'frontier', '--write', '--json');
  const selected = run();
  assert.equal(selected.status, 0, selected.stderr);
  const result = JSON.parse(selected.stdout);
  assert.equal(result.lane, 'claude');
  assert.deepEqual(result.skipped[0], { lane: 'codex', reason: 'disabled in bin/lanes.json' });
  for (const [value, reason] of [['{"enabled":[]}', /disabled/], ['{"enabled":["codex"],"defaults":false}', /malformed/]]) {
    writeFileSync(lanes, value);
    const blocked = run();
    assert.equal(blocked.status, 13, blocked.stderr);
    const body = JSON.parse(blocked.stdout);
    assert.equal(body.lane, null);
    assert.match(body.skipped[0].reason, reason);
  }
  rmSync(lanes);
  assert.equal(JSON.parse(run().stdout).lane, 'codex', 'standalone classes retain the runner default');
});

test('class routes label stale snapshot pins without silently changing them', t => {
  const { route, save, manifest } = setup(t);
  const read = () => route('--class', 'frontier', '--json');
  assert.equal(JSON.parse(read().stdout).snapshotStatus, 'absent');
  const models = resolveModels(lineup);
  save('MANIFEST.json', { ...manifest, models });
  const fresh = read();
  assert.equal(JSON.parse(fresh.stdout).snapshotStatus, 'fresh');
  assert.equal(fresh.stderr, '');
  models.as_of = new Date(Date.now() - 73 * 3600000).toISOString();
  save('MANIFEST.json', { ...manifest, models });
  const stale = read();
  assert.equal(stale.status, 0, stale.stderr);
  assert.equal(JSON.parse(stale.stdout).snapshotStatus, 'stale');
  assert.equal(JSON.parse(stale.stdout).model, lineup.opus.id);
  assert.match(stale.stderr, /stale model snapshot.*72 hours/);
  assert.match(route('--class', 'frontier').stderr, /stale model snapshot/);
  models.as_of = 'invalid';
  save('MANIFEST.json', { ...manifest, models });
  const unavailable = JSON.parse(read().stdout);
  assert.equal(unavailable.snapshotStatus, 'unavailable');
  assert.equal(unavailable.model, 'opus');
});

test('the local verification role distinguishes findings from completion in suggestions and the route gate', t => {
  const { route, selected, activated, get } = setup(t);
  const done = route('check the definition of done');
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /Agent: done-verifier\nYour stack: .*done-verifier/);
  assert.doesNotMatch(done.stdout, /finding-verifier/);
  assert.match(route('verify the findings').stdout, /Agent: finding-verifier\nYour stack: .*finding-verifier/);
  assert.match(routeGateTable(selected), /finding-verifier.*done-verifier/);
  assert.match(get('README.md'), /Reproduce a finding.*finding-verifier.*done-verifier/);
  assert.match(activated(), /Code review -> code-reviewer.*self-check/);
});

test('Claude activation and task suggestions both use the assigned external reviewer and verifier', t => {
  const { route, activated, manifest } = setup(t, ['claude-code', 'codex']);
  const block = activated();
  for (const [task, label, role] of [
    ['review this diff', 'Code review', 'review'],
    ['verify the findings', 'Review findings', 'verify'],
    ['check the definition of done', 'Definition-of-done check', 'verify']
  ]) {
    const { command } = manifest.roles[role];
    assert.equal(command, 'cli-run codex --audit');
    assert.ok(block.includes(label + ' -> `' + command + '`'), label);
    const result = route(task);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Agent: codex\nYour stack: .*aunx cli-run codex --audit/);
    assert.doesNotMatch(result.stdout, /code-reviewer|finding-verifier|done-verifier/);
  }
});

test('unrouted family acknowledgement applies only while its exact ID is present', () => {
  const first = { ...lineup, fable: { id: 'claude-fable-5-1', price_in: 10, price_out: 50 } };
  const approved = resolveModels(first, {}, null, { approveFamilies: ['fable=claude-fable-5-1'] });
  validateSnapshot(resolveModels(first, {}, approved));
  const next = { ...lineup, fable: { id: 'claude-fable-5-2', price_in: 8, price_out: 40 } };
  const blocked = resolveModels(next, {}, approved);
  assert.deepEqual(blocked.escalations, [{ code: 'NEW_FAMILY', family: 'fable', model_id: next.fable.id }]);
  assert.deepEqual(blocked.known_unrouted_families, []);
  assert.throws(() => validateSnapshot(resolveModels(next, {}, blocked)), /escalation/);
  validateSnapshot(resolveModels(next, {}, blocked, { approveFamilies: ['fable=claude-fable-5-2'] }));
  const removed = resolveModels(lineup, {}, approved);
  assert.throws(() => validateSnapshot(resolveModels(first, {}, removed)), /escalation/);
});
