import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveHermesMap, hermesAdvice } from '../src/level1-hermes.js';
import { readLevel1Roster } from '../src/level1-roster.js';

function fixture(t) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'hermes-map-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'routes.json');
  return data => {
    writeFileSync(path, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
    return path;
  };
}

const routes = [
  { tier: 'fast', alias: 'scan', model: 'brief-v1' },
  { tier: 'standard', alias: 'build', model: 'vendor/code' },
  { tier: 'deep', alias: 'think', model: 'vendor/org/large' }
];
const map = { harness: 'hermes', backend: 'model_map', routes };
const empty = { fast: {}, standard: {}, deep: {} };
const initial = (models = []) => ({ harness: 'hermes', models, warnings: [], assignments: empty });

test('a Hermes map routes by existing option name, retaining exact model IDs without importing profile settings', t => {
  const file = fixture(t);
  const level1 = initial(routes.map(({ model }) => ({ id: model, access: 'included' })));
  const result = resolveHermesMap(file(map), level1);
  assert.deepEqual(result.assignments, {
    fast: { alias: 'scan', model: 'brief-v1' },
    standard: { alias: 'build', model: 'vendor/code' },
    deep: { alias: 'think', model: 'vendor/org/large' }
  });
  assert.deepEqual(level1.assignments, empty);
  assert.deepEqual(level1.warnings, []);
  assert.deepEqual(result.hermes, { backend: 'model_map' });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  const advice = hermesAdvice(result);
  assert.match(advice, /delegate_task/);
  assert.match(advice, /tasks\[\]\.option/);
  for (const { alias, model } of routes) {
    assert.ok(advice.includes('"option":"' + alias + '"'));
    assert.ok(advice.includes(model));
  }
  assert.doesNotMatch(advice, /"model":|"provider":|"profile":/);
  assert.match(advice, /fallback/);
  assert.match(advice, /inline/);
});

test('a single confirmed Hermes option works and no map leaves the original worker alone', t => {
  const file = fixture(t);
  const level1 = initial(readLevel1Roster('hermes', { included: 'brief-v1' }));
  assert.equal(resolveHermesMap(undefined, level1), level1);
  assert.equal(hermesAdvice(level1), '');
  const result = resolveHermesMap(file({ ...map, routes: [routes[0]] }), level1);
  assert.deepEqual(result.assignments, { ...empty, fast: { alias: 'scan', model: 'brief-v1' } });
  assert.match(hermesAdvice(result), /"option":"scan"/);
});

test('an export cannot establish coverage, override a paid choice or substitute a different tier', t => {
  const file = fixture(t);
  const path = file(map);
  const checked = [
    { id: 'brief-v1', access: 'included' },
    { id: 'vendor/code', access: 'metered' },
    { id: 'vendor/org/large', access: 'unknown' }
  ];
  const result = resolveHermesMap(path, initial(checked));
  assert.deepEqual(result.assignments, { ...empty, fast: { alias: 'scan', model: 'brief-v1' } });
  assert.doesNotMatch(hermesAdvice(result), /"build"|"think"|vendor\//);
  for (const models of [[], [{ ...checked[0], tier: 'deep' }], [{ ...checked[0], hidden: true }],
    [{ ...checked[0], metered: true }], [checked[0], checked[0]], [{ id: 'BRIEF-v1', access: 'included' }]]) {
    const blocked = resolveHermesMap(path, initial(models));
    assert.deepEqual(blocked.assignments, empty);
    assert.match(hermesAdvice(blocked), /inline/);
    assert.doesNotMatch(hermesAdvice(blocked), /delegate_task/);
  }
  const roster = Buffer.from(JSON.stringify({ harness: 'hermes', models: [{ id: 'brief-v1', access: 'included' }] }));
  const unconfirmed = resolveHermesMap(path, initial(readLevel1Roster('hermes', { roster })));
  assert.deepEqual(unconfirmed.assignments, empty);
});

test('only a single Hermes model_map with unique tier and option fields is accepted', t => {
  const file = fixture(t);
  const first = routes[0];
  const invalid = [null, [], { ...map, harness: 'codex' }, { ...map, backend: 'profile_routes' }, { ...map, settings: 'private contents' },
    { ...map, routes: [] }, { ...map, routes: {} }, { ...map, routes: [...routes, first] }, { ...map, routes: [null] },
    { ...map, routes: [first, { ...routes[1], alias: first.alias }] }, { ...map, routes: [first, { ...routes[1], tier: first.tier }] },
    '{"harness":"unknown",' + JSON.stringify(map).slice(1), '{"private contents"'];
  for (const change of [{ api_key: 'private contents' }, { base_url: 'private contents' }, { provider: 'private contents' },
    { fallback_providers: [] }, { access: 'included' }, { alias: undefined }, { tier: 'constructor' }, { model: null }]) {
    invalid.push({ ...map, routes: [{ ...first, ...change }] });
  }
  for (const input of invalid) {
    assert.throws(() => resolveHermesMap(file(input), initial()), err => /Hermes map/.test(err.message) && !err.message.includes('private contents'));
  }
  assert.throws(() => resolveHermesMap(file(map), { ...initial(), harness: 'codex' }), /Hermes roster/);
});

test('Hermes option and model fields reject paths, instructions and invalid lengths', t => {
  const file = fixture(t);
  const invalid = ['.','..','a..b','--flag','a"b','a b','a\nb','~','a:b','a\\b','a|b','<item>',123, false, {}, []];
  for (const alias of [...invalid, 'api_key', 'a/b', 'constructor', 'prototype', 'a'.repeat(65)]) {
    assert.throws(() => resolveHermesMap(file({ ...map, routes: [{ ...routes[0], alias }] }), initial()), /alias/);
  }
  for (const model of [...invalid, 'inherit', 'auto', 'vendor/password', 'a/b/c/d','a/b/','/x','a//b','a/../b','a/-x','a'.repeat(129)]) {
    assert.throws(() => resolveHermesMap(file({ ...map, routes: [{ ...routes[0], model }] }), initial()), /model ID/);
  }
});

test('Hermes maps must be bounded regular UTF-8 files, without symlink traversal', t => {
  const file = fixture(t);
  assert.throws(() => resolveHermesMap('-', initial()), /regular JSON file/);
  assert.throws(() => resolveHermesMap(file(Buffer.from([255])), initial()), /UTF-8/);
  assert.throws(() => resolveHermesMap(file(' '.repeat(8193)), initial()), /byte limit/);
  const path = file(map);
  if (process.platform !== 'win32') {
    symlinkSync(path, path + '.link');
    assert.throws(() => resolveHermesMap(path + '.link', initial()), /symlink/);
  }
});
