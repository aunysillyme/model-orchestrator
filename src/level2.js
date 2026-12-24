// Shared, offline Level 2 planning. Never read vendor configuration or run a client.
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { badRouteValue, laneConfig, LANE_FLAGS, validOpenCodeModel } from '../bin/cli-run.mjs';
import { readRegularFile, MANIFEST_BYTE_CAP } from './bounded-file.js';
import { preflight, realRoot } from './install/paths.js';
import { byId } from './catalog.js';

const record = value => value && typeof value === 'object' && !Array.isArray(value);

export function readReport(path, label) {
  const input = readRegularFile(path, MANIFEST_BYTE_CAP);
  let data;
  try { data = JSON.parse(input.toString('utf8')); } catch { /* refuse without repeating the input */ }
  if (!record(data)) throw new Error('Expected a JSON object for ' + label);
  return data;
}

function checkedPins(path, enabled) {
  const pins = readReport(path, '--pins');
  for (const [lane, d] of Object.entries(pins)) {
    if (!enabled.includes(lane)) throw new Error('--pins must name only selected runner lanes. Check bin/lanes.json or use claude for Claude Code.');
    if (d === null) continue; // Clear exactly one selected lane.
    if (!record(d) || !Object.keys(d).length || Object.keys(d).some(key => !['model', 'provider', 'effort'].includes(key)) ||
      ('model' in d && (lane === 'opencode' ? !validOpenCodeModel(d.model) : badRouteValue('model', d.model))) ||
      ('provider' in d && (!LANE_FLAGS[lane].provider || !d.model || badRouteValue('provider', d.provider))) ||
      ('effort' in d && (!LANE_FLAGS[lane].effort || badRouteValue('effort', d.effort) || d.effort.startsWith('auto')))) {
      throw new Error('Invalid --pins entry for ' + lane + '. Check model ID, supported effort and provider. Hermes provider requires a model.');
    }
  }
  return pins;
}

export function planPins(setup, previous, path, force) {
  const { selected, project, dir } = setup;
  const enabled = selected.filter(ai => ai.facts.cliRun).map(ai => ai.bin);
  const pins = path ? checkedPins(path, enabled) : {};
  const prior = {};
  if (previous?.generator === 'model-orchestrator' && typeof previous.dir === 'string' && typeof previous.project === 'string'
    && realRoot(previous.dir).root === realRoot(dir).root && realRoot(previous.project).root === realRoot(project).root
    && Array.isArray(previous.ais) && previous.level >= 2) {
    const problems = preflight([{ rel: join('bin', 'lanes.json') }], dir);
    if (problems.length) throw new Error(problems.join('\n'));
    const config = laneConfig(join(dir, 'bin'));
    if (!config && !force) throw new Error('Check malformed bin/lanes.json before refreshing. Preserve your intended pins and enabled clients.');
    for (const [lane, value] of Object.entries(config?.defaults || {})) {
      if (config.enabled.includes(lane) && previous.ais.some(id => byId[id]?.bin === lane)) {
        prior[lane] = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null));
      }
    }
  }
  const defaults = {};
  for (const ai of selected.filter(a => a.facts.cliRun)) {
    const lane = ai.bin;
    const choice = Object.hasOwn(pins, lane) ? pins[lane] : !force && prior[lane];
    const auto = setup.effortAuto?.includes(ai.id) && !Object.hasOwn(pins, lane);
    const pin = { ...choice };
    if (auto) pin.effort = 'auto';
    else if (pin.effort === 'auto') delete pin.effort;
    if (Object.keys(pin).length) defaults[lane] = pin;
  }
  return { defaults, prior };
}

