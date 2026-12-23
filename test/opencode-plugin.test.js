import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../plugins/opencode/index.js';
import { claudeAgentIds } from '../src/install.js';

async function contextHook() {
  const hooks = [];
  await plugin.setup({ session: { async hook(name, callback) { hooks.push({ name, callback }); } } });
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].name, 'context');
  return hooks[0].callback;
}

test('OpenCode v2 adds one advisory text part to each build or plan request', async () => {
  assert.equal(plugin.id, 'model-orchestrator');
  const hook = await contextHook();
  const original = Object.freeze({ type: 'text', text: 'Existing project instructions' });
  for (const agent of ['build', 'plan']) {
    const system = [original];
    const event = Object.freeze({ agent, system });
    await hook(event);
    await hook(event);
    assert.equal(system.length, 2);
    assert.equal(system[0], original);
    assert.equal(system[1].type, 'text');
    const { text } = system[1];
    assert.match(text, /ai-orchestrator\/MANIFEST\.json/);
    assert.match(text, /Level 1.*ORCHESTRATOR\.md/);
    assert.match(text, /Level 2 or 3.*ROUTING\.md/);
    assert.match(text, /Only coordinate when primary is opencode/);
    assert.match(text, /never delegate again/);
    assert.match(text, /provider, model, billing, data scope and permissions/);
    assert.match(text, /plan mode read-only/);
    const roles = [...text.matchAll(/^- ([a-z-]+): .+$/gm)].map(match => match[1]);
    assert.equal(roles.length, 8);
    assert.deepEqual(roles.sort(), claudeAgentIds().sort());
  }
});

test('OpenCode leaves workers, custom agents and unidentified sessions alone', async () => {
  const hook = await contextHook();
  for (const agent of [...claudeAgentIds(), 'general', 'explore', 'custom/build', 'plan-helper', undefined]) {
    const system = Object.freeze([]);
    await hook(Object.freeze({ agent, system }));
    assert.equal(system.length, 0);
  }
});

test('OpenCode entry point stays standalone without runtime imports or external actions', () => {
  const source = readFileSync(new URL('../plugins/opencode/index.js', import.meta.url), 'utf8');
  const external = /\b(?:import|require|process|globalThis|Bun|Deno|fetch|WebSocket|XMLHttpRequest|eval|Function)\b/;
  assert.doesNotMatch(source, external);
  assert.deepEqual(source.match(/\bctx\.\w+\.\w+/g), ['ctx.session.hook']);
  for (const unsafe of ['import "node:fs"', 'require("node:child_process")', 'process.env', 'fetch(url)', 'Bun.write(path, text)']) {
    assert.match(unsafe, external);
  }
});
