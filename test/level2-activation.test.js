import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { byId } from '../src/catalog.js';
import { planFiles, readManifest, writeFiles } from '../src/install.js';
import { level1Setup, rulesTarget } from '../src/level1.js';
import { level2Setup, planSnippetApplication, START, END } from '../src/apply-snippets.js';
import { uninstallFiles } from '../src/uninstall.js';

function fixture(t) {
  const project = mkdtempSync(join(realpathSync(tmpdir()), 'l2-activation-'));
  t.after(() => rmSync(project, { recursive: true, force: true, maxRetries: 3 }));
  const dir = join(project, 'rules');
  const read = rel => readFileSync(join(project, rel), 'utf8');
  const put = (rel, value) => writeFileSync(join(project, rel), value);
  const exists = rel => existsSync(join(project, rel));
  const manifest = () => readManifest(dir);
  const plan = (id, { applySnippets = true, level = 2 } = {}) => {
    const primary = byId[id];
    const selected = [primary];
    if (level === 2) selected.push(id === 'codex' ? byId.hermes : byId.codex);
    const opts = level2Setup(level1Setup({ level, selected, primary, project, dir, applySnippets, updateDocs: true,
      prevManifest: manifest(), rulesTarget: rulesTarget(primary, project) }));
    const files = planFiles(opts);
    if (opts.applySnippets) files.push(...planSnippetApplication({ ...opts, files }));
    return overrides => writeFiles(files, { ...opts, ...overrides });
  };
  const install = (id, options = {}) => plan(id, options)();
  const undo = () => uninstallFiles({ dir, project });
  return { read, put, plan, install, manifest, exists, undo, project, dir };
}

for (const [id, target] of [['codex', 'AGENTS.override.md'], ['hermes', '.hermes.md'], ['hermes', 'HERMES.md'], ['hermes', 'AGENTS.md']]) {
  test('upgrade ' + id + ' in ' + target + ' without leaving a Level 1 instruction', t => {
    const s = fixture(t);
    const original = 'User instructions\r\n';
    s.put(target, original);
    s.install(id, { level: 1 });
    assert.match(s.read(target), /rules\/ORCHESTRATOR\.md/);
    assert.throws(() => s.install(id, { applySnippets: false }), /--apply-snippets/);
    assert.equal(s.manifest().level, 1);
    s.install(id);
    assert.match(s.read(target), /rules\/ROUTING\.md/);
    assert.doesNotMatch(s.read(target), /rules\/ORCHESTRATOR\.md/);
    assert.equal(s.read(target).split(START).length, 2);
    assert.deepEqual(Object.keys(s.manifest().activation), ['[project] ' + target]);
    s.undo();
    assert.equal(s.read(target), original);
  });
}

test('Grok gets AGENTS.md at Level 2 only and Hermes respects manual Cursor context', t => {
  const s = fixture(t);
  s.put('AGENTS.md', 'user');
  s.install('grok');
  assert.match(s.read('AGENTS.md'), /rules\/ROUTING\.md/);
  assert.equal(level2Setup({ level: 1, primary: byId.grok, project: s.project }).primary.rulesFile, null);
  s.undo();
  assert.equal(s.read('AGENTS.md'), 'user');
  const h = fixture(t);
  h.put('.cursorrules', 'user');
  h.install('hermes');
  assert.equal(h.exists('HERMES.md'), false);
  assert.equal(h.exists('rules/PASTE-INTO-YOUR-AGENT.md'), true);
});

test('a coordinator change previews and backs up only the previous owned block and hooks', t => {
  const s = fixture(t);
  const settings = '{ "custom": true, "hooks": { "Other": [] } }\r\n';
  mkdirSync(join(s.project, '.claude'));
  s.put('.claude/settings.json', settings);
  s.put('CLAUDE.md', 'user text\n');
  s.install('claude-code');
  const before = s.read('CLAUDE.md') + 'after\n';
  s.put('CLAUDE.md', before);
  const expected = ['[project] CLAUDE.md', '[project] .claude/settings.json'].sort();
  const commit = s.plan('codex');
  const preview = commit({ dry: true });
  assert.deepEqual(preview.retired.sort(), expected);
  assert.equal(s.read('CLAUDE.md'), before);
  assert.equal(s.exists('AGENTS.md'), false);
  const result = commit();
  assert.deepEqual(result.retired.sort(), expected);
  assert.equal(s.read('CLAUDE.md'), 'user text\nafter\n');
  assert.equal(s.read('.claude/settings.json'), settings);
  assert.ok(result.backups.some(path => readFileSync(path, 'utf8') === before));
  assert.deepEqual(Object.keys(s.manifest().activation), ['[project] AGENTS.md']);
  assert.equal(s.manifest().primary, 'codex');
  s.undo();
  assert.equal(s.exists('AGENTS.md'), false);
  assert.equal(s.read('CLAUDE.md'), 'user text\nafter\n');
});

test('new precedence must be previewed again and retires the old auto-created file', t => {
  const s = fixture(t);
  s.install('codex');
  const confirm = s.plan('codex');
  s.put('AGENTS.override.md', 'local');
  assert.throws(confirm, /changed since planning/);
  assert.equal(s.exists('AGENTS.md'), true);
  assert.throws(() => s.install('codex', { applySnippets: false }), /Previous activation/);
  s.install('codex');
  assert.equal(s.exists('AGENTS.md'), false);
  assert.match(s.read('AGENTS.override.md'), /rules\/ROUTING\.md/);
  assert.deepEqual(Object.keys(s.manifest().activation), ['[project] AGENTS.override.md']);
  s.undo();
  assert.equal(s.read('AGENTS.override.md'), 'local');
});

