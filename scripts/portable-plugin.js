// A skills-only Agent Plugins v1 package. Use the same role prompts as
// project agents without inheriting Codex model pins or permission settings.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { level1Agents } from '../src/level1-agents.js';
import { GENERATOR_VERSION, TEMPLATES } from '../src/install.js';
import { PINNED_NPX, PLUGIN_NAME, ROOT } from '../src/plugin.js';
import { render } from '../src/render.js';

export const PORTABLE_DIR = 'plugins/' + PLUGIN_NAME;
export const MARKETPLACE = '.agents/plugins/marketplace.json';

function template(name) {
  return readFileSync(join(TEMPLATES, 'agents', 'portable', name + '.md'), 'utf8');
}

// Only accept the repository's unpinned, three-field role template format.
export function portableRole({ id, content }) {
  const match = /^name = "([a-z-]+)"\ndescription = ("[^\n]+")\ndeveloper_instructions = """\n([\s\S]+?)\n"""\s*$/.exec(content.replace(/\r\n/g, '\n'));
  if (!match || match[1] !== id || match[3].includes('"""')) throw new Error('Unexpected role template: ' + id);
  return { name: 'mo-' + id, description: JSON.parse(match[2]), instructions: match[3] };
}

export function planPortableFiles() {
  const files = [];
  const add = (path, content) => files.push({ rel: PORTABLE_DIR + '/' + path, content });
  const json = value => JSON.stringify(value, null, 2) + '\n';
  const roles = level1Agents('codex').map(portableRole);
  add('plugin.json', json({
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: PLUGIN_NAME,
    version: GENERATOR_VERSION,
    description: 'Choose a project route and apply one of eight task roles with your existing model access.'
  }));
  add('LICENSE', readFileSync(join(ROOT, 'LICENSE'), 'utf8'));
  add('skills/route-work/SKILL.md', render(template('route'), {
    PINNED_NPX,
    ROLE_LIST: roles.map(role => '- `' + role.name + '` ' + role.description).join('\n')
  }));
  const roleTemplate = template('role');
  for (const role of roles) {
    add('skills/' + role.name + '/SKILL.md', render(roleTemplate, {
      SKILL_NAME: role.name,
      DESCRIPTION_JSON: JSON.stringify(role.description),
      INSTRUCTIONS: role.instructions
    }));
  }
  files.push({ rel: MARKETPLACE, content: json({
    name: PLUGIN_NAME,
    plugins: [{
      name: PLUGIN_NAME,
      source: { source: 'local', path: './' + PORTABLE_DIR },
      policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
      category: 'Productivity'
    }]
  }) });
  return files;
}
