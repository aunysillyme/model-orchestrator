import { rulesTarget } from './level1.js';
import { realRoot } from './install/paths.js';
import { AIS } from './catalog.js';

export const START = '<!-- model-orchestrator:start -->';
export const END = '<!-- model-orchestrator:end -->';
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

// Shared by upgrades and uninstall: persisted ownership is untrusted input.
export function validateActivationOwnership(key, ownership) {
  const relative = typeof key === 'string' && key.startsWith('[project] ') ? key.slice('[project] '.length) : '';
  if (!relative || /[\\:\x00-\x1f\x7f]/.test(relative) || relative.split('/').some((part) => !part || part === '.' || part === '..')
      || !object(ownership) || typeof ownership.created !== 'boolean') return `invalid activation ownership: ${key}`;
  if (ownership.kind === 'rules') {
    if (!digest(ownership.blockHash) || !['', '\n', '\n\n', '\r\n', '\r\n\r\n'].includes(ownership.addedPrefix) || !['', '\n',
       '\r\n'].includes(ownership.addedSuffix)) return `invalid rules ownership: ${key}`;
  } else if (ownership.kind === 'hooks') {
    if (!Array.isArray(ownership.hooks) || typeof ownership.hadHooks !== 'boolean' || !Array.isArray(ownership.originalEvents)
        || ownership.originalEvents.some((event) => typeof event !== 'string')
        || ownership.hooks.some((record) => !object(record) || typeof record.event !== 'string' || !object(record.group) ||
           !object(record.hook))) return `invalid hook ownership: ${key}`;
  } else if (ownership.kind === 'mcp') {
    if (ownership.key !== 'mcpServers' || !object(ownership.servers) || typeof ownership.hadKey !== 'boolean') return `invalid MCP ownership: ${key}`;
  } else return `unknown activation ownership: ${key}`;
  return null;
}

// Apply project precedence to the coordinator only. Never change the catalog
// facts used for role ranking, or teach a worker to coordinate.
export function level2Setup(opts) {
  const { primary, project, level } = opts;
  if (level !== 2 || !primary) return opts;
  const rulesFile = primary.id === 'grok' ? 'AGENTS.md'
    : project ? rulesTarget(primary, project) : primary.id === 'hermes' ? 'HERMES.md' : primary.rulesFile;
  return primary.rulesFile === rulesFile ? opts : { ...opts, primary: { ...primary, rulesFile } };
}

const refuse = message => Object.assign(new Error(message), { code: 'PREFLIGHT' });
const allowedRules = new Set([...AIS.map(ai => ai.rulesFile).filter(Boolean), 'AGENTS.override.md', 'HERMES.md', '.hermes.md']);

// A primary change can move the active block between files, reuse the same
// file, or leave Claude's hook registrations active in another client.
export function checkLevel2Activation({ level, primary, project, dir, applySnippets }, previous) {
  if (level !== 2 || !previous?.activation) return [];
  if (typeof previous.project !== 'string' || realRoot(previous.project).root !== realRoot(project).root) return [];
  if (previous.generator !== 'model-orchestrator' || typeof previous.dir !== 'string' || realRoot(previous.dir).root !== realRoot(dir).root
    || !object(previous.activation)) throw refuse('Cannot verify previous activation ownership. Check the original --project and --dir.');
  const retire = [];
  for (const [key, owned] of Object.entries(previous.activation)) {
    const problem = validateActivationOwnership(key, owned);
    if (problem) throw refuse(problem);
    if (owned.kind === 'mcp') continue;
    const rel = key.slice('[project] '.length);
    if (owned.kind === 'rules' ? !allowedRules.has(rel) : rel !== '.claude/settings.json') {
      throw refuse(`Unexpected activation ownership for ${key}. Review the prior installation.`);
    }
    const keep = owned.kind === 'rules' ? rel === primary?.rulesFile : primary?.id === 'claude-code';
    if ((!keep || previous.level !== level || previous.primary !== primary?.id) && (!applySnippets || !primary?.rulesFile)) {
      throw refuse(`Previous activation in ${rel} would still apply. ` +
        (primary?.rulesFile ? 'Review --apply-snippets --dry-run before changing the active coordinator or level.'
          : 'Review --uninstall --dry-run for the prior installation before switching to manual activation.'));
    }
    if (!keep) retire.push({ key, rel, owned });
  }
  return retire;
}
