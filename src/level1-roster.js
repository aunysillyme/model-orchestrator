import { lstatSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readRegularFile } from './bounded-file.js';

// Raw client lists can contain instructions and account metadata. Project only
// a few typed fields, even for a normalized file supplied by the caller.
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ROWS = 256;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw new Error('Level 1 roster: ' + message); };

function checkedId(id, harness) {
  if (harness === 'hermes' && typeof id === 'string' && id.length <= 128 && !id.includes('..')) {
    const parts = id.split('/');
    if (parts.length <= 3 && parts.every(part => ID.test(part))) return id;
  }
  if (typeof id !== 'string' || !ID.test(id) || id.includes('..')) fail('expected a plain model ID, without paths, whitespace or flags');
  return id;
}

function choices(input, option, harness) {
  if (input == null) return new Set();
  if (typeof input !== 'string' || input.length > MAX_ROWS * 130) fail(option + ' needs a comma-separated list of model IDs');
  const ids = input.split(',').map(value => checkedId(value.trim(), harness));
  if (ids.length > MAX_ROWS || new Set(ids).size !== ids.length) fail(option + ' needs at most 256 distinct IDs');
  return new Set(ids);
}

// Windows named pipes may report neither isFIFO nor isSocket. Consume
// redirected stdin through Node's stream interface on every platform.
export async function readRosterPipe(input = process.stdin) {
  if (input.isTTY) fail('pipe model data to --roster - or specify a regular file path');
  const timeout = setTimeout(() => input.destroy(new Error('Level 1 roster: timed out reading the model list from stdin')), 30000);
  const bytes = Buffer.alloc(MAX_BYTES);
  let length = 0;
  try {
    for await (const chunk of input) {
      if (length + chunk.length > MAX_BYTES) fail('input exceeds the 4 MiB byte limit');
      chunk.copy(bytes, length);
      length += chunk.length;
    }
    return bytes.subarray(0, length);
  } finally {
    clearTimeout(timeout);
  }
}

function readFile(path) {
  if (typeof path !== 'string' || !path || /[\x00-\x1f\x7f-\x9f]/.test(path)) fail('expected a roster file path');
  const absolute = resolve(path);
  for (let dir = dirname(absolute); ; dir = dirname(dir)) {
    if (!lstatSync(dir).isDirectory()) fail('use a canonical roster directory without symlinks');
    if (dir === dirname(dir)) break;
  }
  return readRegularFile(absolute, MAX_BYTES);
}

function readRoster(path) {
  const bytes = Buffer.isBuffer(path) ? path : readFile(path);
  if (bytes.length > MAX_BYTES) fail('input exceeds the 4 MiB byte limit');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { fail('expected UTF-8 text'); }
}

function readRows(harness, path) {
  const raw = readRoster(path).trimEnd();
  if (!raw) fail('empty model list. Check the client output and try again');
  if (harness === 'agy' && !raw.trimStart().startsWith('{')) {
    return raw.split(/\r?\n/, MAX_ROWS + 1).map(line => {
      const columns = line.split('\t', 3);
      if (columns.length !== 2 || !columns[1].trim()) fail('expected agy models rows with a tab between slug and display name');
      return { id: columns[0] };
    });
  }

  let json;
  try { json = JSON.parse(raw); }
  catch { fail('invalid JSON. Supply a sanitized roster for this harness'); }
  if (object(json) && Object.hasOwn(json, 'harness')) {
    if (json.nextCursor || json.next_cursor) fail('incomplete model list. Collect all pages and supply one roster');
    if (json.harness !== harness) fail('the supplied harness does not match this install');
    return json.models;
  }
  if (harness !== 'codex') fail('expected a JSON object with harness and models');
  // Codex debug models and the App Server model/list response use different
  // field names. Use model (the invocation ID), never the display label.
  const page = json?.result ?? json;
  if (page?.nextCursor || page?.next_cursor) fail('incomplete model list. Collect all pages and supply one roster');
  const rows = Array.isArray(page) ? page : page?.data ?? page?.models;
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) fail('expected a Codex model list with at most 256 rows');
  return rows.map(item => {
    if (!object(item)) fail('expected a Codex model row');
    if (item.slug != null && item.model != null && item.slug !== item.model) fail('ambiguous Codex invocation ID');
    return {
      id: item.slug ?? item.model, hidden: item.hidden, visibility: item.visibility, isDefault: item.isDefault ?? item.is_default,
      efforts: item.supportedReasoningEfforts ?? item.supported_reasoning_levels ?? item.supported_reasoning_efforts,
      defaultEffort: item.defaultReasoningEffort ?? item.default_reasoning_level ?? item.default_reasoning_effort,
      access: item.access, metered: item.metered
    };
  });
}

export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'];
function capabilities(row) {
  const info = {};
  if (row.tier !== undefined) {
    if (!['fast', 'standard', 'deep'].includes(row.tier)) fail('tier must be fast, standard or deep');
    info.tier = row.tier;
  }
  if (row.isDefault === true) info.isDefault = true;
  if (row.efforts != null) {
    if (!Array.isArray(row.efforts) || row.efforts.length > EFFORTS.length) fail('expected an array of supported efforts');
    const values = row.efforts.map(e => object(e) ? e.reasoningEffort ?? e.effort : e);
    if (values.some(value => !EFFORTS.includes(value))) fail('unsupported effort in roster. Supply supported effort names only');
    info.efforts = EFFORTS.filter(value => values.includes(value));
    if (row.defaultEffort != null && info.efforts.includes(row.defaultEffort)) info.defaultEffort = row.defaultEffort;
  }
  return info;
}

export function readLevel1Roster(harness, { roster, included, metered }) {
  const covered = choices(included, '--included', harness);
  const extra = choices(metered, '--metered', harness);
  const claimed = [...covered, ...extra];
  if (claimed.some(id => covered.has(id) && extra.has(id))) fail('a model cannot be both included and metered');
  const rows = roster == null ? [] : readRows(harness, roster);
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) fail('expected an array of at most 256 model rows');
  const seen = new Set();
  const models = new Map();
  for (const row of rows) {
    if (!object(row)) fail('expected an object for each model');
    const id = checkedId(row.id, harness);
    if (seen.has(id)) fail('duplicate model ID. Supply one row for each model');
    seen.add(id);
    if (row.hidden !== undefined && row.hidden !== false) continue;
    if (row.visibility !== undefined && !['list', 'visible'].includes(row.visibility)) continue;
    // A file alone never authorizes usage. Negative billing evidence remains binding.
    if (row.access !== undefined && !['included', 'metered', 'unknown'].includes(row.access)) fail('invalid access field');
    if (row.metered !== undefined && typeof row.metered !== 'boolean') fail('expected a boolean metered field');
    if (row.access === 'metered' || row.metered === true) {
      if (covered.has(id)) fail('an included model is marked metered in the roster');
      extra.add(id);
    }
    models.set(id, { id, ...capabilities(row) });
  }
  for (const id of claimed) {
    if (models.has(id)) continue;
    // agy models lists session slugs. Its two worker aliases are separate
    // choices and can be confirmed explicitly alongside that session list.
    const worker = harness === 'agy' && ['flash', 'pro'].includes(id);
    if (roster != null && (!worker || seen.has(id))) fail('model is missing or hidden. Confirm exact visible IDs from the current roster');
    models.set(id, { id });
  }
  if (models.size > MAX_ROWS) fail('supply at most 256 models');
  return [...models.values()].map(row => ({ ...row, access: covered.has(row.id) ? 'included' : extra.has(row.id) ? 'metered' : 'unknown' }));
}
