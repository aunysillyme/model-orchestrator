import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { byId, GATEWAY_GUIDE, PROVIDERS, providerById } from '../src/catalog.js';
import { gatewayModels, planFiles } from '../src/install.js';

function entries(yaml) {
  return yaml.split(/^  - model_name: /m).slice(1).map(block => block.trimEnd().split('\n'));
}

test('gateway additions keep the existing provider defaults and require a selected API', () => {
  const subscriptions = [byId.codex, byId.agy];
  assert.deepEqual(entries(gatewayModels(subscriptions)), []);
  assert.deepEqual(providerById.openai.lanes, [
    ['second-opinion', 'openai/gpt-6.2-sol'],
    ['openai-vision', 'openai/gpt-6.1-terra'],
    ['openai-fast', 'openai/gpt-6-luna'],
    ['openai-astra', 'openai/gpt-6.3-astra']
  ]);
  assert.deepEqual(providerById.google.lanes, [
    ['long-context', 'gemini/gemini-4-carbon'],
    ['google-fast', 'gemini/gemini-3.8-flash'],
    ['google-neon', 'gemini/gemini-4-neon']
  ]);
  assert.deepEqual(providerById.google.embeddings, [
    ['google-embed', 'gemini/gemini-embedding-2'],
    ['google-embed-text', 'gemini/gemini-embedding-001']
  ]);
  for (const prov of PROVIDERS) {
    const rows = entries(gatewayModels(subscriptions, [prov]));
    const expected = [...prov.lanes, ...(prov.embeddings || [])];
    assert.deepEqual(rows.map(([alias]) => alias), expected.map(([alias]) => alias), prov.id);
    for (const [i, [alias, model]] of expected.entries()) {
      const params = ['    litellm_params:', '      model: ' + model, '      api_key: os.environ/' + prov.envName];
      if (i >= prov.lanes.length) params.push('    model_info:', '      mode: embedding');
      assert.deepEqual(rows[i], [alias, ...params], alias);
    }
  }
});

test('each gateway alias is unique and has guidance for the corresponding endpoint', () => {
  const aliases = entries(gatewayModels([byId.ollama], PROVIDERS)).map(([alias]) => alias);
  assert.equal(new Set(aliases).size, aliases.length);
  assert.deepEqual([...aliases].sort(), Object.keys(GATEWAY_GUIDE).sort());
  for (const alias of aliases) {
    const { purpose, source, endpoint } = GATEWAY_GUIDE[alias];
    assert.ok(purpose.trim(), alias);
    assert.equal(new URL(source).protocol, 'https:', alias);
    const responses = ['second-opinion', 'openai-vision', 'openai-astra'].includes(alias);
    const vectors = ['google-embed', 'google-embed-text'].includes(alias);
    assert.equal(endpoint, vectors ? '/v1/embeddings' : responses ? '/v1/responses' : '/v1/chat/completions', alias);
  }
});

test('Ollama adds local aliases but setup still pulls and checks only the default', () => {
  const selected = [byId.codex, byId.ollama];
  const files = planFiles({ level: 3, selected, primary: byId.codex });
  const vm = name => files.find(f => f.rel === join('vm', name)).content;
  const config = vm('gateway.config.yaml');
  const setup = vm('setup-vm.sh');
  const local = [
    ['local-small', 'llama3.2:3b'],
    ['local-tiny', 'gemma3:1b'],
    ['local-compact', 'gemma4:e2b']
  ];
  assert.deepEqual(entries(config).map(([alias]) => alias), local.map(([alias]) => alias));
  assert.doesNotMatch(config, /api_key:|mode: embedding/);
  for (const [alias, tag] of local) {
    assert.ok(config.includes('model_name: ' + alias + '\n    litellm_params:\n      model: ollama/' + tag + '\n      api_base: http://ollama:11434'));
    if (alias !== 'local-small') {
      assert.ok(!setup.includes(tag) && !setup.includes(alias));
      assert.ok(vm('ENVIRONMENT.md').includes('docker compose exec ollama ollama pull ' + tag));
    }
  }
  assert.ok(setup.includes("LOCAL_MODEL='llama3.2:3b'"));
  assert.deepEqual(setup.match(/ollama pull .+/g), ['ollama pull "$LOCAL_MODEL"']);
  assert.match(setup, /"model":"local-small"/);
});

test('VM usage notes and gateway YAML reflect the same selected models', () => {
  const apis = [providerById.google, providerById.openai];
  const files = planFiles({ level: 3, selected: [byId.codex], primary: byId.codex, apis });
  const vm = name => files.find(f => f.rel === join('vm', name)).content;
  const environment = vm('ENVIRONMENT.md');
  const config = vm('gateway.config.yaml');
  for (const [alias, , modelLine] of entries(config)) {
    const { source, endpoint } = GATEWAY_GUIDE[alias];
    assert.ok(environment.includes(alias) && environment.includes(modelLine.trim().slice('model: '.length)), alias);
    assert.ok(environment.includes(source) && environment.includes(endpoint), alias);
  }
  assert.doesNotMatch(environment, /local-tiny|local-compact|bulk-cheap|live-fast/);
});

test('the installer lists all endpoints and finishes the catalog on a pipe', () => {
  const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
  const result = spawnSync(process.execPath, [cli, '--list'], { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  for (const [alias, guide] of Object.entries(GATEWAY_GUIDE)) {
    const line = result.stdout.split('\n').find(row => row.includes(alias + ' -> '));
    assert.ok(line?.includes(guide.endpoint), alias);
  }
  assert.match(result.stdout, /companion tools/);
  assert.match(result.stdout, /opencode models \| aunx opencode/);
});
