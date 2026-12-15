import { MANIFEST_BYTE_CAP, readRegularFile } from './bounded-file.js';
import { listOpenCodeModels, validOpenCodeModel } from '../bin/cli-run.mjs';

const FILTERS = ' [--prefer-local] [--provider ID] [--free-label]';
const USAGE = 'opencode models | aunx opencode [--used FILE] [--json]' + FILTERS;
const DISCOVER = 'aunx opencode --discover [--used FILE] [--json]' + FILTERS;
const STATS = 'opencode stats --all --models --limit 1000 --json';
const NOTICE = 'Choose manually in OpenCode with /models. Names alone cannot verify access, costs, privacy, capabilities or independent review.';
const LOCAL = 'Check that the Ollama server and model both run locally before sharing private data. No hosted fallback.';
const FREE = 'A free label does not guarantee zero cost. Check current rates and limits.';
const HELP = [
  USAGE,
  DISCOVER,
  'Pipe one provider/model ID per line, including nested IDs, or use --discover to run opencode models --standalone and ignore stdin.',
  '--prefer-local keeps only listed ollama/ IDs without cloud, hosted or remote labels. ' + LOCAL,
  '--provider ID matches the exact provider before the first slash.',
  '--free-label keeps IDs ending in -free or :free. ' + FREE,
  'All filters apply together. An empty selection stays empty.',
  'For --used, export OpenCode v2 stats to a private file with ' + STATS + '.',
  'With --used, only listed IDs with recorded steps appear. Matching uses the provider and model, ignoring variants.',
  'Each input must be UTF-8 and at most 1 MiB. The stats file must be a regular file.',
  'This command never sends a prompt or changes your model selection.',
  NOTICE
].join('\n');

function options(args) {
  const flags = new Set();
  let used, provider;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (flags.has(arg)) throw new Error('duplicate ' + arg);
    flags.add(arg);
    if (arg === '--used') {
      used = args[++i];
      if (!used || used.startsWith('-')) throw new Error('--used needs a stats file path');
    } else if (arg === '--provider') {
      provider = args[++i];
      if (!validPair(provider, 'x')) throw new Error('--provider needs one provider ID without a slash');
    } else if (!['--json', '--discover', '--prefer-local', '--free-label'].includes(arg)) {
      throw new Error('usage: ' + USAGE + '\n' + DISCOVER);
    }
  }
  return { used, provider, json: flags.has('--json'), discover: flags.has('--discover'),
    local: flags.has('--prefer-local'), free: flags.has('--free-label') };
}

function utf8(buffer, source) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { throw new Error(source + ' must be UTF-8'); }
}

async function readListing() {
  if (process.stdin.isTTY) throw new Error('use --discover or pipe the current model list with ' + USAGE);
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
  return typeof provider === 'string' && !provider.includes('/') && typeof model === 'string' && validOpenCodeModel(provider + '/' + model);
}

function listedIds(text) {
  const ids = new Set();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line) continue;
    if (!validOpenCodeModel(line)) {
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
  const { used, provider, json, discover, local, free } = options(args);
  const history = used === undefined ? null : usedIds(used);
  const listed = discover ? new Set(await listOpenCodeModels()) : listedIds(await readListing());
  const candidates = [...listed].filter(id => {
    if (provider && !id.startsWith(provider + '/')) return false;
    if (local && (!id.startsWith('ollama/') || /cloud|hosted|remote/i.test(id))) return false;
    return !free || /[-:]free$/i.test(id);
  });
  const models = candidates.filter(id => !history || history.has(id)).map(suggest);
  const historyMatched = history ? models.length > 0 : null;
  const notice = [NOTICE, local && LOCAL, free && FREE].filter(Boolean).join(' ');
  if (json) {
    console.log(JSON.stringify({ manual: true, historyMatched, models, notice }));
  } else {
    console.log(history ? 'Listed models with recorded use' : 'Listed models (usage history not checked)');
    if (!candidates.length) console.log('No listed model matched the filters. No alternative selected.');
    else if (!models.length) console.log('No listed model matched the supplied usage history. No alternative selected.');
    for (const item of models) console.log(item.id + ' | ' + item.role + ' | ' + item.hint);
    console.log(notice);
  }
  return 0;
}
