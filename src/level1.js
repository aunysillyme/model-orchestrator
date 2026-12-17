import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readRegularFile, MANIFEST_BYTE_CAP } from './bounded-file.js';
import { MODEL_POLICY } from './catalog.js';
import { preflight } from './install/paths.js';

const hermesFiles = ['.hermes.md', 'HERMES.md', 'AGENTS.override.md', 'AGENTS.md', 'CLAUDE.md'];

export function rulesTarget(ai, project) {
  if (!['hermes', 'codex'].includes(ai.id)) return ai.rulesFile;
  const candidates = ai.id === 'codex' ? ['AGENTS.override.md'] : hermesFiles;
  for (const rel of candidates) {
    if (!existsSync(join(project, rel))) continue;
    const problems = preflight([{ rel }], project);
    if (problems.length) throw Object.assign(new Error(problems.join('\n')), { code: 'PREFLIGHT' });
    const content = readRegularFile(join(project, rel), MANIFEST_BYTE_CAP);
    if (rel !== 'AGENTS.override.md' || content.toString('utf8').trim()) return rel;
  }
  if (ai.id === 'codex') return 'AGENTS.md';
  // Don't shadow existing Cursor context with a new higher-priority file.
  if (['.cursorrules', '.cursor/rules'].some(rel => existsSync(join(project, rel)))) return null;
  return 'HERMES.md';
}

// Project capabilities must not affect ranking in multi-client setups.
export function level1Setup(opts) {
  const ai = opts.primary;
  if (opts.level !== 1 || !ai?.level1) return opts;
  const { level1, ...base } = ai;
  const primary = { ...base, ...level1, facts: { ...ai.facts, ...level1.facts } };
  if (opts.rulesTarget !== undefined) primary.rulesFile = opts.rulesTarget;
  return { ...opts, primary, selected: (opts.selected || [ai]).map(item => item.id === ai.id ? primary : item) };
}

export function tierAssignments(opts) {
  const { models, level1 } = opts;
  return Object.fromEntries(Object.keys(MODEL_POLICY.tiers).map(tier => {
    const model = models?.tiers[tier]?.value;
    return [tier, model ? { model } : level1?.assignments[tier] || {}];
  }));
}

export function assignmentLabel(assignment) {
  return [assignment?.model, assignment?.effort].filter(Boolean).join(' / ');
}

export const discovery = {
  'claude-code': 'Use /status, /usage and /model. Check extra usage, model aliases and worker overrides.',
  codex: 'Check /status and /model. Import visible models and effort choices from codex debug models with --roster.',
  agy: 'Check /usage and agy models. Confirm worker aliases flash or pro separately.',
  hermes: 'Check /model, the delegation backend, provider and shared worker, and hermes fallback list.',
  grok: 'Check the signed-in model picker and your usage limits.'
};

export function scopeAdvice(primary) {
  if (!primary.rulesFile) {
    return 'Stay in this client. Confirm coverage and limits in its picker and account. Ask before any extra call or paid fallback. ' +
      'Keep current settings when unsure. Report the requested model and what the client actually shows.';
  }
  const worker = primary.id === 'hermes'
    ? 'Hermes delegate_task shares the configured worker. Keep its provider, model and fallbacks unchanged. Verify all before delegation.'
    : primary.facts.agentDefinitions
      ? 'Check the loaded worker definition against the requested route before delegating. Inherited models and aliases can change.'
      : 'Select the model manually in this session if the picker and account allow it.';
  return [
    `Stay inside ${primary.name}. ${discovery[primary.id] || 'Check the model picker and account limits.'}`,
    worker,
    'Use only confirmed included models and supported effort levels. Visibility alone proves no coverage.',
    'When coverage is uncertain, keep work in this session. Ask before any additional call, fallback or paid use.',
    'Refresh after account, plan or model changes. Report the requested model and any model the client actually shows separately.'
  ].join(' ');
}
