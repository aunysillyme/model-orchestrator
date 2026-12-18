import { resolveHermesMap } from './level1-hermes.js';
import { MODEL_POLICY } from './catalog.js';
import { EFFORTS, readLevel1Roster } from './level1-roster.js';

const TIERS = ['fast', 'standard', 'deep'];
const CLAUDE = Object.fromEntries(Object.entries(MODEL_POLICY.tiers).map(([tier, rule]) => [rule.family, tier]));
const AGY = { flash: 'fast', pro: 'deep' };

// Use only advertised levels. A sole covered model can serve several jobs
// without assuming another model is cheaper or available by subscription.
function effortFor(row, tier) {
  const levels = row.efforts;
  if (!levels?.length) return undefined;
  if (tier === 'fast') return levels[0];
  if (tier === 'deep') return levels.at(-1);
  return row.defaultEffort ?? (levels.includes('medium') ? 'medium' : levels[Math.floor(levels.length / 2)]);
}

function assignment(row, tier) {
  const effort = effortFor(row, tier);
  return { model: row.id, ...(effort ? { effort } : {}) };
}

function selectCodex(rows, tier, warnings) {
  const tagged = rows.filter(row => row.tier === tier);
  let candidates = tagged.length ? tagged : rows.filter(row => !row.tier);
  if (!candidates.length) return {};
  if (candidates.length > 1 && !tagged.length) {
    // Prefer an unambiguous worker with the lowest / highest available
    // effort. Where tied, prefer the client's designated default.
    if (tier !== 'standard') {
      const levels = EFFORTS.filter(level => candidates.some(row => row.efforts.includes(level)));
      const preferred = tier === 'fast' ? levels[0] : levels.at(-1);
      candidates = candidates.filter(row => row.efforts.includes(preferred));
    }
    const defaults = candidates.filter(row => row.isDefault);
    if (defaults.length === 1) candidates = defaults;
  }
  if (candidates.length !== 1) {
    warnings.push('Ambiguous Codex ' + tier + ' choice. Supply one included model for this tier in the normalized roster.');
    return {};
  }
  return assignment(candidates[0], tier);
}

function nativeAliases(rows, aliases, assignments) {
  for (const row of rows) {
    if (!Object.hasOwn(aliases, row.id)) throw new Error('Level 1: confirm a supported worker alias from ' + Object.keys(aliases).join(', '));
    const tier = aliases[row.id];
    if (row.tier && row.tier !== tier) throw new Error('Level 1: alias conflicts with its supported tier');
    if (aliases === CLAUDE) {
      if (row.efforts?.some(value => !['low', 'medium', 'high', 'xhigh', 'max'].includes(value))) {
        throw new Error('Level 1: expected supported Claude Code effort levels');
      }
      assignments[tier] = assignment(row, tier);
    } else {
      assignments[tier] = { model: row.id };
    }
  }
}

/**
 * Read a user-selected roster only. No client launch, network, credentials or
 * project writes. The two comma-separated flags are separate from discovery.
 * @param {string} harness
 * @param {{roster?: string|Uint8Array, included?: string, metered?: string, hermesMap?: string}} [options]
 */
export function resolveLevel1Models(harness, { roster, included, metered, hermesMap } = {}) {
  if (!['claude-code', 'codex', 'agy', 'hermes', 'grok'].includes(harness)) throw new Error('Level 1: unsupported harness for model choices');
  const models = readLevel1Roster(harness, { roster, included, metered });
  /** @type {Record<'fast'|'standard'|'deep', {model?: string, effort?: string}>} */
  const assignments = { fast: {}, standard: {}, deep: {} };
  const warnings = [];
  const eligible = models.filter(row => row.access === 'included');
  if (!eligible.length) warnings.push('No confirmed included models. Check coverage in this session before delegating. No model pinned.');
  if (models.some(row => row.access === 'metered')) warnings.push('Metered choices excluded. Check the active provider and any fallback before use.');

  if (hermesMap != null) return resolveHermesMap(hermesMap, { harness, models, assignments, warnings });
  if (harness === 'claude-code') {
    nativeAliases(eligible, CLAUDE, assignments);
  } else if (harness === 'agy') {
    nativeAliases(eligible.filter(row => Object.hasOwn(AGY, row.id)), AGY, assignments);
    if (models.some(row => !Object.hasOwn(AGY, row.id))) {
      warnings.push('Antigravity session IDs cannot set worker tiers. Confirm flash or pro separately. Normal coding inherits the parent.');
    }
  } else if (harness === 'codex') {
    const supported = eligible.filter(row => row.efforts?.length);
    if (supported.length !== eligible.length) {
      warnings.push('Codex model missing supported effort levels. Supply a roster with efforts for each included model before pinning it.');
    }
    for (const tier of TIERS) assignments[tier] = selectCodex(supported, tier, warnings);
  } else if (harness === 'hermes') {
    if (eligible.length > 1) throw new Error('Level 1: confirm only one existing Hermes worker model');
    if (eligible.length) assignments.fast = { model: eligible[0].id };
    warnings.push('Hermes advisory only. Check the existing shared worker, provider and fallbacks. Keep coding and planning in the main session.');
  } else {
    warnings.push('Grok advisory only. Check existing agent choices. Project rules cannot change the user model settings.');
  }
  return { harness, models, assignments, warnings };
}
