import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MARKETPLACE, PORTABLE_DIR, planPortableFiles, portableRole } from '../scripts/portable-plugin.js';
import { ROOT, PLUGIN_NAME, PINNED_NPX } from '../src/plugin.js';
import { GENERATOR_VERSION, claudeAgentIds } from '../src/install.js';

const read = rel => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const skillPath = name => PORTABLE_DIR + '/skills/' + name + '/SKILL.md';

function files(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
    const rel = dir + '/' + entry.name;
    if (entry.isDirectory()) return files(rel);
    assert.ok(entry.isFile(), rel);
    return [rel];
  });
}

test('portable package is generated and contains only a manifest, license and nine instruction files', () => {
  const plan = planPortableFiles();
  for (const { rel, content } of plan) assert.equal(read(rel), content.replace(/\r\n/g, '\n'), rel + ': npm run gen:plugin');
  const allowed = [PORTABLE_DIR + '/plugin.json', PORTABLE_DIR + '/LICENSE', skillPath('route-work'),
    ...claudeAgentIds().map(id => skillPath('mo-' + id))];
  assert.equal(allowed.length, 11);
  assert.deepEqual(files(PORTABLE_DIR).sort(), allowed.sort());
  assert.deepEqual(plan.map(f => f.rel).sort(), [...allowed, MARKETPLACE].sort());
});

test('Codex offers the same portable package without requiring installation', () => {
  const market = JSON.parse(read(MARKETPLACE));
  const manifest = JSON.parse(read(PORTABLE_DIR + '/plugin.json'));
  assert.equal(market.name, PLUGIN_NAME);
  assert.equal(market.plugins.length, 1);
  const [entry] = market.plugins;
  assert.deepEqual(entry.source, { source: 'local', path: './' + PORTABLE_DIR });
  assert.equal(entry.policy.installation, 'AVAILABLE');
  assert.equal(entry.name, manifest.name);
  assert.equal(manifest.name, PLUGIN_NAME);
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.equal(manifest.version, GENERATOR_VERSION);
  assert.deepEqual(Object.keys(manifest).sort(), ['$schema', 'description', 'name', 'version']);
});

test('all role skills match their folders, declare no model or tools, and forbid recursive dispatch', () => {
  const route = read(skillPath('route-work'));
  for (const name of ['route-work', ...claudeAgentIds().map(id => 'mo-' + id)]) {
    const text = read(skillPath(name));
    assert.ok(text.startsWith('---\nname: ' + name + '\ndescription: '), name);
    assert.match(text, /^---\nname: [a-z-]+\ndescription: [^\n]+\n---\n/);
    assert.match(text, /never delegate again/i);
    assert.doesNotMatch(text, /\{\{|^(model|allowed-tools|hooks):/m);
    assert.ok(route.includes(name), name);
  }
  for (const word of ['ORCHESTRATOR.md', 'ROUTING.md', 'MANIFEST.json', 'primary', 'roles', '--no-fallback', PINNED_NPX]) {
    assert.ok(route.includes(word), word);
  }
});

test('reject a mismatched role or additional settings instead of exporting a damaged skill', () => {
  const content = read('templates/agents/codex/reader.toml');
  assert.throws(() => portableRole({ id: 'builder', content }), /Unexpected role/);
  assert.throws(() => portableRole({ id: 'reader', content: content + '\nmodel = "unrequested"\n' }), /Unexpected role/);
});
