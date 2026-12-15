import { MANIFEST_BYTE_CAP, readRegularFile } from './bounded-file.js';

const USAGE = 'opencode models | aunx opencode [--used FILE] [--json]';
const STATS = 'opencode stats --all --models --limit 1000 --json';
const NOTICE = 'Choose manually in OpenCode with /models. Names alone cannot verify access, costs, privacy, capabilities or independent review.';
const HELP = [
  USAGE,
  'Pipe one provider/model ID per line. Nested model IDs are supported.',
  'For --used, export OpenCode v2 stats to a private file with ' + STATS + '.',
  'Only listed IDs with recorded steps will appear. Matching uses the provider and model, ignoring variants.',
  'Each input must be UTF-8 and at most 1 MiB. The stats file must be a regular file.',
  'This command reads the supplied data only. It never runs a model or changes your configuration.',
  NOTICE
].join('\n');

function options(args) {
  let used;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') {
      if (json) throw new Error('duplicate --json');
      json = true;
    } else if (args[i] === '--used') {
      if (used !== undefined) throw new Error('duplicate --used');
      used = args[++i];
      if (!used || used.startsWith('-')) throw new Error('--used needs a stats file path');
    } else throw new Error('usage: ' + USAGE);
  }
  return { used, json };
}

function utf8(buffer, source) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { throw new Error(source + ' must be UTF-8'); }
}

async function readListing() {
  if (process.stdin.isTTY) throw new Error('pipe the current model list with ' + USAGE);
  const bytes = Buffer.alloc(MANIFEST_BYTE_CAP);
  let length = 0;
  const timer = setTimeout(() => process.stdin.destroy(new Error('timed out waiting for the end of opencode models output')), 60000);
  try {
    for await (const chunk of process.stdin) {
      if (length + chunk.length > bytes.length) throw new Error('opencode models output exceeds 1 MiB');
      length += chunk.copy(bytes, length);
    }
  } finally { clearTimeout(timer); }
  return utf8(bytes.subarray(0, length), 'opencode models output');
}

// Only the first slash separates the provider. A model can itself be a path,
// including a scoped organization, a release tag or an Ollama size suffix.
function validPair(provider, model) {
  return typeof provider === 'string' && typeof model === 'string' && provider.length + model.length < 512
    && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(provider)
    && model.split('/').every(part => /^@?[A-Za-z0-9_][A-Za-z0-9._+@:-]*$/.test(part));
}

function listedIds(text) {
  const ids = new Set();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line) continue;
    const split = line.indexOf('/');
    if (split < 1 || !validPair(line.slice(0, split), line.slice(split + 1))) {
      throw new Error('expected one plain provider/model ID on line ' + (index + 1) + '. Run ' + USAGE);
    }
    ids.add(line);
  }
  if (!ids.size) throw new Error('no model IDs received. Run ' + USAGE);
  return ids;
}

function usedIds(path) {
  const raw = utf8(readRegularFile(path, MANIFEST_BYTE_CAP), '--used stats');
  const invalid = () => new Error('expected OpenCode v2 stats with models, providerID, id and steps. Export again with ' + STATS);
  let stats;
  // JSON parser diagnostics sometimes include unrelated input. Keep them out of both output streams.
  try { stats = JSON.parse(raw); }
  catch { throw invalid(); }
  if (!Array.isArray(stats?.models)) throw invalid();
  const ids = new Set();
  for (const row of stats.models) {
    const model = row?.model;
    if (!validPair(model?.providerID, model?.id) || !Number.isSafeInteger(row.steps) || row.steps < 0) throw invalid();
    if (row.steps > 0) ids.add(model.providerID + '/' + model.id);
  }
  return ids;
}

// Hints refer to the last component of the model name. A provider or namespace
// can contain a different model family, and aliases can point anywhere.
function suggest(id) {
  const name = id.split('/').at(-1).toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const hint = (role, text) => ({ id, role, hint: text });
  if (/\b(embeds?|embeddings?|rerank(?:er)?|ranker|bge|clip|moderation|guard|safety|decision|jev)\b/.test(name)
      || /\b(image|imagine|imagen|video|veo|flux|diffusion|audio|speech|tts|asr|whisper|transcribe|dall e)\b/.test(name)) {
    return hint('non-chat', 'Check the specialized endpoint before use. No chat role suggested.');
  }
  if (/^step 5 preview\b/.test(name)) return hint('read', 'Try a short document on this preview model. Verify the output and access.');
  if (/\b(vl|vision)\b/.test(name)) return hint('read', 'Inspect a screenshot if the selected endpoint accepts images.');
  if (/\b(flash|flashlite)\b/.test(name)) return hint('bulk', 'Classify short items and verify a sample.');
  if (/^glm 5 3(?: |$)|^gemini 4 neon(?: |$)/.test(name)) return hint('build', 'Try a scoped code change and verify it with project tests.');
  if (/\b(astra|ultra|max|large|pro)\b/.test(name)) return hint('plan', 'Compare design options and check assumptions.');
  if (/\b(coder|code|codex)\b/.test(name)) return hint('build', 'Draft a scoped change for review and testing.');
  if (/\bgemma\d*\b/.test(name) || id.startsWith('ollama/')) return hint('read', 'Extract facts from a short passage and check the source.');
  return hint('unknown', 'Confirm the model type and choose a role manually.');
}

export async function opencodeMain(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) { console.log(HELP); return 0; }
  const { used, json } = options(args);
  const listed = listedIds(await readListing());
  const history = used === undefined ? null : usedIds(used);
  const models = [...listed].filter(id => !history || history.has(id)).map(suggest);
  const historyMatched = history ? models.length > 0 : null;
  if (json) {
    console.log(JSON.stringify({ manual: true, historyMatched, models, notice: NOTICE }));
  } else {
    console.log(history ? 'Listed models with recorded use' : 'Listed models (usage history not checked)');
    if (!models.length) console.log('No listed model matched the supplied usage history. No alternative selected.');
    for (const item of models) console.log(item.id + ' | ' + item.role + ' | ' + item.hint);
    console.log(NOTICE);
  }
  return 0;
}
