import { byId, GATEWAY_GUIDE } from './catalog.js';
import { markdownCell } from './markdown.js';
import { table } from './install/shared.js';

export function gatewayModelId(prov, alias, model, models = null) {
  const pin = prov.id === 'anthropic' && models?.tiers[alias]?.model_id;
  return pin ? 'anthropic/' + pin : model;
}

export function localModels() {
  const local = byId.ollama;
  return [['local-small', local.gatewayModel], ...local.optionalLocal];
}

export function providerModels(prov) {
  return [...prov.lanes, ...(prov.embeddings || [])];
}

// Render the same provider subset and Claude snapshot as the gateway YAML.
export function gatewayGuide(selected, apis, models = null) {
  const local = selected.some(ai => ai.id === 'ollama');
  const rows = local ? localModels() : [];
  for (const prov of apis) {
    for (const [alias, model] of providerModels(prov)) rows.push([alias, gatewayModelId(prov, alias, model, models)]);
  }
  if (!rows.length) return 'No gateway models selected.';
  const cells = rows.map(([alias, model]) => {
    const guide = GATEWAY_GUIDE[alias];
    return ['`' + alias + '`', '[`' + model + '`](' + guide.source + ')', '`' + guide.endpoint + '`', markdownCell(guide.purpose)];
  });
  const parts = [table(cells, ['Alias', 'Model and source', 'Endpoint', 'Use'])];
  if (local) {
    parts.push('Setup pulls only `local-small`. To use another local model, run the matching command from the Compose folder.');
    for (const [alias, model] of byId.ollama.optionalLocal) {
      parts.push('`' + alias + '` → `docker compose exec ollama ollama pull ' + model.slice('ollama/'.length) + '`');
    }
  }
  if (apis.some(prov => prov.id === 'google')) {
    parts.push('Use embedding aliases only for vectors. Keep one model and dimension per index. Re-embed all documents when either changes.');
  }
  if (apis.some(prov => prov.id === 'openai')) {
    parts.push('Use Responses for tool calls on Astra, Sol and Terra. Choose Astra explicitly and check rates before sending long inputs.');
  }
  return parts.join('\n\n');
}