test('coordinator switch refuses edited old rules, shared rules and unknown blocks', t => {
  for (const [a, b] of [['codex', 'agy'], ['codex', 'grok']]) {
    const s = fixture(t);
    s.install(a);
    const changed = s.read('AGENTS.md').replace(START, START + '\nlocal policy');
    s.put('AGENTS.md', changed);
    assert.throws(() => s.install(b), /edited/);
    assert.equal(s.read('AGENTS.md'), changed);
    assert.equal(s.manifest().primary, a);
    assert.equal(s.exists('GEMINI.md'), false);
  }
  const s = fixture(t);
  s.put('AGENTS.md', START + 'foreign block' + END);
  assert.throws(() => s.install('codex'), /untracked/);
  assert.equal(s.exists('rules'), false);
});

test('Claude settings edits and changes during confirmation refuse without switching the coordinator', t => {
  const s = fixture(t);
  s.install('claude-code');
  const commit = s.plan('codex');
  const settings = JSON.parse(s.read('.claude/settings.json'));
  settings.hooks.UserPromptSubmit[0].hooks[0].timeout = 60;
  const changed = JSON.stringify(settings);
  s.put('.claude/settings.json', changed);
  assert.throws(commit, /changed since snippet planning/);
  assert.throws(() => s.install('codex'), /edited/);
  assert.equal(s.read('.claude/settings.json'), changed);
  assert.equal(s.manifest().primary, 'claude-code');
  assert.equal(s.exists('AGENTS.md'), false);
});

test('failed switch rolls back an already retired file', t => {
  const s = fixture(t);
  s.install('claude-code');
  const old = s.read('CLAUDE.md');
  const commit = s.plan('codex');
  assert.throws(() => commit({ onBackup(path) {
    if (path.includes('settings.json.bak-')) throw new Error('interrupted');
  } }), /interrupted/);
  assert.equal(s.read('CLAUDE.md'), old);
  assert.equal(s.exists('AGENTS.md'), false);
  assert.equal(s.manifest().primary, 'claude-code');
  assert.ok(readdirSync(join(s.dir, '.backups')).some(name => name.startsWith('CLAUDE.md.bak-')));
});

test('unrelated hook ownership cannot be retired on a client switch', t => {
  const s = fixture(t);
  s.install('claude-code');
  const m = s.manifest();
  const hook = { type: 'command', command: 'personal' };
  m.activation['[project] .claude/settings.json'].hooks.push({ hook, group: {}, event: 'Personal' });
  s.put('rules/MANIFEST.json', JSON.stringify(m));
  const settings = JSON.parse(s.read('.claude/settings.json'));
  settings.hooks.Personal = [{ hooks: [hook] }];
  s.put('.claude/settings.json', JSON.stringify(settings));
  assert.throws(() => s.install('codex'), /conflicting activation/);
  assert.deepEqual(JSON.parse(s.read('.claude/settings.json')).hooks.Personal, [{ hooks: [hook] }]);
});

test('a switch cannot adopt a block owned by another project', t => {
  const first = fixture(t);
  const second = fixture(t);
  first.install('codex');
  mkdirSync(second.dir);
  second.put('rules/MANIFEST.json', JSON.stringify(first.manifest()));
  second.put('AGENTS.md', first.read('AGENTS.md'));
  assert.throws(() => second.install('codex'), /untracked/);
  assert.equal(second.read('AGENTS.md'), first.read('AGENTS.md'));
});

test('a switch preserves a rule edited between its backup and retirement', t => {
  const s = fixture(t);
  s.install('codex');
  const commit = s.plan('agy');
  const edited = s.read('AGENTS.md') + 'Just edited\n';
  assert.throws(() => commit({ onBackup(path) {
    if (path.includes('AGENTS.md.bak-')) s.put('AGENTS.md', edited);
  } }), /changed since snippet planning/);
  assert.equal(s.read('AGENTS.md'), edited);
  assert.equal(s.exists('GEMINI.md'), false);
  assert.equal(s.manifest().primary, 'codex');
});

test('CLI preview shows previous rules and hooks retiring, then only the requested coordinator stays active', t => {
  const s = fixture(t);
  s.install('claude-code');
  const home = join(s.project, 'empty');
  mkdirSync(home);
  const env = { HOME: home, USERPROFILE: home, PATH: home };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
  const run = (...flags) => spawnSync(process.execPath, [cli, '--yes', '--level', '2', '--ais', 'codex,claude-code',
    '--primary', 'codex', '--no-tools', '--update-docs', '--dir', s.dir, '--project', s.project, ...flags],
  { env, cwd: s.project, encoding: 'utf8', timeout: 15000 });
  const manual = run('--no-apply');
  assert.equal(manual.status, 2);
  assert.match(manual.stderr, /--apply-snippets/);
  const preview = run('--apply-snippets', '--dry-run', '--json');
  assert.equal(preview.status, 0, preview.stderr);
  const changes = JSON.parse(preview.stdout).projectChanges;
  assert.deepEqual(changes.filter(item => item.action === 'retire').map(item => item.path).sort(), ['.claude/settings.json', 'CLAUDE.md']);
  assert.equal(s.exists('AGENTS.md'), false);
  assert.equal(s.manifest().primary, 'claude-code');
  const applied = run('--apply-snippets');
  assert.equal(applied.status, 0, applied.stderr);
  assert.equal(s.exists('CLAUDE.md'), false);
  assert.equal(s.exists('.claude/settings.json'), false);
  assert.deepEqual(Object.keys(s.manifest().activation), ['[project] AGENTS.md']);
});
