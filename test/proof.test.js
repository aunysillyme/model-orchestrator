import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AIS, CATALOG_MODELS, PROVIDERS, providerById } from '../src/catalog.js';
import { readResults, ROOT, validateResults } from '../proof/scripts/lib.js';
import { proofMarkdown } from '../proof/scripts/render.js';

test('proof/results.json has complete current measurements and runnable source paths', () => {
  const data = readResults();
  assert.deepEqual(validateResults(data), []);
  for (const item of data.entries) {
    if (item.kind === 'author-setup' && item.script === 'author setup, re-measured locally') continue;
    assert.ok(existsSync(join(ROOT, item.script)), item.script);
  }
});

test('author-setup measurements accept a local source label without weakening reproducible script checks', () => {
  const data = readResults();
  const item = data.entries[0];
  item.kind = 'author-setup';
  item.script = 'author setup, re-measured locally';
  assert.deepEqual(validateResults(data), []);
  const page = proofMarkdown(data);
  assert.ok(page.includes("measured on the author's setup"));
  assert.ok(page.includes('| author setup, re-measured locally |'));
  assert.ok(page.includes('Source: author setup, re-measured locally.'));
  assert.ok(!page.includes('../author setup, re-measured locally'));
  item.kind = 'reproducible';
  assert.ok(validateResults(data).some(e => e.includes('script must name a proof script')));
  item.kind = 'author-setup';
  item.script = 'unverified source';
  assert.ok(validateResults(data).some(e => e.includes('script must name a proof script')));
});

test('an expired figure never fails validation; a future date still does', () => {
  const data = readResults();
  assert.deepEqual(validateResults(data, new Date('9999-01-01')), []);
  const broken = structuredClone(data);
  broken.entries[0].expiresAt = '2000-01-01';
  assert.ok(!validateResults(broken).some(e => e.includes('expired')));
  broken.entries[0].measuredAt = '9999-01-01';
  assert.ok(validateResults(broken).some(e => e.includes('future')));
  broken.entries[0].sampleSize = 0;
  assert.ok(validateResults(broken).some(e => e.includes('sample size')));
});

test('proof page is generated from results.json with dates beside every figure', () => {
  assert.equal(readFileSync(join(ROOT, 'proof', 'README.md'), 'utf8'), proofMarkdown(readResults()));
});

test('each gateway provider has dated evidence and reports upcoming or expired reviews', () => {
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  const sources = [...PROVIDERS, ...AIS.filter(ai => ai.gatewayModel)];
  for (const { id, modelsChecked, modelsExpires, modelsSource } of sources) {
    assert.match(modelsSource, /^https:\/\//, id);
    for (const date of [modelsChecked, modelsExpires]) {
      assert.match(date, /^\d{4}-\d{2}-\d{2}$/, id);
      assert.equal(new Date(date).toISOString().slice(0, 10), date, id);
    }
    assert.ok(modelsChecked <= today && modelsChecked < modelsExpires, id);
    if (modelsExpires <= soon) {
      const status = modelsExpires < today ? 'expired' : 'expires';
      console.warn(`${id} model snapshot ${status} ${modelsExpires}. Recheck ${modelsSource}`);
    }
  }
  assert.ok(sources.some(p => p.modelsChecked === CATALOG_MODELS.measuredAt && p.modelsExpires === CATALOG_MODELS.expiresAt));
});

test('Google gateway review is due before the announced fast model rate change', () => {
  const google = providerById.google;
  assert.match(google.pricingNote, /google-fast.*January 1, 2027/);
  assert.match(google.pricingSource, /^https:\/\/aistudio\.google\.com\/docs\/pricing/);
  assert.ok(google.modelsExpires < '2027-01-01');
});

test('proof fixtures include passing controls and assert exact failure codes', async () => {
  const { measureMissingResults } = await import('../proof/scripts/missing-results.js');
  const { measureGate } = await import('../proof/scripts/check-gate.js');
  for (const measure of [measureMissingResults, measureGate]) {
    const result = measure();
    assert.equal(result.value, result.sampleSize);
  }
});

test('routing A/B harness routes tasks with aunx route, rejects fixture writes, and passes offline', async () => {
  const { measureRoutingAbFixture, routeForTask, TASKS } = await import('../proof/scripts/routing-ab.js');
  const tiers = TASKS.map(t => routeForTask(t).tierCfg.label);
  assert.equal(tiers.filter(t => t === 'cheap model').length, 4, tiers.join(', '));
  assert.equal(tiers.filter(t => t === 'working model').length, 1, tiers.join(', '));
  assert.equal(tiers.filter(t => t === 'planning model').length, 1, tiers.join(', '));
  const blocked = spawnSync(process.execPath, [join(ROOT, 'proof', 'scripts', 'routing-ab.js'), '--write'], {
    encoding: 'utf8'
  });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /--write requires --live/);
  const item = measureRoutingAbFixture();
  assert.equal(item.id, 'routing-ab-cost-pct');
  assert.equal(item.sampleSize, 6);
  assert.match(item.method, /^Synthetic offline fixture/);
  assert.ok(item.overhead.routeTableBytes >= 1500, `route table bytes: ${item.overhead.routeTableBytes}`);
  assert.equal(item.control.passed, 6);
  assert.equal(item.routed.passed, 6);
  assert.ok(item.routed.listUsd < item.control.listUsd, 'routed list cost must stay below unrouted control on fixture');
  assert.ok(item.value < 0, `expected negative percent change, got ${item.value}`);
  const data = readResults();
  data.entries = [...data.entries.filter(e => e.id !== item.id), { ...item, kind: 'author-setup' }];
  assert.deepEqual(validateResults(data), []);
});
