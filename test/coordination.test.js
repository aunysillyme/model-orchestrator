import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { suggestRoute } from '../src/aunx.js';
import { plan, classify, validate } from '../src/coordination/plan.js';
import { coordinate, approved } from '../src/coordination/run.js';
import { dashboard, summary } from '../src/coordination/history.js';
import { scratch, clean, fixtureEnv, stubLane, run, ROOT } from '../proof/scripts/lib.js';

const worker = (id, tier) => ({
  id,
  tier,
  model: id,
  family: id,
  lane: 'claude',
  roles: ['bulk', 'build', 'review'],
  billing: 'subscription',
  tokens: 100,
  handoffTokens: 50,
  pool: 'shared',
  micros: 100,
  tools: []
});
const workers = [worker('small', 'fast'), worker('medium', 'standard'), worker('large', 'deep')];
const policy = {
  workers,
  pools: { shared: 6 },
  attempts: 3,
  taskMicros: 600,
  sessionMicros: 600,
  sessionTokens: 900,
  review: true,
  maxDepth: 2,
  subscriptionsOnly: true
};
const job = { role: 'bulk', tier: 'fast', retry: true, session: 'demo', tools: [], depth: 0, context: 0 };
const choose = (p = policy, j = job, ledger = [], history = []) => plan(p, j, () => '', ledger, history);
test('same inputs give byte identical plans, stronger tiers and independent reviewers', () => {
  const a = choose();
  assert.equal(JSON.stringify(a), JSON.stringify(choose()));
  assert.deepEqual(
    a.attempts.map((t) => [t.worker.id, t.reviewer.id]),
    [
      ['small', 'medium'],
      ['medium', 'large'],
      ['large', 'medium']
    ]
  );
  assert.equal(a.reservedMicros, 600);
  assert.equal(choose({ ...policy, workers: workers.map((w) => ({ ...w, family: 'one' })) }).attempts.length, 0);
  assert.throws(() => validate({ ...policy, workers: [workers[0], workers[0]] }));
  assert.throws(() => validate({ ...policy, attempts: 0 }));
});
test('policy and per-session caps include independent review and retries', () => {
  for (const patch of [{ sessionTokens: 299 }, { taskMicros: 199 }, { pools: { shared: 1 } }, { maxDepth: 0 }]) {
    assert.equal(choose({ ...policy, ...patch }).attempts.length, 0);
  }
  assert.equal(choose(policy, job, [{ session: 'demo', tokens: 1, micros: 410 }]).attempts.length, 0);
  assert.equal(choose(policy, { ...job, tools: ['browser'] }).attempts.length, 0);
  assert.equal(choose({ ...policy, workers: workers.map((w) => ({ ...w, billing: 'metered' })) }).attempts.length, 0);
  assert.equal(choose(policy, { ...job, retry: false }).attempts.length, 1);
});
test('risk and scope raise the tier floor, frozen history requires five checks', () => {
  const grade = (s) => classify(s, suggestRoute(s)).tier;
  assert.equal(grade('fix a typo'), 'fast');
  assert.equal(grade('fix an intermittent race condition'), 'deep');
  assert.equal(grade('rename a production table'), 'deep');
  const frozen = Array(5).fill({ role: 'bulk', difficulty: 'fast', worker: 'small', result: 'failed', ms: 30 });
  assert.equal(choose(policy, job, [], frozen.slice(1)).attempts[0].worker.id, 'small');
  assert.equal(choose(policy, job, [], frozen).attempts[0].worker.id, 'medium');
  assert.equal(choose(policy, { ...job, tier: 'deep', preferred: 'small' }).attempts[0].worker.id, 'large');
});
test('reviewer veto, interrupted or rejected execution, and exact answer failures fail closed', async () => {
  assert.equal(approved('{"approved":"true"}'), false);
  assert.equal(approved('{"approved":true,"more":1}'), false);
  for (const code of [14, 16, 17, 130, 143]) {
    const r = await coordinate(
      choose(),
      'task',
      ['check'],
      {},
      async () => ({ code }),
      () => {}
    );
    assert.equal(r.code, code);
    assert.equal(r.rows.length, 1);
  }
  const queue = ['{"n":0}', '{"n":1}', '{"approved":false}', '{"n":1}', '{"approved":true}'];
  const r = await coordinate(
    choose(),
    'task',
    ['check'],
    { expected: { n: 1 } },
    async () => ({ code: 0, text: queue.shift() }),
    () => {}
  );
  assert.deepEqual(
    r.rows.map((row) => row.code),
    [24, 0, 24, 0, 0]
  );
  assert.equal(summary(r.rows).accepted, 1);
  assert.equal(summary(r.rows.slice(0, 2)).accepted, 0);
  assert.equal(summary(r.rows).reportedUsd, null);
  assert.match(dashboard(r.rows), /Verified tasks/);
});
test('full CLI: pinned policy, local logs, verification, escalation and another CLI for review', (t) => {
  const cwd = scratch();
  t.after(() => clean(cwd));
  const env = fixtureEnv(cwd);
  const cli = (...args) => run([join(ROOT, 'bin', 'aunx.js'), ...args], { cwd, env });
  const write = (name, data) => writeFileSync(join(cwd, name), JSON.stringify(data));
  mkdirSync(join(cwd, 'ai-orchestrator', 'bin'), { recursive: true });
  const all = ['claude', 'hermes'];
  write('ai-orchestrator/classes.json', {
    classes: {},
    eligibility: { public: all, private: [], read: all, write: ['claude'] }
  });
  write('ai-orchestrator/bin/lanes.json', { enabled: all });
  write('policy.json', {
    ...policy,
    workers: [
      { ...workers[0], family: 'a', roles: ['bulk'] },
      { ...workers[1], family: 'a', roles: ['bulk'] },
      { ...workers[2], lane: 'hermes', roles: ['review'] }
    ]
  });
  stubLane(
    cwd,
    'claude',
    `
    const model=process.argv[process.argv.indexOf('--model')+1];
    console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:JSON.stringify({ok:model==='medium'}),
      modelUsage:{[model]:{}},total_cost_usd:0.003,usage:{input_tokens:10}}));`
  );
  stubLane(cwd, 'hermes', 'console.log(JSON.stringify({approved:true}))');
  write('answer.json', { ok: true });
  const common = ['--policy', 'policy.json', '--retry-safe', 'classify PRIVATE_MARKER'];
  const pub = [...common, '--data', 'public'];
  assert.equal(cli('route', '--explain', ...common).status, 13);
  const preview = cli('route', '--explain', ...pub);
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(preview.stdout, cli('route', '--explain', ...pub).stdout);
  assert.equal(cli('learn', '--export').stdout.trim(), '[]');
  assert.equal(cli('coordinate', ...pub).status, 2);
  const pin = JSON.parse(preview.stdout).planId;
  assert.equal(cli('coordinate', ...pub, '--verify', 'echo ok', '--require-plan', 'old').status, 2);
  assert.equal(cli('learn', '--export').stdout.trim(), '[]');
  const go = cli('coordinate', ...pub, '--require-plan', pin, '--verify', 'echo ok', '--expect-answer', 'answer.json');
  assert.equal(go.status, 0, go.stderr);
  assert.equal(go.stdout.trim(), '{"ok":true}');
  const stored = cli('learn', '--export').stdout;
  assert.doesNotMatch(stored, /PRIVATE_MARKER|approved|echo ok/);
  const rows = JSON.parse(stored);
  assert.deepEqual(
    rows.map((r) => r.code),
    [24, 0, 0]
  );
  assert.equal(rows[1].observed, 'medium');
  assert.equal(rows[2].observed, null);
  assert.equal(rows[1].input, 10);
  assert.equal(rows[1].reportedUsd, 0.003);
  assert.equal(JSON.parse(cli('learn', '--summary').stdout).accepted, 1);
  write('frozen.json', rows);
  const frozen = cli('route', ...pub, '--adaptive', '--snapshot', 'frozen.json');
  assert.equal(frozen.status, 0, frozen.stderr);
  assert.equal(frozen.stdout, cli('route', ...pub, '--adaptive', '--snapshot', 'frozen.json').stdout);
  write('advice.json', { providers: [{ provider: 'a', model: 'medium' }] });
  assert.equal(JSON.parse(cli('route', ...pub, '--advice', 'advice.json').stdout).attempts[0].worker.id, 'medium');
  write('advice.json', { model: 'absent' });
  assert.equal(cli('route', ...pub, '--advice', 'advice.json').status, 2);
  assert.equal(cli('learn', '--reset').status, 2);
  assert.equal(cli('learn', '--reset', '--yes').status, 0);
  assert.equal(cli('learn', '--export').stdout.trim(), '[]');
});
