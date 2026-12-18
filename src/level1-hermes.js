import { lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readRegularFile } from './bounded-file.js';

// This file describes a few existing options. Never import a Hermes profile,
// query a provider or use an option name as evidence of subscription coverage.
const MAX_BYTES = 8192;
const tiers = ['fast', 'standard', 'deep'];
const fail = message => { throw new Error('Level 1 Hermes map: ' + message); };
const fields = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const plain = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && !value.includes('..');
const sensitive = /^(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|api[_-]?key|bearer|secret|token|password)/i;
const aliasOk = value => plain(value) && !sensitive.test(value) && value.length <= 64 && !['constructor', 'prototype'].includes(value);
function modelOk(value) {
  if (typeof value !== 'string' || value.length > 128) return false;
  if (/^(?:auto|inherit|unknown|none|null)$/i.test(value)) return false;
  const parts = value.split('/');
  return parts.length <= 3 && parts.every(part => plain(part) && !sensitive.test(part));
}

function readRoutes(path) {
  if (typeof path !== 'string' || !path || path === '-' || /[\x00-\x1f\x7f-\x9f]/.test(path)) fail('supply a regular JSON file path');
  const absolute = resolve(path);
  for (let dir = dirname(absolute); ; dir = dirname(dir)) {
    if (!lstatSync(dir).isDirectory()) fail('use a canonical directory without symlinks');
    if (dir === dirname(dir)) break;
  }
  const bytes = readRegularFile(absolute, MAX_BYTES);
  let text, data;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    data = JSON.parse(text);
  } catch { fail('expected valid UTF-8 JSON'); }
  if (!fields(data, ['harness', 'backend', 'routes']) || data.harness !== 'hermes' || data.backend !== 'model_map') {
    fail('supply only harness "hermes", backend "model_map" and routes');
  }
  const { routes } = data;
  if (!Array.isArray(routes) || !routes.length || routes.length > tiers.length) fail('supply one to three routes');
  const seen = new Set();
  const names = new Set();
  for (const route of routes) {
    if (!fields(route, ['tier', 'alias', 'model'])) fail('each route requires only tier, alias and model');
    if (!tiers.includes(route.tier) || seen.has(route.tier)) fail('use each of fast, standard and deep at most once');
    if (!aliasOk(route.alias) || names.has(route.alias)) fail('expected a distinct plain option alias of at most 64 characters');
    if (!modelOk(route.model)) fail('expected an exact model ID of at most 128 characters with at most three components');
    seen.add(route.tier);
    names.add(route.alias);
  }
  // JSON.parse keeps only the last duplicate key. No accepted string above
  // contains a colon, so each colon must correspond to one validated field.
  if (text.split(':').length - 1 !== 3 + 3 * routes.length) fail('duplicate JSON field');
  return routes;
}

function covered(models, tier, model) {
  if (!Array.isArray(models)) return false;
  const matches = models.filter(row => row?.id === model);
  if (matches.length !== 1) return false;
  const [row] = matches;
  return row.access === 'included' && !row.metered && !row.hidden && (!row.tier || row.tier === tier);
}

// level1.models is the sanitized result of readLevel1Roster. Only --included
// sets access to included. The map cannot override exclusions in that roster.
export function resolveHermesMap(path, level1) {
  if (path == null) return level1;
  if (level1?.harness !== 'hermes' || !Array.isArray(level1.models)) fail('requires a Level 1 Hermes roster');
  const assignments = { fast: {}, standard: {}, deep: {} };
  const warnings = [...(level1.warnings || [])];
  for (const { tier, alias, model } of readRoutes(path)) {
    if (covered(level1.models, tier, model)) assignments[tier] = { model, alias };
    else warnings.push('Hermes ' + tier + ' stays inline. No matching included model for this tier.');
  }
  warnings.push('Hermes model_map advice only. Confirm the current options, providers and fallback coverage in the active profile.');
  return { ...level1, assignments, hermes: { backend: 'model_map' }, warnings };
}

export function hermesChoice(level1, tier) {
  if (level1?.harness !== 'hermes' || level1.hermes?.backend !== 'model_map' || !tiers.includes(tier)) return null;
  const { alias, model } = level1.assignments?.[tier] || {};
  return aliasOk(alias) && modelOk(model) && covered(level1.models, tier, model) ? { alias, model } : null;
}

export function hermesAdvice(level1) {
  if (level1?.harness !== 'hermes' || level1.hermes?.backend !== 'model_map') return '';
  const lines = [];
  for (const tier of tiers) {
    const choice = hermesChoice(level1, tier);
    if (!choice) continue;
    const { alias, model } = choice;
    lines.push('- For the ' + tier + ' tier use `"option":"' + alias + '"` to request `' + model + '`.');
  }
  if (!lines.length) return 'Keep all work inline. No Hermes model_map option has confirmed coverage for its tier.';
  return [
    'Use only the active Hermes `model_map` options below. Confirm each option still selects the stated model and provider.',
    'Check coverage for its effort, speed and every fallback. If a tier, option or approval is missing or uncertain, keep that task inline.',
    'For authorized delegation, put the real goal and scope in `delegate_task` under `tasks[].goal` and `tasks[].context`. ' +
      'Set `tasks[].option` on every task using the matching field below. Never omit it to try the default.',
    ...lines,
    'Wait for completion and inspect the returned route label, provider, model and fallback status. Report any mismatch or refusal before retrying.'
  ].join('\n') + '\n';
}
