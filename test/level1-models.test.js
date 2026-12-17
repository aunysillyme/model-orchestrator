import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { resolveLevel1Models as resolve } from '../src/level1-models.js';

function rosterFile(t, content) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'level1-roster-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'roster');
  writeFileSync(path, typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content));
  return path;
}

const inherit = { fast: {}, standard: {}, deep: {} };

test('Level 1 has no confirmed models by default and does not infer coverage from a roster', t => {
  for (const harness of ['claude-code', 'codex', 'agy', 'hermes', 'grok']) {
    const result = resolve(harness);
    assert.deepEqual(result.models, []);
    assert.deepEqual(result.assignments, inherit);
    assert.match(result.warnings.join(' '), /coverage/);
  }
  const roster = rosterFile(t, { harness: 'claude-code', models: [{ id: 'opus', access: 'included' }, { id: 'haiku', access: 'metered' }] });
  const result = resolve('claude-code', { roster });
  assert.deepEqual(result.models.map(row => row.access), ['unknown', 'metered']);
  assert.deepEqual(result.assignments, inherit);
  assert.throws(() => resolve('claude-code', { roster, included: 'haiku' }), /metered/);
  assert.throws(() => resolve('codex', { roster }), /harness/);
  assert.throws(() => resolve('other'), /harness/);
});

