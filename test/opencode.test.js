import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/aunx.js', import.meta.url));
const cloud = 'cloudflare-workers-ai/@cf/zai-org/glm-4.7-flash';
const kimi = 'nvidia/moonshotai/kimi-k3-pro';
const privateText = 'unrelated-private-value';
const cap = 1024 * 1024;

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'aunx-opencode-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(path|home|userprofile|node_options)$/i.test(key)));
  Object.assign(env, { PATH: cwd, HOME: cwd, USERPROFILE: cwd });
  const run = (input, args = [], expected = 0) => {
    const r = spawnSync(process.execPath, [cli, 'opencode', ...args], { cwd, env, input, timeout: 15000, encoding: 'utf8' });
    assert.equal(r.status, expected, r.error?.message || r.stderr);
    assert.ok(!r.stdout.includes(privateText) && !r.stderr.includes(privateText));
    if (expected) assert.equal(r.stdout, '');
    else assert.equal(r.stderr, '');
    return expected ? r.stderr : r.stdout;
  };
  const file = join(cwd, 'usage stats.json');
  const stats = models => writeFileSync(file, JSON.stringify({ models, projects: [{ path: privateText }] }));
  return { cwd, run, file, stats };
}

test('OpenCode help explains how to supply a listing and usage export', t => {
  const { run } = fixture(t);
  const help = run('', ['--help']);
  assert.match(help, /opencode models \| aunx opencode \[--used FILE\] \[--json\]/);
  assert.match(help, /opencode stats --all --models --limit 1000 --json/);
  assert.match(help, /1 MiB/);
});

test('OpenCode lists unique current IDs in order with manual hints and no claim of access', t => {
  const { run, cwd } = fixture(t);
  const examples = [
    [cloud, 'bulk'], ['opencode/hy4-flash-free', 'bulk'], ['opencode/deepseek-v4.1-flash-free', 'bulk'],
    [kimi, 'plan'], ['mistral/mistral-large-latest', 'plan'], ['nvidia/nvidia/nemotron-3-ultra', 'plan'],
    ['opencode/nemotron-3.5-super-vl-free', 'read'], ['alibaba/qwen-max', 'plan'], ['google/gemma-3-1b-it', 'read'],
    ['ollama/local-model:1b', 'read'], ['openai/gpt-6.3-astra', 'plan'], ['google/gemini-4-neon', 'build'],
    ['provider/glm-5.3', 'build'], ['provider/step-5-preview', 'read'],
    ['vendor/test-coder', 'build'], ['vendor/unrecognized', 'unknown'], ['vendor/large/alias', 'unknown']
  ];
  const list = [...examples.map(([id]) => id), cloud, '', kimi].join('\r\n');
  const result = JSON.parse(run(list, ['--json']));
  assert.equal(result.manual, true);
  assert.equal(result.historyMatched, null);
  assert.deepEqual(result.models.map(m => [m.id, m.role]), examples);
  assert.match(result.notice, /access, costs, privacy, capabilities or independent review/);
  assert.match(run(cloud), /usage history not checked[\s\S]*Choose manually/);
  assert.deepEqual(readdirSync(cwd), []);
});

test('specialized OpenCode IDs take precedence over apparent chat families or sizes', t => {
  const { run } = fixture(t);
  const ids = ['ollama/nomic-embed-text', 'vendor/text-embedding-large', 'vendor/rerank-v3', 'vendor/image-pro', 'vendor/luna-decision',
    'vendor/flux-pro', 'vendor/whisper-large-v3', 'vendor/llama-guard-3', 'vendor/flash-tts'];
  const result = JSON.parse(run(ids.join('\n'), ['--json']));
  assert.deepEqual(result.models.map(m => m.role), ids.map(() => 'non-chat'));
});

