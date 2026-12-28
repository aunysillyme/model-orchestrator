// Compare routing policies on identical requests. The default only prints plans.
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { suggestRoute } from '../../src/aunx.js';
import { MODEL_POLICY } from '../../src/catalog.js';
import { classify, plan } from '../../src/coordination/plan.js';
import { clean, isMain, scratch } from './lib.js';
import { TASKS, callClaude } from './routing-ab.js';

const tiers = ['fast', 'standard', 'deep'];
export const arms = ['strongest', 'cheapest', 'before', 'after', 'after-retry'];

export function cases() {
  const tasks = [];
  for (let i = 1; i <= 20; i++) {
    const add = (category, prompt, value) =>
      tasks.push({
        id: category + '-' + i,
        split: i % 5 ? 'development' : 'held-out',
        prompt: prompt + ' Return only JSON with a single key "value".',
        grade: (answer) => isDeepStrictEqual(answer, { value })
      });
    add('mechanical', 'Sort numerically in ascending order: ' + [i + 11, i + 1, i, -i].join(', '), [
      -i,
      i,
      i + 1,
      i + 11
    ]);
    add('reading', `Read these files. a.js exports n=${i}. b.js exports m=n*3. What number is m?`, i * 3);
    add(
      'bug',
      `Fix the inclusive loop for i=0 through i=${i} so it runs exactly ${i} times. Give the new inclusive upper bound.`,
      i - 1
    );
    add('feature', `Implement round-up pagination. How many pages for ${i * 7 + 1} records at 7 per page?`, i + 1);
    add(
      'review',
      `Review for a race condition. Two workers read counter=${i}, both write their read plus one. Give the final stored number.`,
      i + 1
    );
    add(
      'planning',
      `Plan a build. A takes ${i} min, B takes ${21 - i} min in parallel. C needs both and takes 4 min. Give total minutes.`,
      Math.max(i, 21 - i) + 4
    );
    add('tests', `Write a boundary test for n >= ${i}. Give the largest failing integer.`, i - 1);
    add('docs', `Classify this documentation entry as Added or Removed: "Retired option --flag-${i}".`, 'Removed');
    add(
      'workflow',
      `Build a pipeline: filter odd numbers from [${i},${i + 1},${i + 2}] keeping only even numbers, then sum their squares.`,
      [i, i + 1, i + 2].filter((x) => x % 2 === 0).reduce((a, x) => a + x * x, 0)
    );
    add(
      'risk',
      `Rename a production database table with ${i} approvals. Minimum is 11. Return a boolean for sufficient approvals.`,
      i >= 11
    );
  }
  return tasks;
}

export function schedule(task, baseline = suggestRoute) {
  const previous = baseline(task.prompt);
  const before = tiers.find((t) => MODEL_POLICY.tiers[t].label === previous?.tier);
  if (!before) throw new Error('Missing baseline mapping for ' + task.id);
  const job = {
    ...classify(task.prompt, suggestRoute(task.prompt)),
    depth: 0,
    tools: [],
    context: 0,
    session: 'ab',
    retry: true
  };
  const workers = tiers.map((tier) => ({
    id: tier,
    model: MODEL_POLICY.tiers[tier].family,
    tier,
    roles: [job.role],
    pool: 'ab',
    tokens: 1,
    handoffTokens: 0,
    micros: 0
  }));
  const policy = {
    workers,
    pools: { ab: 3 },
    sessionTokens: 3,
    taskMicros: 0,
    sessionMicros: 0,
    attempts: 3,
    maxDepth: 1
  };
  const after = plan(policy, job, () => '').attempts.map((a) => a.worker.tier);
  if (!after.length) throw new Error('No candidate for ' + task.id);
  return { strongest: ['deep'], cheapest: ['fast'], before: [before], after: after.slice(0, 1), 'after-retry': after };
}

export function compare(tasks, baseline, trials, invoke) {
  const rows = [];
  for (let n = 0; n < trials; n++) {
    for (const [i, task] of tasks.entries()) {
      const routes = schedule(task, baseline);
      const shift = (n + i) % arms.length;
      for (const arm of [...arms.slice(shift), ...arms.slice(0, shift)]) {
        const calls = [];
        for (const tier of routes[arm]) {
          const response = invoke(task, tier);
          calls.push({
            tier,
            pass: task.grade(response.answer),
            ms: response.ms,
            usd: response.knownCost ? response.reportedUsd : null,
            tokens: response.knownUsage ? response.totalTokens : null
          });
          if (calls.at(-1).pass) break;
        }
        rows.push({ id: task.id, trial: n, arm, calls, passed: calls.at(-1).pass });
      }
    }
  }
  const before = new Set(rows.filter((r) => r.arm === 'before' && r.passed).map((r) => r.id + '/' + r.trial));
  const summary = arms.map((arm) => {
    const runs = rows.filter((r) => r.arm === arm);
    const calls = runs.flatMap((r) => r.calls);
    const sum = (k) => (calls.every((c) => Number.isFinite(c[k])) ? calls.reduce((s, c) => s + c[k], 0) : null);
    const passed = runs.filter((r) => r.passed).length;
    const usd = sum('usd');
    return {
      arm,
      tasks: runs.length,
      passed,
      firstPass: runs.filter((r) => r.calls[0].pass).length,
      escalated: runs.filter((r) => r.calls.length > 1).length,
      regressions: runs.filter((r) => !r.passed && before.has(r.id + '/' + r.trial)).length,
      requiresAttention: runs.length - passed,
      ms: sum('ms'),
      tokens: sum('tokens'),
      reportedUsd: usd,
      usdPerPass: passed && usd != null ? usd / passed : null
    };
  });
  return { summary, rows };
}

if (isMain(import.meta.url)) {
  const str = { type: 'string' };
  const { values: v } = parseArgs({
    options: { baseline: str, live: { type: 'boolean' }, suite: str, trials: str, limit: str }
  });
  const baseline = v.baseline
    ? (await import(pathToFileURL(resolve(v.baseline, 'src/aunx.js')).href)).suggestRoute
    : suggestRoute;
  if (typeof baseline !== 'function') throw new Error('Missing baseline classifier');
  const suite = v.suite || 'all';
  const tasks = suite === 'original' ? TASKS : cases().filter((t) => suite === 'all' || suite === t.split);
  const trials = Number(v.trials || 1);
  const limit = Number(v.limit ?? tasks.length);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > tasks.length ||
    !Number.isInteger(trials) ||
    trials < 1 ||
    trials > 10
  ) {
    throw new Error('Check --suite all|original|development|held-out, --limit and --trials 1..10');
  }
  const selected = tasks.slice(0, limit);
  const plans = selected.map((t) => ({ id: t.id, ...schedule(t, baseline) }));
  const changed = plans.filter((p) => p.before[0] !== p.after[0]).length;
  const maxCalls = trials * plans.reduce((a, p) => a + 4 + p['after-retry'].length, 0);
  const report = { mode: v.live ? 'live' : 'plan only', suite, changed, maxCalls, trials, plans };
  if (v.live) {
    if (!v.limit) throw new Error('Live calls require an explicit --limit');
    const result = compare(selected, baseline, trials, (task, tier) => {
      const cwd = scratch();
      try {
        const start = Date.now();
        const value = callClaude({
          bin: 'claude',
          prompt: task.prompt,
          family: MODEL_POLICY.tiers[tier].family,
          cwd,
          env: process.env
        });
        return { ...value, ms: Date.now() - start };
      } finally {
        clean(cwd);
      }
    });
    Object.assign(report, result);
  }
  console.log(JSON.stringify(report, null, 2));
}
