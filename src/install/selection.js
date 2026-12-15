import { byId, toolById, providerById } from '../catalog.js';

/** @param {string[]} ids */
export function resolveSelection(ids) {
  const selected = [];
  const unknown = [];
  for (const id of new Set(ids)) {
    if (Object.hasOwn(byId, id)) selected.push(byId[id]);
    else unknown.push(id);
  }
  return { selected, unknown };
}

/** @param {string[]} ids */
export function resolveApis(ids) {
  const apis = [];
  const unknown = [];
  for (const id of new Set(ids)) {
    if (Object.hasOwn(providerById, id)) apis.push(providerById[id]);
    else unknown.push(id);
  }
  return { apis, unknown };
}

/** @param {string[]} ids */
export function resolveTools(ids) {
  const tools = [];
  const unknown = [];
  for (const id of new Set(ids)) {
    if (Object.hasOwn(toolById, id)) tools.push(toolById[id]);
    else unknown.push(id);
  }
  return { tools, unknown };
}
