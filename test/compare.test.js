import test from 'node:test';
import assert from 'node:assert/strict';
import { cases, compare, schedule } from '../proof/scripts/compare.js';
import { suggestRoute } from '../src/aunx.js';
test('benchmark pairs five arms, includes retry costs, and keeps unknown spend unknown', () => {
  const tasks = cases();
  assert.equal(new Set(tasks.map((t) => t.id)).size, 200);
  assert.equal(tasks.filter((t) => t.split === 'held-out').length, 40);
  assert.deepEqual(
    tasks.map((t) => schedule(t)),
    cases().map((t) => schedule(t))
  );
  const task = tasks[0];
  assert.equal(task.grade({ value: [-1, 1, 2, 12] }), true);
  const result = compare([task], suggestRoute, 2, (_, tier) => ({
    answer: tier === 'fast' ? null : { value: [-1, 1, 2, 12] },
    ms: 1,
    knownCost: tier !== 'deep',
    reportedUsd: 1,
    knownUsage: true,
    totalTokens: 10
  }));
  assert.equal(result.rows.length, 10);
  const after = result.summary.find((s) => s.arm === 'after-retry');
  assert.equal(after.passed, 2);
  assert.equal(after.firstPass, 0);
  assert.equal(after.escalated, 2);
  assert.equal(after.tokens, 40);
  assert.equal(after.usdPerPass, 2);
  assert.equal(result.summary[0].reportedUsd, null);
});