export function describeClients(selected, primary, roles, config, detected) {
  return selected.map(ai => {
    const lane = ai.facts.cliRun ? ai.bin : null;
    const enabled = !!lane && config.enabled.includes(lane);
    const { model = null, effort = null, provider = null } = config.defaults[lane] || {};
    const assigned = Object.entries(roles).filter(([, r]) => r.ai === ai.id).map(([id]) => id);
    const lead = primary.id === ai.id;
    const needsPin = !lead && lane === 'opencode' && !model;
    const present = detected.has(ai.id);
    const reason = !lane ? 'manual' : !enabled ? 'disabled' : !present ? 'missing' : needsPin ? 'needs-model'
      : !lead && provider && !model ? 'needs-model' : !lead && !assigned.length ? 'idle' : 'unchecked';
    const next = { manual: 'Follow the manual or local setup and confirm its limits.',
      disabled: 'Check selection and the installed runner before re-enabling.',
      missing: 'Check the executable on PATH, then sign in separately.',
      'needs-model': 'Pin an approved model with --pins or supply --model for one approved call.',
      idle: 'No assigned task. Keep this client idle.',
      unchecked: 'Confirm sign-in, actual provider, model, coverage, tool permissions and quota before use.' }[reason];
    return {
      id: ai.id, lane, detected: present, enabled, assigned: !!assigned.length, roles: assigned, model, effort,
      provider: ai.id === 'opencode' && model ? model.split('/')[0] : provider,
      billing: ai.facts.billing, coverage: 'unknown', callable: 'unknown', state: reason, next
    };
  });
}

export function previewLevel2(setup, files, previous, effects) {
  const manifest = JSON.parse(files.find(file => file.rel === 'MANIFEST.json').content);
  const { primary, selected, detected } = setup;
  const { roles, level2, project, dir, ais } = manifest;
  const clients = describeClients(selected, primary, roles, level2, detected);
  const changes = [];
  const changed = (field, before, after) => {
    if (!isDeepStrictEqual(before, after)) changes.push({ field, before, after });
  };
  if (previous?.project === project && previous?.dir === dir) {
    changed('primary', previous.primary, manifest.primary);
    changed('ais', previous.ais, ais);
    changed('tools', previous.tools || [], manifest.tools);
    changed('rulesFile', previous.level2?.rulesFile ?? previous.level1?.rulesFile ?? null, level2.rulesFile);
    for (const id of new Set([...Object.keys(previous.roles || {}), ...Object.keys(roles)])) {
      const before = previous.roles?.[id]?.ai;
      changed('roles.' + id, Object.hasOwn(byId, before) ? before : null, roles[id]?.ai ?? null);
    }
  }
  const prior = setup.pins?.prior || {};
  for (const lane of new Set([...Object.keys(prior), ...Object.keys(level2.defaults)])) {
    changed('defaults.' + lane, prior[lane] || null, level2.defaults[lane] || null);
  }
  return {
    level: 2, dryRun: true, project, dir, ais, primary: primary.id, rulesFile: level2.rulesFile,
    activation: setup.applySnippets && primary.rulesFile ? 'automatic' : 'manual',
    projectChanges: files.filter(file => file.root === 'project').map(file => ({ path: file.rel,
      action: file.retireActivation ? 'retire' : file.applySnippet ? 'merge' : 'plan' })),
    coordinator: clients.find(item => item.id === primary.id), workers: clients.filter(item => item.id !== primary.id),
    roles, changes, effects, loaded: 'unknown', liveCalls: 0
  };
}

export function printLevel2Plan(report) {
  console.log('\nCoordinator: ' + report.primary + ' | ' + (report.rulesFile || 'manual instructions') + ' → ROUTING.md');
  for (const w of report.workers) {
    console.log('  ' + w.id + ' | ' + (w.roles.join(', ') || 'no CLI job') + ' | ' + w.state +
      ' | ' + [w.provider, w.model, w.effort].filter(Boolean).join(' ') + ' | ' + w.billing + ', coverage unknown');
    if (w.state !== 'unchecked') console.log('    ' + w.next);
  }
  for (const c of report.changes) console.log('  Change ' + c.field + ': ' + JSON.stringify(c.before) + ' → ' + JSON.stringify(c.after));
  console.log('No worker started. Check the active rule, provider, model and cost before dispatch. After setup run --verify --json.');
}
