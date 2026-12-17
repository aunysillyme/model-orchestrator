import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODEL_POLICY } from './catalog.js';
import { TEMPLATES } from './install/shared.js';
import { render } from './render.js';

const roots = new Map([['claude-code', '.claude'], ['agy', '.agents'], ['codex', '.codex']]);
const efforts = {
  'claude-code': ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'],
  agy: []
};

// The caller selects approved models. Check the values again at the point
// where they become native configuration. No other roster fields pass through.
function pinFor(harness, assignment) {
  const { model, effort } = assignment ?? {};
  if (model === undefined && effort === undefined) return {};
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(model) || model.includes('..')) {
    throw new Error('Level 1 agents: expected a plain model ID');
  }
  if (harness === 'agy' && !['inherit', 'flash', 'pro'].includes(model)) {
    throw new Error('Level 1 agents: Antigravity subagents accept only inherit, flash or pro');
  }
  if (effort !== undefined && !efforts[harness].includes(effort)) throw new Error('Level 1 agents: unsupported effort for ' + harness);
  return { model, ...(effort !== undefined ? { effort } : {}) };
}

function codexAgent(template, pin) {
  // Keep the source TOML usable on its own. Custom agents inherit the parent's
  // permissions. A read-only brief constrains behavior by instruction.
  if (!pin.model) return template;
  const settings = ['model = ' + JSON.stringify(pin.model)];
  if (pin.effort) settings.push('model_reasoning_effort = ' + JSON.stringify(pin.effort));
  return settings.join('\n') + '\n' + template;
}

function markdownAgent(template, harness, pin) {
  let text = template.replace(/^model: .*\n/m, '');
  if (harness === 'agy') {
    // The shared builder allows auto-execution at higher levels. At Level 1
    // leave shell approval with the owner, even for routine build checks.
    text = text.replace(/^commandExecutionPolicy: .*$/m, 'commandExecutionPolicy: off')
      .replace(/^(Tier: [^.]+\.).*$/m, '$1 Inherit the parent model and confirm its availability before starting work.')
      .replace('writes code, edits files and runs the required checks.', 'edits files and returns required commands to the owner for approval.')
      .replace(/; command execution disabled; read-only tools\./, '. Use only authorized read-only tools.')
      .replace('Command execution is disabled by `commandExecutionPolicy: off`.', 'Do not run commands.');
    if (!/^commandExecutionPolicy: off$/m.test(text)) throw new Error('Level 1 agents: missing Antigravity command policy');
  }
  if (!pin.model) return text;
  // A pinned model may not support the original role's effort. In that case
  // omit it rather than forcing an unverified level on the selected model.
  if (harness === 'claude-code') {
    text = text.replace(/^effort: .*\n/m, pin.effort ? 'effort: ' + pin.effort + '\n' : '');
  }
  // Preserve bare Claude identifiers for the snapshot checker. Quote YAML
  // scalars whose spelling could otherwise decode as a number, bool or null.
  const value = /^(?:[0-9]|(?:true|false|yes|no|on|off|null|y|n)$)/i.test(pin.model) ? JSON.stringify(pin.model) : pin.model;
  return text.replace(/^---\n/, '---\nmodel: ' + value + '\n')
    .replace(/^(Tier: [^.]+\.).*$/m, '$1 Confirm the active model before starting work.');
}

// One project-scoped definition per catalog role. Consume the same tier
// membership as the Claude snapshot checker without assuming any model family.
export function level1Agents(harness, assignments = {}) {
  const root = roots.get(harness);
  if (!root) return [];
  const ext = harness === 'codex' ? '.toml' : '.md';
  return Object.entries(MODEL_POLICY.tiers).flatMap(([tier, policy]) => {
    const pin = pinFor(harness, assignments[tier]);
    return policy.agents.map(id => {
      const file = id + ext;
      const template = render(readFileSync(join(TEMPLATES, 'agents', harness, file), 'utf8'), {});
      const content = harness === 'codex' ? codexAgent(template, pin) : markdownAgent(template, harness, pin);
      return { id, path: root + '/agents/' + file, content, tier, ...pin };
    });
  });
}
