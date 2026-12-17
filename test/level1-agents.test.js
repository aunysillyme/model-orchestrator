import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { level1Agents } from '../src/level1-agents.js';
import { TEMPLATES } from '../src/install/shared.js';

const jobs = {
  deep: ['deep-planner'],
  standard: ['builder', 'code-reviewer', 'finding-verifier', 'live-researcher'],
  fast: ['bulk-worker', 'done-verifier', 'reader']
};

test('Level 1 renders just the eight native project roles for each supported harness', () => {
  for (const [harness, root, ext] of [['claude-code', '.claude', 'md'], ['agy', '.agents', 'md'], ['codex', '.codex', 'toml']]) {
    const files = level1Agents(harness);
    assert.deepEqual(files.map(f => f.id).sort(), Object.values(jobs).flat().sort());
    for (const file of files) {
      assert.ok(jobs[file.tier].includes(file.id));
      assert.equal(file.path, root + '/agents/' + file.id + '.' + ext);
      assert.equal(file.model, undefined);
      assert.doesNotMatch(file.content, /^model[: ]|\{\{/m);
    }
  }
  for (const id of ['hermes', 'grok', 'unknown', '../codex', 'constructor']) assert.deepEqual(level1Agents(id), []);
});

test('Codex inherits permissions and includes only approved model and effort fields', () => {
  const pins = { deep: { model: 'fixture-large', effort: 'xhigh' }, fast: { model: 'fixture-small', extra: 'ignored' }, standard: {} };
  for (const file of level1Agents('codex', pins)) {
    const { content, id, tier } = file;
    assert.ok(content.includes('name = "' + id + '"\n'));
    assert.match(content, /^description = "[^"\n]+"$/m);
    assert.match(content, /^developer_instructions = """\n[^"]+"""\n$/m);
    assert.doesNotMatch(content, /sandbox_mode|approval_policy|model_provider|mcp_servers|ignored/);
    const keys = [...content.matchAll(/^([a-z_]+) = /gm)].map(match => match[1]);
    const expected = ['name', 'description', 'developer_instructions'];
    if (pins[tier].model) expected.push('model');
    if (pins[tier].effort) expected.push('model_reasoning_effort');
    assert.deepEqual(keys.sort(), expected.sort());
    assert.equal(file.model, pins[tier].model);
    assert.equal(file.effort, pins[tier].effort);
    if (file.model) assert.ok(content.includes('model = "' + file.model + '"\n'));
    if (file.effort) assert.ok(content.includes('model_reasoning_effort = "' + file.effort + '"\n'));
    if (!['builder', 'bulk-worker'].includes(id)) assert.match(content, /read-only/);
  }
});

test('Claude Code keeps existing defaults until a model is chosen and respects explicit effort', () => {
  const pins = { deep: { model: 'opus', effort: 'high' }, fast: { model: 'fixture-small' } };
  for (const file of level1Agents('claude-code', pins)) {
    const { id, tier, content } = file;
    const original = readFileSync(join(TEMPLATES, 'agents', 'claude-code', id + '.md'), 'utf8');
    assert.equal(content.match(/^tools: .*$/m)[0], original.match(/^tools: .*$/m)[0]);
    if (tier === 'standard') {
      assert.equal(content, original);
      continue;
    }
    assert.equal(content.match(/^model: (.+)$/m)[1], pins[tier].model);
    assert.equal(content.match(/^effort: (.+)$/m)?.[1], pins[tier].effort);
    assert.doesNotMatch(content, /To pin one/);
  }
});

test('Antigravity never enables auto-execution and keeps session models out of worker definitions', () => {
  const pins = { fast: { model: 'flash' }, deep: { model: 'pro' } };
  for (const file of level1Agents('agy', pins)) {
    const { content, tier } = file;
    assert.match(content, /^commandExecutionPolicy: off$/m);
    assert.doesNotMatch(content, /^effort:|commandExecutionPolicy: auto|runs the required checks|both map to/m);
    assert.equal(content.match(/^model: (.+)$/m)?.[1], pins[tier]?.model);
    if (file.id === 'builder') assert.match(content, /owner for approval/);
  }
  assert.ok(level1Agents('agy', { standard: { model: 'inherit' } }).some(f => /^model: inherit$/m.test(f.content)));
  assert.throws(() => level1Agents('agy', { fast: { model: 'fixture-session-slug' } }), /Antigravity/);
  assert.throws(() => level1Agents('agy', { fast: { model: 'flash', effort: 'low' } }), /effort/);
});

test('native model fields reject extra configuration, malformed identifiers and unknown effort levels', () => {
  for (const harness of ['claude-code', 'codex']) {
    for (const model of [null, '', 'a\npermissions: yes', 'foo"\nname = "extra', '../bad', '--flag', 'a'.repeat(129)]) {
      assert.throws(() => level1Agents(harness, { deep: { model } }), /model ID/);
    }
    for (const effort of ['low\ntools: Bash', 'invalid', 3]) {
      assert.throws(() => level1Agents(harness, { fast: { model: 'ok', effort } }), /effort/);
    }
  }
});