test('Codex debug rows keep only visible IDs and supported efforts, with no source or profile text', t => {
  const roster = rosterFile(t, { models: [
    { slug: 'coding-v1', visibility: 'list', default_reasoning_level: 'medium',
      supported_reasoning_levels: [{ effort: 'high', description: 'private text' }, { effort: 'low' }, { effort: 'medium' }],
      base_instructions: 'private instructions' },
    { slug: 'hidden', visibility: 'hide' },
    { slug: 'extra', visibility: 'list', supported_reasoning_levels: [{ effort: 'xhigh' }] }
  ] });
  const result = resolve('codex', { roster, included: 'coding-v1', metered: 'extra' });
  assert.deepEqual(result.models, [
    { id: 'coding-v1', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium', access: 'included' },
    { id: 'extra', efforts: ['xhigh'], access: 'metered' }
  ]);
  assert.deepEqual(result.assignments, {
    fast: { model: 'coding-v1', effort: 'low' }, standard: { model: 'coding-v1', effort: 'medium' }, deep: { model: 'coding-v1', effort: 'high' }
  });
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.ok(!JSON.stringify(result).includes(roster));
  for (const included of ['hidden', 'absent']) assert.throws(() => resolve('codex', { roster, included }), /missing or hidden/);
});

test('App Server model/list honors available efforts, filters hidden rows and uses the invocation ID', t => {
  const row = (model, levels, isDefault = false) => ({
    id: 'display-' + model, model, isDefault, hidden: false, supportedReasoningEfforts: levels.map(reasoningEffort => ({ reasoningEffort }))
  });
  const data = [row('base', ['medium', 'high'], true), row('small', ['low', 'medium']), row('planner', ['high', 'xhigh']),
    { ...row('excluded', ['minimal', 'max']), hidden: true }];
  const roster = rosterFile(t, { result: { data, nextCursor: null } });
  const result = resolve('codex', { roster, included: 'small,planner,base' });
  assert.deepEqual(result.assignments, {
    fast: { model: 'small', effort: 'low' }, standard: { model: 'base', effort: 'medium' }, deep: { model: 'planner', effort: 'xhigh' }
  });
  assert.equal(result.models.length, 3);
  assert.throws(() => resolve('codex', { roster: rosterFile(t, { data, nextCursor: 'more' }) }), /all pages/);
  assert.deepEqual(resolve('codex', { roster: rosterFile(t, { data }), included: 'base' }).assignments.deep, { model: 'base', effort: 'high' });
});

test('Codex honors explicit tiers and leaves ambiguous and unsupported models unpinned', t => {
  const a = { id: 'a', efforts: ['medium'] }, b = { id: 'b', efforts: ['medium'] };
  const withRows = models => resolve('codex', { roster: rosterFile(t, { harness: 'codex', models }), included: 'a,b' });
  assert.deepEqual(withRows([a, b]).assignments, inherit);
  assert.match(withRows([b, a]).warnings.join(' '), /Ambiguous/);
  assert.deepEqual(withRows([{ ...a, tier: 'deep' }, { ...b, tier: 'fast' }]).assignments, {
    fast: { model: 'b', effort: 'medium' }, standard: {}, deep: { model: 'a', effort: 'medium' }
  });
  const missing = resolve('codex', { included: 'only' });
  assert.deepEqual(missing.assignments, inherit);
  assert.match(missing.warnings.join(' '), /supported effort/);
});

test('Claude only accepts covered catalog aliases, with no guesses for effort', t => {
  const roster = rosterFile(t, { harness: 'claude-code', models: [
    { id: 'haiku', efforts: ['medium', 'low'] }, { id: 'sonnet' }, { id: 'opus', efforts: ['high', 'xhigh'] }
  ] });
  assert.deepEqual(resolve('claude-code', { roster, included: 'haiku,sonnet,opus' }).assignments, {
    fast: { model: 'haiku', effort: 'low' }, standard: { model: 'sonnet' }, deep: { model: 'opus', effort: 'xhigh' }
  });
  assert.deepEqual(resolve('claude-code', { included: 'sonnet', metered: 'opus' }).assignments, { ...inherit, standard: { model: 'sonnet' } });
  assert.throws(() => resolve('claude-code', { included: 'unknown' }), /alias/);
  assert.throws(() => resolve('claude-code', { included: 'constructor' }), /alias/);
});

test('Antigravity session slugs never become worker aliases or include raw display text', t => {
  const roster = rosterFile(t, 'session-pro-preview\tDisplay Pro\r\nsession-flash\tDisplay Flash\r\n');
  const listed = resolve('agy', { roster, included: 'session-pro-preview,session-flash' });
  assert.deepEqual(listed.assignments, inherit);
  assert.ok(!JSON.stringify(listed).includes('Display'));
  assert.deepEqual(resolve('agy', { roster, included: 'flash,pro' }).assignments,
    { fast: { model: 'flash' }, standard: {}, deep: { model: 'pro' } });
  assert.throws(() => resolve('agy', { roster: rosterFile(t, 'invalid row') }), /tab/);
});

test('Hermes keeps a single existing worker advisory and Grok retains manual routing', () => {
  const result = resolve('hermes', { included: 'worker' });
  assert.deepEqual(result.assignments, { ...inherit, fast: { model: 'worker' } });
  assert.match(result.warnings.join(' '), /advisory/);
  assert.throws(() => resolve('hermes', { included: 'first,second' }), /one existing/);
  assert.deepEqual(resolve('grok', { included: 'active' }).assignments, inherit);
});

test('invalid IDs, contradictory access, duplicate entries and unexpected metadata cannot supply model pins', t => {
  for (const included of ['bad value', '-flag', '../path', 'a..b', 'a,b,', 'a,a', 'a"b', 'a\nb', 'a'.repeat(129)]) {
    assert.throws(() => resolve('codex', { included }), /model ID|distinct/);
  }
  assert.throws(() => resolve('codex', { included: 'a', metered: 'a' }), /both/);
  for (const models of [[{ id: 'a', efforts: ['garbled'] }], [{ id: 'a', tier: 'unknown' }], [{ id: 'a' }, { id: 'a' }], [null]]) {
    const roster = rosterFile(t, { harness: 'codex', models });
    assert.throws(() => resolve('codex', { roster, included: 'a' }), /roster/);
  }
  const path = rosterFile(t, '{invalid private content');
  assert.throws(() => resolve('codex', { roster: path }), error => /invalid JSON/.test(error.message) && !error.message.includes('private'));
});

test('Level 1 roster import uses bounded UTF-8 regular files', t => {
  const roster = rosterFile(t, Buffer.from([0xff]));
  assert.throws(() => resolve('codex', { roster }), /UTF-8/);
  assert.throws(() => resolve('codex', { roster: join(roster, '..') }), /regular file/);
  assert.throws(() => resolve('codex', { roster: rosterFile(t, Buffer.alloc(4 * 1024 * 1024 + 1)) }), /byte limit/);
  if (process.platform !== 'win32') {
    symlinkSync(roster, roster + '.link');
    assert.throws(() => resolve('codex', { roster: roster + '.link' }), /symlink/);
  }
});

test('noninteractive pipes use the same filtered and bounded parser', () => {
  const program = `
    import { resolveLevel1Models } from './src/level1-models.js';
    import { readRosterPipe } from './src/level1-roster.js';
    console.log(JSON.stringify(resolveLevel1Models('codex', { roster: await readRosterPipe(), included: 'current', metered: null })));
  `;
  const pipe = input => spawnSync(process.execPath, ['--input-type=module', '-e', program], { input, encoding: 'utf8', timeout: 5000 });
  const result = pipe(JSON.stringify({ models: [{ slug: 'current', supported_reasoning_levels: [{ effort: 'low' }],
    base_instructions: 'omitted'.repeat(30000) }] }));
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes('omitted'));
  assert.deepEqual(JSON.parse(result.stdout).assignments.fast, { model: 'current', effort: 'low' });
  const malformed = pipe('{private message');
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /invalid JSON/);
  assert.ok(!malformed.stderr.includes('private message'));
  const over = pipe(Buffer.alloc(4 * 1024 * 1024 + 1));
  assert.notEqual(over.status, 0);
  assert.match(over.stderr, /byte limit/);
});