test('OpenCode intersects positive steps by exact provider and nested ID, ignoring variants and unrelated fields', t => {
  const { file, stats, run, cwd } = fixture(t);
  const model = { providerID: 'nvidia', id: 'moonshotai/kimi-k3-pro', variant: privateText };
  stats([
    { model, steps: 2 }, { model: { ...model, variant: null }, steps: 1 },
    { model: { providerID: 'cloudflare-workers-ai', id: '@cf/zai-org/glm-4.7-flash' }, steps: 1 },
    { model: { providerID: 'old', id: privateText }, steps: 9 },
    { model: { providerID: 'vendor', id: 'unused' }, steps: 0 }
  ]);
  const list = [cloud, 'other/moonshotai/kimi-k3-pro', kimi, 'vendor/unused', 'nvidia/moonshotai/KIMI-K3-PRO'].join('\n');
  const args = ['--used', file];
  const result = JSON.parse(run(list, ['--json', ...args]));
  assert.equal(result.historyMatched, true);
  assert.deepEqual(result.models.map(m => m.id), [cloud, kimi]);
  assert.match(run(list, args), /with recorded use/);
  assert.deepEqual(readdirSync(cwd), ['usage stats.json']);
});

test('no matching OpenCode history yields an explicit empty list without fallback', t => {
  const { file, stats, run } = fixture(t);
  const args = ['--used', file];
  stats([{ model: { providerID: 'removed', id: privateText }, steps: 1 }]);
  const result = JSON.parse(run(cloud, [...args, '--json']));
  assert.equal(result.historyMatched, false);
  assert.deepEqual(result.models, []);
  stats([]);
  const output = run(cloud, args);
  assert.match(output, /No listed model matched/);
  assert.ok(!output.includes(cloud));
});

test('OpenCode refuses mixed or malformed input without echoing the offending line', t => {
  const { run } = fixture(t);
  for (const line of ['missing-provider', 'a/../b', 'a//b', 'x/model#variant', 'x/y z', 'x/' + privateText + '\x1b[0m', '{"data":[]}']) {
    assert.match(run(cloud + '\n' + line, ['--json'], 2), /provider\/model ID on line 2/);
  }
  assert.match(run('\n', [], 2), /no model IDs/);
  assert.match(run(Buffer.from([0xff]), [], 2), /UTF-8/);
  assert.match(run(Buffer.alloc(cap + 1, 65), [], 2), /exceeds 1 MiB/);
});

test('OpenCode rejects missing and duplicate options or positional arguments', t => {
  const { run } = fixture(t);
  for (const args of [['--used'], ['--used', '--json'], ['--used', 'a', '--used', 'b'], ['--json', '--json'], ['--run'], [privateText]]) {
    assert.match(run(cloud, args, 2), /usage|duplicate|needs a stats file/);
  }
});

test('OpenCode rejects malformed usage exports without leaking JSON parser context or accepting partial results', t => {
  const { run, file } = fixture(t);
  const valid = { model: { providerID: 'ok', id: 'model' }, steps: 1 };
  const badId = { model: { providerID: 'nvidia/moonshotai', id: 'kimi-k3-pro' }, steps: 1 };
  const input = ['{"models":[' + privateText, '{}', '{"models":{}}', ...[null, badId, { ...valid, steps: -1 },
    { ...valid, steps: '1' }, { model: { providerID: 'ok', id: privateText + '\n' }, steps: 1 }]
    .map(row => JSON.stringify({ models: [valid, row] }))];
  for (const raw of input) {
    writeFileSync(file, raw);
    assert.match(run('ok/model', ['--used', file, '--json'], 2), /OpenCode v2 stats/);
  }
});

test('OpenCode requires bounded regular UTF-8 files for usage history', t => {
  const { run, file, cwd } = fixture(t);
  const failure = path => run(cloud, ['--used', path], 2);
  assert.match(failure(cwd), /regular file/);
  writeFileSync(file, Buffer.alloc(cap + 1));
  assert.match(failure(file), /byte limit/);
  writeFileSync(file, Buffer.from([0xff]));
  assert.match(failure(file), /UTF-8/);
  const link = join(cwd, 'link.json');
  if (process.platform === 'win32') symlinkSync(tmpdir(), link, 'junction');
  else symlinkSync(file, link, 'file');
  assert.match(failure(link), /symlink/);
});
