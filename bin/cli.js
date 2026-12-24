#!/usr/bin/env node
// model-orchestrator installer.
// Detects available AIs and previews a stack-specific setup for confirmation.
// Writes the matching files into a folder. It never writes a secret or runs a vendor
// shell script. Existing documents are preserved unless an update is requested.

import { stdin, stdout } from 'node:process';
import { makeAsker } from '../src/prompt.js';
import { resolve, join } from 'node:path';
import { level1Setup, rulesTarget, discovery, assignmentLabel } from '../src/level1.js';
import { readRosterPipe } from '../src/level1-roster.js';
import { resolveLevel1Models } from '../src/level1-models.js';
import { verifyLevel1, printVerification } from '../src/level1-verify.js';
import { planPins, previewLevel2, printLevel2Plan } from '../src/level2.js';
import { verifyLevel2, printLevel2Check } from '../src/level2-verify.js';
import { level2Setup, checkLevel2Activation } from '../src/activation-ownership.js';
import { prepareWorkerRepair, workerChange } from '../src/level1-workers.js';
import { coverageReport, printCoverage, previewWorkerChanges } from '../src/level1-coverage.js';
import { which } from '../src/detect.js';
import { localModels, providerModels } from '../src/gateway-guide.js';
import { AIS, LEVELS, TOOLS, PROVIDERS, GATEWAY_GUIDE, aisForLevel, agentCandidates, byId, npmSpec, summaryWithEvidence } from '../src/catalog.js';
import { planFiles, writeFiles, writePreflightProblems, resolveSelection, resolveTools, resolveApis, dirProblems, readManifest, activationSteps,
   MACHINE_OWNED, RUNTIME, toPosixRel, GENERATOR_VERSION } from '../src/install.js';
import { assertSnippetPrimary, planSnippetApplication } from '../src/apply-snippets.js';
import { assignRoles, inferPrimary, roleTable } from '../src/roles.js';
import { stackContext } from '../src/install/routing.js';
import { planCompanionApplication } from '../src/apply-companions.js';
import { readSnapshot, validateSnapshot } from '../src/models.js';

// One strict parse. Unknown flags, missing values and duplicates are usage
// errors (exit 2) before anything is planned, so a typo like --dryy can never
// turn a dry run into a real one.
const SPEC = {
  pins: 'value', worker: 'value',
  'response-format': 'value', roster: 'value', included: 'value', metered: 'value',
  coverage: 'bool', 'hermes-map': 'value', evidence: 'value', 'repair-worker': 'value',
  verify: 'bool', 'claude-event': 'value', json: 'bool', role: 'value', 'observed-model': 'value',
  level: 'value', ais: 'value', primary: 'value', dir: 'value', project: 'value', tools: 'value', apis: 'value', plans: 'value', models: 'value',
  'apply-snippets': 'bool', 'no-apply': 'bool', yes: 'bool', force: 'bool', dry: 'bool', 'dry-run': 'bool', uninstall: 'bool', 'no-install':
     'bool', 'no-tools': 'bool', 'no-apis': 'bool', 'effort-auto': 'bool', 'upgrade-runtime': 'bool', 'update-docs': 'bool', list: 'bool', help:
        'bool', h: 'bool', version: 'bool', v: 'bool'
};
export function parseArgs(argv) {
  const out = {};
  const errors = [];
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    // The only single-dash forms, both bool: everything else stays strict, so a
    // typo cannot be silently absorbed as a short flag. `-h`/`-v` were listed in
    // SPEC before 0.1.9 but unreachable, because parsing required a `--` prefix.
    if (a === '-h') a = '--help';
    else if (a === '-v') a = '--version';
    if (!a.startsWith('--')) {
      errors.push(`unexpected argument: ${a}`);
      continue;
    }
    let name = a.slice(2);
    let inline = null;
    const eq = name.indexOf('=');
    if (eq !== -1) {
      inline = name.slice(eq + 1);
      name = name.slice(0, eq);
    }
    const kind = SPEC[name];
    if (!kind) {
      errors.push(`unknown flag: --${name}`);
      continue;
    }
    if (name in out) errors.push(`--${name} given more than once`);
    if (kind === 'bool') {
      if (inline !== null) errors.push(`--${name} takes no value`);
      out[name] = true;
    } else {
      let v = inline;
      if (v === null) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          errors.push(`--${name} requires a value`);
          continue;
        }
        v = next;
        i++;
      }
      if (v === '') errors.push(`--${name} requires a non-empty value`);
      out[name] = v;
    }
  }
  return { out, errors };
}
const parsed = parseArgs(process.argv.slice(2));
if (parsed.errors.length) {
  console.error('model-orchestrator: ' + parsed.errors.join('; ') + '\nrun with --help');
  process.exit(2);
}
const flag = (name) => parsed.out[name] === true;
const opt = (name) => (typeof parsed.out[name] === 'string' ? parsed.out[name] : null);

// Answered before anything else is validated, so `--version` works from a
// broken or half-configured directory: the one question a user asks when they
// are about to file a bug must never depend on the rest of the run.
if (flag('version') || flag('v')) {
  console.log(GENERATOR_VERSION);
  process.exit(0);
}

if (flag('help') || flag('h')) {
  console.log(("model-orchestrator: set up a model router for the AIs you actually have.\n\nUsage\n  npx " +
    "model-orchestrator                      interactive\n  npx model-orchestrator --list               " +
    "show the AI catalog and exit\n  npx model-orchestrator --uninstall --dir <dir> --project <project>\n  " +
    "npx model-orchestrator --level 1 --ais codex\n  npx model-orchestrator --verify [--json] [--role reader --observed-model ID]\n  " +
    "npx model-orchestrator --yes --level 2 --ais claude-code,codex,grok [--primary claude-code] [--dir " +
    "./ai-orchestrator] [--project .]\n\nFlags\n  --level 1|2|3      1 beginner (one agent), 2 intermediate " +
    "(many CLIs), 3 advanced (plus a VM)\n  --ais a,b,c        catalog ids you have access to (see " +
    "--list)\n  --primary id       the main agent that runs the system and receives the subagents (any " +
    "level). When several qualify\n                     and --yes is set, the run picks one and says so in " +
    "the plan; pass this to decide it yourself.\n  --tools a,b        companion guides and supported " +
    "project registration, all optional (default: none)\n  --apis a,b         level 3 only: metered API " +
    "keys you HOLD (anthropic,openai,google,xai,openrouter); --no-apis for none.\n                     " +
    "Select these with --apis or the edit screen; a subscription is not an API key.\n  --plans " +
    "a=plan,b=plan  stated subscription plans for guidance; --plans none clears prior stated plans\n  " +
    "--models path      validated resolver JSON snapshot for Claude Code subagent models; --models none " +
    "clears prior pins\n                     see aunx models --help; refresh snapshots after 72 hours\n  " +
    "--effort-auto      consent to write auto effort defaults for selected high or max plan cli-run " +
    "lanes\n  --dir path         where to write the docs and protocols (default ./ai-orchestrator)\n  " +
    "--project path     the project root your agent runs from (default: current directory);\n              " +
    "       choose a project folder: global agent configuration is outside the installer scope\n  --yes    " +
    "          skip confirmations; requires --level and --ais for a reproducible install\n  " +
    "--apply-snippets   apply main-agent rules and supported project config with backups; enables " +
    "activation with --yes\n  --no-apply         leave project rules and settings for manual activation " +
    "(interactive default: apply except for OpenCode)\n  --force            overwrite every file that already exists, " +
    "documents included\n  --upgrade-runtime  replace the runtime files (cli-run, the audit job, compose, " +
    "gateway config, setup script) even\n                     when they cannot be verified as untouched; " +
    "documents are still kept\n  --update-docs      regenerate the documents a previous run wrote and " +
    "nobody edited since (hash-checked against\n                     MANIFEST.json), so a changed " +
    "selection reaches ROUTING.md and friends; edited documents are kept\n                     and " +
    "reported, and nothing happens without a manifest\n  --uninstall        remove unedited managed files " +
    "recorded in MANIFEST.json; keep and list edited files\n  --dry, --dry-run   print the plan, write " +
    "nothing\n  --roster path      Level 1 model list (use - for stdin with --coverage or --yes)\n" +
    "  --coverage         show choices and one coverage question for --ais ID. Optional --json, no writes\n" +
    "  --hermes-map path  advisory routes for an existing Hermes model_map backend\n" +
    "  --repair-worker ID  restore one changed managed Level 1 role with a backup. Repeat the original model options\n" +
    "  --evidence path    compare a session report with --verify. See docs/level-1-verification.md\n" +
    "  --included a,b     worker choices confirmed covered by your subscription\n  --metered a,b      exclude paid choices\n" +
    "  --response-format concise|detailed   Level 1 defaults to concise\n" +
    "  --claude-event path    use one completed foreground Agent event with --verify\n" +
    "  --verify           check Level 1 or 2 project files offline. --json for structured output. Observations are user reports.\n" +
    "  --worker ID        check one Level 2 worker with --verify. Required with Level 2 --evidence FILE.\n" +
    "  --pins FILE        Level 2 JSON model choices keyed by runner name. See docs/part-2-intermediate.md.\n" +
    "  --dry-run --json   preview Level 2 with --yes, --ais and an explicit --primary. No worker calls.\n" +
    "  --no-install       accepted for compatibility; the installer never runs third-party " +
    "installations\n  --no-tools         accepted for compatibility; companions default to none\n  --list   " +
    "          print the catalog\n  --version, -v      print the version and exit\n  --help, -h         " +
    "print this and exit\n"));
  process.exit(0);
}

function listAliases(pairs) {
  for (const [alias, model] of pairs) {
    const { purpose, endpoint } = GATEWAY_GUIDE[alias];
    console.log(`              ${alias} -> ${model} (${endpoint})`);
    console.log('                ' + purpose);
  }
}

function listCatalog() {
  for (const l of LEVELS) console.log(`level ${l.id}  ${l.name}: ${l.tagline}`);
  console.log('');
  for (const a of AIS) {
    const here = a.bin ? (which(a.bin) ? 'installed' : 'not on PATH') : 'app';
    const billing = { subscription: 'subscription lane', 'pay-per-token': 'pay-per-token lane', free: 'free lane', local: 'local lane',
      'provider-dependent': 'provider-dependent billing' }[a.facts.billing];
    console.log((`${a.id.padEnd(13)}` +
      " " +
      `${a.name}` +
      "\n" +
      `${''.padEnd(13)}` +
      " level " +
      `${a.minLevel}` +
      "+ · " +
      `${billing}` +
      " · " +
      `${here}` +
      "\n" +
      `${''.padEnd(13)}` +
      " " +
      `${summaryWithEvidence(a)}`));
    const install = a.install.npm
      ? 'npm install -g ' + npmSpec(a)
      : a.install.script
        ? ("curl -fsSL " +
          `${a.install.script}` +
          " -o /tmp/" +
          `${a.id}` +
          "-install.sh && less /tmp/" +
          `${a.id}` +
          "-install.sh && bash /tmp/" +
          `${a.id}` +
          "-install.sh")
        : a.install.url + (a.install.brew ? ` (or: brew install ${a.install.brew})` : '');
    console.log(`${''.padEnd(13)} install: ${install}\n${''.padEnd(13)} sign in: ${a.auth}`);
    if (a.plans) for (const p of a.plans) console.log(`${''.padEnd(13)} plan ${p.id}: ${p.name} (${p.headroom} headroom, checked ${p.checked}, ${p.source})`);
  }
  console.log('\nmetered API providers (--apis a,b, level 3 gateway only):');
  for (const prov of PROVIDERS) {
    console.log(`${prov.id.padEnd(13)} ${prov.name}  (variable name: ${prov.envName})`);
    listAliases(providerModels(prov));
    console.log(`              Checked ${prov.modelsChecked}. Review by ${prov.modelsExpires}. ${prov.modelsSource}`);
    if (prov.pricingNote) console.log(`              ${prov.pricingNote} ${prov.pricingSource}`);
  }
  console.log('\nlocal gateway models (select Ollama at level 3, additional models require a manual pull):');
  listAliases(localModels());
  console.log('\nOpenCode model suggestions: opencode models | aunx opencode');
  console.log('\ncompanion tools (--tools a,b), all optional:');
  for (const t of TOOLS) console.log((`${t.id.padEnd(13)}` +
    " " +
    `${t.name}` +
    "\n" +
    `${''.padEnd(13)}` +
    " " +
    `${t.role}` +
    "\n" +
    `${''.padEnd(13)}` +
    " needs: " +
    `${t.requires}` +
    "\n" +
    `${''.padEnd(13)}` +
    " " +
    `${t.optionalNote}` +
    "\n" +
    `${''.padEnd(13)}` +
    " " +
    `${t.repo}`));
}

const yes = flag('yes');
let rl = null;
const ask = (q, fallback) => (rl ? rl.ask(q, fallback) : Promise.resolve(fallback));

// Throws instead of exiting directly. Every call site outside the interactive
// edit screen has no handler in between, so the error rides the promise chain
// up to main().catch() below, which prints the same message and exits 2: flag
// validation and --yes keep their hard exit. Inside editSetup() a catch block
// takes the USAGE code as a signal to re-ask the same field instead of
// letting the process die on a typo (H1).
function bad(msg) {
  const err = new Error(msg);
  err.code = 'USAGE';
  throw err;
}

function plansFromIds(raw, selected) {
  if (raw === 'none') return {};
  const out = {};
  for (const part of raw.split(',')) {
    const [id, plan, ...extra] = part.split('=');
    if (!id || !plan || extra.length) bad(`--plans entry must be AI=plan: ${part}`);
    if (Object.hasOwn(out, id)) bad(`--plans names ${id} more than once`);
    const ai = byId[id];
    if (!ai) bad(`--plans names unknown AI id: ${id}`);
    if (!selected.includes(ai)) bad(`--plans names ${id}, which is not selected`);
    const found = (ai.plans || []).find((p) => p.id === plan);
    if (!found) bad(`--plans names unknown plan ${plan} for ${id}`);
    out[id] = found;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

function plansFromManifest(manifest, selected) {
  const raw = manifest && manifest.plans;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const pairs = Object.entries(raw).filter(([id]) => selected.some((ai) => ai.id === id));
  return pairs.length ? plansFromIds(pairs.map(([id, plan]) => `${id}=${plan}`).join(','), selected) : {};
}

function inferLevel(selected) {
  return Math.min(2, Math.max(1, selected.length >= 2 && selected.some((ai) => ai.facts.cliRun) ? 2 : 1, ...selected.map((ai) => ai.minLevel)));
}

// 0.1.35's --primary auto-pick (git show 20408a8:bin/cli.js), kept verbatim
// for --yes so a reproducible flag-only run never changes its main agent
// across a version bump (K1): claude-code first, else the first candidate
// that can load project agent definitions, else the first candidate in
// selection order. `inferPrimary`'s capability ranking is for the
// interactive default only.
export function legacyPrimary(candidates) {
  if (!candidates.length) return null;
  return candidates.find((ai) => ai.id === 'claude-code') || candidates.find((ai) => ai.facts.agentDefinitions) || candidates[0];
}

// Detection reads filesystem metadata only. A caller can supply the detector
// for deterministic tests; no detected vendor program is executed here.
/** @param {{selected?: typeof AIS, detect?: typeof which}} [options] */
export function inferSetup({ selected, detect = which } = {}) {
  const detected = new Set(AIS.filter((ai) => ai.bin && detect(ai.bin)).map((ai) => ai.id));
  const picks = selected || AIS.filter((ai) => !ai.explicitOnly && detected.has(ai.id));
  return { detected, selected: picks, level: inferLevel(picks), primary: inferPrimary(agentCandidates(picks)) || null, tools: [], apis: [], plans:
     {}, effortAuto: [] };
}

function selectedFromIds(raw) {
  const { selected, unknown } = resolveSelection(raw.split(',').map((s) => s.trim()).filter(Boolean));
  if (unknown.length) bad('unknown AI id(s): ' + unknown.join(', ') + ' (see --list)');
  if (!selected.length) bad('pick at least one AI');
  return selected;
}

function numberedPicks(answer, available, noun, allowIds = false) {
  if (answer.toLowerCase() === 'none') return [];
  const picked = answer.split(',').map((s) => s.trim()).filter(Boolean).map((number) => {
    const index = Number(number);
    const item = Number.isInteger(index) && index > 0 ? available[index - 1] : allowIds ? available.find(item => item.id === number) : null;
    if (!item) bad(allowIds ? `unknown ${noun} pick ${number}; use a catalog ID or number` : `no ${noun} numbered ${number}`);
    return item;
  });
  return [...new Set(picked)];
}

async function askAis(available, detected, selected = []) {
  console.log('\nWhich AIs do you have access to? (numbers or catalog IDs, comma-separated; detected ones are marked)');
  available.forEach((ai, i) => console.log(`  ${String(i + 1).padStart(2)} ${detected.has(ai.id) ? '*' : ' '} ${ai.name}`));
  const fallback = available.map((ai, i) => selected.includes(ai) ? i + 1 : null).filter(Boolean).join(',');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return numberedPicks(await ask(`\nYour picks${fallback ? ' [' + fallback + ']' : ''}: `, fallback), available, 'AI', true);
    } catch (error) {
      if (error?.code !== 'USAGE' || attempt === 1) throw error;
      console.log(error.message);
    }
  }
}

function eligibleEffort(selected, plans) {
  return selected.filter((ai) => ai.facts.cliRun && plans[ai.id] && ['high', 'max'].includes(plans[ai.id].headroom)).map((ai) => ai.id).sort();
}

function warnAboutGateway(written, conflicts, unverifiable) {
  const kept = [...conflicts, ...unverifiable];
  const gateway = 'vm/gateway.config.yaml';
  const compose = 'vm/docker-compose.yml';
  if ((kept.includes(gateway) && written.includes(compose)) || (kept.includes(compose) && written.includes(gateway))) {
    console.log('  Check gateway.config.yaml against docker-compose.yml before starting services. One file is kept while the other changes.');
  }
}

function validateSetup(state) {
  if (![1, 2, 3].includes(state.level)) bad('level must be 1, 2 or 3');
  if (!state.selected.length) bad('pick at least one AI');
  const tooHigh = state.selected.filter((ai) => ai.minLevel > state.level);
  if (tooHigh.length) bad((`${tooHigh.map((ai) => ai.id).join(', ')}` +
    " " +
    `${tooHigh.length === 1 ? 'needs' : 'need'}` +
    " level " +
    `${Math.max(...tooHigh.map((ai) => ai.minLevel))}` +
    " or higher"));
  if (state.level === 1 && state.selected.length > 1) bad('Level 1 uses one AI. Pick one --ais ID or select level 2 for multiple tools.');
  const candidates = agentCandidates(state.selected);
  if (!candidates.length) bad(("pick at least one agent or chat app to be the orchestrator; a local model runtime on its own cannot " +
    "run the system"));
  if (!candidates.includes(state.primary)) bad('--primary must be one of: ' + candidates.map((ai) => ai.id).join(', '));
  if (opt('models') && opt('models') !== 'none' && state.primary.id !== 'claude-code') bad('--models requires Claude Code as the main agent');
  if (state.level < 3 && state.apis.length) bad('--apis only applies at level 3 (the gateway)');
  const dirBad = dirProblems(state.dir);
  if (dirBad.length) bad(dirBad.join('; '));
  const projectBad = dirProblems(state.project);
  if (projectBad.length) bad('--project: ' + projectBad.join('; '));
}

// A typo here must never cost the user the whole session (H1): every field
// below re-asks itself on a bad answer instead of exiting, and every earlier
// answer stays put. `bad()`'s hard exit still applies to flags and --yes;
// only a USAGE error raised while THIS function is running is caught locally.
async function editSetup(state, sources) {
  while (true) {
    console.log(("\nChange what?\n  1 level (1, 2 or 3; 3 needs an always-on Linux machine)\n  2 which AIs\n  3 main " +
      "agent\n  4 companion tools\n  5 where the files go (folder and project root)\n  6 subscription plans") + (state.level === 3 ?
         '\n  7 level 3 API keys' :
            '') + `\n  8 automatic activation (${state.applySnippets ? 'on; select to turn off' :
               'off; select to turn on'})` + '\n  0 nothing, back to the summary');
    const choice = await ask('\nNumber [0]: ', '0');
    if (choice === '0') return;
    if (choice === '1') {
      LEVELS.forEach((l) => console.log(`  ${l.id} ${l.name}: ${l.tagline}`));
      while (true) {
        const answer = Number(await ask(`Level [${state.level}]: `, String(state.level)));
        if ([1, 2, 3].includes(answer)) { state.level = answer; break; }
        console.log('Pick 1, 2 or 3.');
      }
      state.levelChosen = true;
      sources.delete('level');
    } else if (choice === '2') {
      while (true) {
        try { state.selected = await askAis(AIS, state.detected, state.selected); break; }
        catch (e) { if (!e || e.code !== 'USAGE') throw e; console.log(e.message); }
      }
      sources.delete('ais');
      if (!state.levelChosen) state.level = inferLevel(state.selected);
      if (!state.primaryChosen || !agentCandidates(state.selected).includes(state.primary)) {
        state.primary = inferPrimary(agentCandidates(state.selected)) || null;
        state.primaryChosen = false;
        sources.delete('primary');
      }
      state.plans = Object.fromEntries(Object.entries(state.plans).filter(([id]) => state.selected.some((ai) => ai.id === id)));
      state.effortAuto = state.effortAuto.filter((id) => state.selected.some((ai) => ai.id === id && ai.facts.cliRun));
    } else if (choice === '3') {
      const candidates = agentCandidates(state.selected);
      candidates.forEach((ai, i) => console.log(`  ${i + 1} ${ai.name}`));
      const fallback = String(candidates.indexOf(state.primary) + 1);
      while (true) {
        const answer = Number(await ask(`Main agent [${fallback}]: `, fallback));
        if (Number.isInteger(answer) && answer >= 1 && answer <= candidates.length) { state.primary = candidates[answer - 1]; break; }
        console.log(`Pick 1-${candidates.length}.`);
      }
      state.primaryChosen = true;
      sources.delete('primary');
    } else if (choice === '4') {
      console.log(("Companion tools (optional): selecting one writes guides and config snippets, and registers supported " +
        "project config when activation is on. Install prerequisites yourself."));
      TOOLS.forEach((tool, i) => console.log(`  ${i + 1} ${tool.name}: ${tool.role}\n    ${tool.requires}\n    ${tool.optionalNote}`));
      const fallback = TOOLS.map((tool, i) => state.tools.includes(tool) ? i + 1 : null).filter(Boolean).join(',') || 'none';
      while (true) {
        try { state.tools = numberedPicks(await ask(`Companions [${fallback}]: `, fallback), TOOLS, 'tool'); break; }
        catch (e) { if (!e || e.code !== 'USAGE') throw e; console.log(e.message); }
      }
      sources.delete('tools');
      sources.delete('no-tools');
    } else if (choice === '5') {
      while (true) {
        const dir = resolve(await ask(`Docs folder [${state.dir}]: `, state.dir));
        const problems = dirProblems(dir);
        if (!problems.length) { state.dir = dir; break; }
        console.log(problems.join('; '));
      }
      while (true) {
        const project = resolve(await ask(`Project root [${state.project}]: `, state.project));
        const problems = dirProblems(project);
        if (!problems.length) { state.project = project; break; }
        console.log(problems.join('; '));
      }
      sources.delete('dir');
      sources.delete('project');
    } else if (choice === '6') {
      const plans = {};
      for (const ai of state.selected.filter((candidate) => candidate.plans)) {
        const first = ai.plans[0];
        console.log(`\nWhich ${ai.vendor} plan? (checked ${first.checked}, source ${first.source})`);
        ai.plans.forEach((plan, i) => console.log(`  ${i + 1} ${plan.name} (${plan.headroom} headroom)`));
        console.log(`  ${ai.plans.length + 1} not sure`);
        const fallback = String(state.plans[ai.id] ? ai.plans.indexOf(state.plans[ai.id]) + 1 : ai.plans.length + 1);
        while (true) {
          const answer = Number(await ask(`Plan [${fallback}]: `, fallback));
          if (Number.isInteger(answer) && answer >= 1 && answer <= ai.plans.length + 1) {
            if (answer <= ai.plans.length) plans[ai.id] = ai.plans[answer - 1];
            break;
          }
          console.log(`Pick 1-${ai.plans.length + 1}.`);
        }
      }
      state.plans = plans;
      state.plansChosen = true;
      state.effortChosen = true;
      const eligible = eligibleEffort(state.selected, plans);
      state.effortAuto = eligible.length && /^y/i.test(await ask(`Size reasoning effort per task automatically on ${eligible.join(', ')}? [y/N] `,
         'n')) ? eligible : [];
      sources.delete('plans');
      sources.delete('effort-auto');
    } else if (choice === '7' && state.level === 3) {
      console.log('Which metered API keys do you HOLD? A subscription is not an API key. Only variable names are written.');
      PROVIDERS.forEach((provider, i) => console.log(`  ${i + 1} ${provider.name} (${provider.envName})`));
      const fallback = PROVIDERS.map((provider, i) => state.apis.includes(provider) ? i + 1 : null).filter(Boolean).join(',') || 'none';
      while (true) {
        try { state.apis = numberedPicks(await ask(`Your keys [${fallback}]: `, fallback), PROVIDERS, 'provider'); break; }
        catch (e) { if (!e || e.code !== 'USAGE') throw e; console.log(e.message); }
      }
      sources.delete('apis');
      sources.delete('no-apis');
    } else if (choice === '8') {
      state.applySnippets = !state.applySnippets;
      state.activationChosen = true;
      state.activationPrimary = state.primary;
      sources.delete('apply-snippets');
      sources.delete('no-apply');
    } else {
      console.log('Pick a listed edit number.');
      continue;
    }
    // A single field can pass its own check and still leave the whole setup
    // inconsistent (e.g. a level dropped below what a still-selected AI
    // needs). Catch that here too: report it and go back to the menu instead
    // of exiting, so the user can fix whichever field caused it.
    try { validateSetup(state); return; }
    catch (e) { if (!e || e.code !== 'USAGE') throw e; console.log(e.message); }
  }
}

async function modelChoices(harness, included) {
  try {
    const roster = opt('roster') === '-' ? await readRosterPipe() : opt('roster');
    return resolveLevel1Models(harness, { roster, included, metered: opt('metered'), hermesMap: opt('hermes-map') });
  } catch (error) { bad(error.message); }
}

async function repair(files, options) {
  const repairWorker = prepareWorkerRepair(files, options);
  const settings = { ...options, repairWorker };
  writeFiles(files, { ...settings, dry: true });
  console.log(workerChange(repairWorker.item));
  console.log('Restore the entire role, including its instructions. Backup: ' + repairWorker.backup);
  if (flag('dry') || flag('dry-run')) console.log('--dry: nothing written.');
  else if (yes || (await ask('Restore only this role? Type yes to approve: ', '')).toLowerCase() === 'yes') {
    writeFiles(files, { ...settings, dry: false });
    console.log('Restored ' + repairWorker.item.path + '. Run --verify before delegation.');
  } else console.log('Nothing written.');
  rl?.close();
}

async function main() {
  // A forced exit can truncate the expanded catalog on a slow pipe.
  const choices = ['ais', 'level', 'included', 'metered', 'roster', 'hermes-map'];
  if (flag('coverage')) {
    const allowed = [...choices, 'coverage', 'json'];
    if (!opt('ais') || opt('level') && opt('level') !== '1' || Object.keys(parsed.out).some(key => !allowed.includes(key))) {
      bad('Use --coverage with one Level 1 --ais ID and optional model choices or --json.');
    }
    const plan = await modelChoices(opt('ais'), opt('included'));
    if (flag('json')) console.log(JSON.stringify(coverageReport(plan), null, 2));
    else printCoverage(plan);
    return;
  }
  if (opt('repair-worker')) {
    const allowed = [...choices, 'repair-worker', 'yes', 'dry', 'dry-run', 'dir', 'project', 'models'];
    if (opt('level') !== '1' || !opt('ais') || Object.keys(parsed.out).some(key => !allowed.includes(key))) {
      bad('Use --repair-worker alone with --level 1 --ais ID and the original worker options.');
    }
  }
  if (flag('list')) return listCatalog();
  if (flag('verify')) {
    const allowed = ['verify', 'dir', 'project', 'json', 'role', 'observed-model', 'claude-event', 'evidence', 'worker'];
    if (Object.keys(parsed.out).some(key => !allowed.includes(key))) bad('--verify cannot be combined with install or uninstall actions');
    if (opt('evidence') && (opt('role') || opt('observed-model') || opt('claude-event'))) bad('--evidence supplies its own role and observations.');
    const dir = resolve(opt('dir') || './ai-orchestrator');
    const project = resolve(opt('project') || '.');
    const manifest = readManifest(dir);
    if (manifest?.level === 2) {
      if (opt('role') || opt('observed-model') || opt('claude-event')) bad('Use --worker ID and optional --evidence FILE at Level 2.');
      const report = verifyLevel2(manifest, { dir, project, worker: opt('worker') || '', evidence: opt('evidence') || '' });
      if (flag('json')) console.log(JSON.stringify(report, null, 2));
      else printLevel2Check(report);
      if (!report.ok) process.exitCode = 1;
      return;
    }
    if (opt('worker')) bad('--worker requires a Level 2 install.');
    const report = verifyLevel1({
      evidence: opt('evidence') || '',
      dir: resolve(opt('dir') || './ai-orchestrator'), project: resolve(opt('project') || '.'),
      event: opt('claude-event') || '', role: opt('role') || '', observed: opt('observed-model') || ''
    });
    if (flag('json')) console.log(JSON.stringify(report, null, 2));
    else printVerification(report);
    if (!report.filesReady || report.client !== 'detected' || ['different-id', 'changed-during-run'].includes(report.observation.comparison)) {
      process.exitCode = 1;
    }
    return;
  }
  if (opt('evidence')) bad('--evidence requires --verify');
  if (opt('claude-event')) bad('--claude-event requires --verify');
  if (opt('role') || opt('observed-model') || opt('worker')) bad('--role, --observed-model and --worker require --verify');
  if (opt('pins') && opt('level') !== '2') bad('--pins requires --level 2');
  const structured = flag('json');
  if (structured && !(yes && opt('level') === '2' && opt('ais') && opt('primary') && (flag('dry') || flag('dry-run')))) {
    bad('--json requires --verify, --coverage or --yes --level 2 --ais IDS --primary ID --dry-run.');
  }
  if (opt('response-format') && !['concise', 'detailed'].includes(opt('response-format'))) bad('use --response-format concise or detailed');
  if (flag('uninstall')) {
    const allowed = new Set(['uninstall', 'dir', 'project', 'dry', 'dry-run', 'yes']);
    const incompatible = Object.keys(parsed.out).filter((name) => !allowed.has(name));
    if (incompatible.length) bad(`--uninstall cannot be combined with ${incompatible.map((name) => '--' + name).join(', ')}`);
    const dir = resolve(opt('dir') || './ai-orchestrator');
    const project = resolve(opt('project') || '.');
    const dry = flag('dry') || flag('dry-run');
    const { uninstallFiles } = await import('../src/uninstall.js');
    const actions = uninstallFiles({ dir, project, dry });
    console.log(dry ? 'Uninstall preview (--dry): nothing changed.' : 'Uninstall complete.');
    for (const action of actions) console.log(action);
    console.log(("\nRecorded activation entries are removed when unchanged. User edits and backups are kept. Remove any " +
      "instructions you pasted by hand from their app or rules file."));
    return;
  }
  // Says what this generates, not what it guarantees. The old line promised
  // routing this package does not perform: lane choice is an instruction an
  // agent follows, never something enforced here (#11).
  if (!structured) console.log(("\nmodel-orchestrator\nModel router for AI coding agents: routes routine work to cheaper models with " +
    "routing rules, 8 subagents, hooks and a CLI runner\n"));
  if (!structured && flag('no-install')) console.log('--no-install is no longer needed: the installer never runs a third-party install.');

  if (opt('roster') === '-' && !yes) bad('--roster - requires --yes');
  if (!yes) rl = makeAsker({ input: stdin, output: stdout });
  if (yes && ![1, 2, 3].includes(Number(opt('level')))) bad('--level must be 1, 2 or 3 when --yes is set');
  if (yes && !opt('ais')) bad('--ais is required with --yes (comma-separated ids, see --list)');
  if (flag('no-apis') && opt('apis')) bad('--no-apis and --apis contradict each other');
  if (flag('no-apply') && flag('apply-snippets')) bad('--no-apply and --apply-snippets contradict each other');

  if (!structured) console.log('Looking for AI tools on your PATH...');
  const setup = inferSetup({ selected: opt('ais') ? selectedFromIds(opt('ais')) : undefined });
  if (!structured) console.log('  found: ' + (AIS.filter(ai => setup.detected.has(ai.id)).map(ai => `${ai.bin} (${ai.name})`).join(', ') || 'none'));
  if (setup.detected.has('opencode') && !opt('ais')) console.log('  OpenCode requires an explicit selection. Pick it by ID or number to enable it.');
  if (!opt('ais') && (!opt('level') || opt('level') === '1') && setup.selected.length > 1) {
    if (opt('primary') && opt('level') === '1') setup.selected = selectedFromIds(opt('primary'));
    else {
      console.log('Several tools found. Pick one for Level 1, or choose multiple for Level 2.');
      setup.selected = await askAis(opt('level') ? aisForLevel(1) : AIS, setup.detected);
    }
  }
  if (!setup.selected.length && !yes) {
    const available = opt('level') ? aisForLevel(Number(opt('level'))) : AIS;
    setup.selected = await askAis(available, setup.detected);
  }
  setup.level = opt('level') ? Number(opt('level')) : inferLevel(setup.selected);
  setup.primary = opt('primary') ? byId[opt('primary')]
    : (yes ? legacyPrimary(agentCandidates(setup.selected)) : inferPrimary(agentCandidates(setup.selected))) || null;
  setup.levelChosen = opt('level') !== null;
  setup.primaryChosen = opt('primary') !== null;
  setup.plansChosen = opt('plans') !== null;
  setup.effortChosen = flag('effort-auto');
  setup.dir = resolve(opt('dir') || './ai-orchestrator');
  setup.project = resolve(opt('project') || '.');
  setup.activationChosen = flag('apply-snippets') || flag('no-apply');
  setup.applySnippets = flag('apply-snippets');
  if (opt('tools')) {
    const result = resolveTools(opt('tools').split(',').map((value) => value.trim()).filter(Boolean));
    if (result.unknown.length) bad('unknown tool id(s): ' + result.unknown.join(', ') + ' (see --list)');
    setup.tools = result.tools;
  }
  if (opt('apis')) {
    const result = resolveApis(opt('apis').split(',').map((value) => value.trim()).filter(Boolean));
    if (result.unknown.length) bad('unknown provider id(s): ' + result.unknown.join(', ') + ' (see --list)');
    setup.apis = result.apis;
    if (setup.level < 3) bad('--apis only applies at level 3 (the gateway)');
  }
  validateSetup(setup);

  const modelOption = opt('models');
  const explicitModels = modelOption && modelOption !== 'none' ? readSnapshot(modelOption) : null;
  let prev = readManifest(setup.dir);
  setup.plans = opt('plans') !== null ? plansFromIds(opt('plans'), setup.selected) : plansFromManifest(prev, setup.selected);
  let plansKept = opt('plans') === null && Object.keys(setup.plans).length > 0;
  const sources = new Set(Object.keys(parsed.out));
  let files, installation;
  let included = opt('included');
  let coverageEdited = false;
  const rosterFlags = Boolean(opt('roster') || opt('metered') || opt('hermes-map'));
  let concise;
  let registrations = [];
  while (true) {
    validateSetup(setup);
    // Re-evaluate inherited choices after every edit, before previewing the destination.
    const sameProject = !prev?.project || prev.project === setup.project;
    const customRoster = Boolean(rosterFlags || included || coverageEdited);
    const inheritModels = !customRoster && modelOption === null && sameProject && setup.primary.id === 'claude-code' && prev?.models;
    setup.models = inheritModels ? validateSnapshot(prev.models) : explicitModels;
    const eligible = eligibleEffort(setup.selected, setup.plans);
    const consent = setup.effortChosen ? setup.effortAuto : sameProject && Array.isArray(prev?.effortAuto) ? prev.effortAuto : [];
    setup.effortAuto = sources.has('effort-auto') ? eligible : eligible.filter(id => consent.includes(id));
    if (!setup.activationChosen) setup.applySnippets = !opt('repair-worker') && !yes && !setup.primary.explicitOnly;
    // A toggle intended for another agent cannot authorize OpenCode activation.
    if (setup.primary.explicitOnly && setup.activationPrimary && setup.activationPrimary !== setup.primary) setup.applySnippets = false;
    if (customRoster && (setup.level !== 1 || modelOption !== null)) bad('Model lists require Level 1 and cannot be combined with --models.');
    if (setup.level === 1) {
      setup.rulesTarget = rulesTarget(setup.primary, setup.project);
      if (setup.primary.bin && !setup.models || customRoster) {
        setup.level1 = await modelChoices(setup.primary.id, included);
      } else setup.level1 = null;
    }
    installation = level2Setup(level1Setup(setup));
    if (installation.level === 2 || (installation.level === 3 && prev?.level >= 2)) {
      if (installation.level === 2) checkLevel2Activation(installation, prev);
      try { installation = { ...installation, pins: planPins(installation, prev, opt('pins'), flag('force')) }; }
      catch (error) { bad(error.message); }
    } else if (opt('pins')) bad('--pins requires --level 2');
    const { level, selected, primary, dir, project, tools, apis, plans, effortAuto, detected, applySnippets } = installation;
    concise = level === 1 && opt('response-format') !== 'detailed' && !tools.length;
    if (applySnippets) assertSnippetPrimary(primary);
    files = planFiles(installation);
    if (opt('repair-worker')) return repair(files, { id: opt('repair-worker'), dir, project, prevManifest: prev });
    if (level === 1) previewWorkerChanges(files, project);
    if (applySnippets) files.push(...planSnippetApplication({ primary, project, files, prevManifest: prev }));
    registrations = applySnippets ? planCompanionApplication({ primary, tools, project, files }) : [];
    files.push(...registrations);
    if (structured) {
      const effects = writeFiles(files, { dir, project, dry: true, force: flag('force'), upgradeRuntime: flag('upgrade-runtime'),
        updateDocs: flag('update-docs'), prevManifest: prev, backupExisting: applySnippets });
      console.log(JSON.stringify(previewLevel2(installation, files, prev, effects), null, 2));
      return;
    }
    const lvl = LEVELS.find((entry) => entry.id === level);
    const candidates = agentCandidates(selected);
    const agentFiles = files.filter((file) => file.root === 'project');
    const projectKinds = [
      [agentFiles.filter((file) => primary?.facts.agentDefinitions &&
         toPosixRel(file.rel).startsWith(primary.facts.agentDefinitions + '/')).length, 'subagents'],
      [agentFiles.filter((file) => toPosixRel(file.rel).startsWith('.claude/hooks/')).length, 'hooks']
    ].filter(([count]) => count).map(([count, kind]) => `${count} ${kind}`).join(' + ');
    const from = (key) => sources.has(key) ? ` (from --${key})` : '';
    const autoPrimary = !setup.primaryChosen && candidates.length > 1
      ? ` (chosen for you from ${candidates.map((ai) => ai.id).join(', ')}; pass --primary to decide it yourself)` : '';
    const detectedAccess = !sources.has('ais') && selected.every((ai) => detected.has(ai.id)) ? ' (detected on your PATH)' : '';
    const statedPlans = Object.entries(plans).map(([id, plan]) => `${id}=${plan.id}`).join(', ');
    if (level === 1) {
      console.log(`  ${discovery[primary.id] || 'Confirm available models and usage in the app.'}`);
      if (setup.level1) {
        const { models, assignments, warnings } = setup.level1;
        for (const row of models) console.log(`  ${row.id} (${row.access}) ${row.efforts?.join(', ') || ''}`);
        for (const warning of warnings) console.log(`  ${warning}`);
        if (models.length) console.log('  ' + Object.entries(assignments).map(([key, pick]) =>
          key + ' ' + (assignmentLabel(pick) || 'inherit')).join(' | '));
      }
      if (primary.rulesFile !== byId[primary.id].rulesFile && primary.rulesFile) {
        console.log(`  Project instruction target: ${primary.rulesFile}. Check precedence in a fresh session.`);
      }
    }
    if (concise) {
      console.log(`\nPlan\n  level    1 Beginner${from('level')}\n  primary  ${primary.id}${from('ais')}${from('primary')}${detectedAccess}`);
      console.log(`  folder   ${dir}\n  project  ${project}${projectKinds ? ' (' + projectKinds + ')' : ''}`);
      console.log('  tools    none (companions are opt-in)');
      if (!primary.rulesFile) console.log('  manual   PASTE-INTO-YOUR-AGENT.md');
      if (statedPlans) console.log('  plans    ' + statedPlans);
      console.log(`  files    ${files.length} (use --response-format detailed for individual paths and roles)`);
    } else {
      console.log(("\nPlan\n  level    " +
        `${lvl.id}` +
        " " +
        `${lvl.name}` +
        ": " +
        `${lvl.tagline}` +
        `${from('level')}` +
        "\n  access   " +
        `${selected.map((ai) => ai.id).join(', ')}` +
        `${from('ais')}` +
        `${detectedAccess}` +
        "\n  primary  " +
        `${primary.id}` +
        `${from('primary')}` +
        `${autoPrimary}` +
        "\n  tools    " +
        `${tools.map((tool) => tool.id).join(', ') || 'none (companions are opt-in)'}` +
        `${from('tools')}` +
        `${from('no-tools')}` +
        "\n  plans    " +
        `${statedPlans || 'not stated (your tools select the model)'}` +
        `${from('plans')}`)
        + (level >= 3 ? `\n  api keys ${apis.map((provider) => provider.id).join(', ') || 'none'}${from('apis')}${from('no-apis')}` : '')
        + (effortAuto.length || sources.has('effort-auto') ? `\n  auto effort ${effortAuto.join(', ') || 'none eligible'}${from('effort-auto')}` : '')
        + ("\n  folder   " +
          `${dir}` +
          `${from('dir')}` +
          "\n  project  " +
          `${project}` +
          `${projectKinds ? ' (' + projectKinds + ' go here)' : ''}` +
          `${from('project')}` +
          "\n  files    " +
          `${files.length}`));
    }
    for (const provider of apis) {
      if (provider.pricingNote) console.log(`  ${provider.pricingNote} ${provider.pricingSource}`);
      if (provider.modelsExpires < new Date().toISOString().slice(0, 10)) {
        console.log(`  Recheck ${provider.name} models before using this gateway. Last checked ${provider.modelsChecked}. ${provider.modelsSource}`);
      }
    }
    if (plansKept) console.log('  plans kept from the previous run');
    if (selected.some(ai => ai.id === 'opencode')) {
      console.log('  OpenCode requires --model provider/model or defaults.opencode.model in bin/lanes.json. Check the provider rate and permissions.');
    }
    if (setup.models) {
      const origin = inheritModels ? 'from this installation' : 'from --models';
      const tiers = setup.models.tiers;
      console.log(`  models   ${Object.keys(tiers).map(id => tiers[id].value).join(', ')} (${origin})`);
    } else if (prev?.models || modelOption === 'none') console.log('  models   no snapshot selected');
    if (level === 2) printLevel2Plan(previewLevel2(installation, files, prev, null));
    console.log(("  activation " +
      `${applySnippets && assertSnippetPrimary(primary) ? 'automatic' : 'manual'}` +
      `${from('apply-snippets')}` +
      `${from('no-apply')}`));
    for (const file of agentFiles) {
      if (concise && !file.applySnippet) continue;
      const path = join(project, file.rel);
      if (file.retireActivation) {
        console.log('    retire previous activation in ' + path);
        continue;
      }
      // The detailed dry-run decisions below account for edited and unchanged files.
      if ((flag('dry') || flag('dry-run')) && (!file.applySnippet || file.original?.equals(Buffer.from(file.content)))) {
        console.log(`    project file ${path}`);
        continue;
      }
      // Q8: a rules file that does not exist yet is created, not updated, and
      // there is nothing to back up. file.original is null exactly when this
      // run is the first to write it.
      const rulesCreated = file.applySnippet && file.rel === primary.rulesFile && file.original === null;
      const action = rulesCreated ? 'create'
        : file.applySnippet ? file.rel === primary.rulesFile ? 'update' : file.rel === join('.claude', 'settings.json') ? 'merge hooks into' :
           'merge config into'
        : 'write';
      const note = rulesCreated ? 'new file, marked block'
        : `${file.applySnippet && file.rel === primary.rulesFile ? 'marked block, ' : ''}backup kept if changed`;
      console.log(`    ${action} ${path} (${note})`);
    }
    if (primary.facts.agentDefinitions) console.log(`  subagent location: ${join(project,
       primary.facts.agentDefinitions)}; launch ${primary.bin} from ${project}`);
    if (!concise && agentFiles.length && !sources.has('project')) console.log(("\nNote: --project defaults to the current directory, so the " +
      `${projectKinds}` +
      " go to the current directory (" +
      `${project}` +
      "). Pass --project to put them somewhere else."));
    const assignment = assignRoles({ selected, primary, detected, plans, level });
    if (!concise) console.log('\n' + roleTable(assignment, stackContext(selected, primary, detected)));
    if (level >= 2 && !selected.some((ai) =>
       ai.facts.cliRun)) console.log(("\nWarning: no executable lanes selected; delegation is inactive. Use level 1 for a single-agent " +
      "setup, or add a supported CLI. Doctor will exit 13 until a lane is enabled."));
    const earlyProblems = writePreflightProblems(files, { dir, project });
    if (earlyProblems.length) bad('refusing to write:\n  ' + earlyProblems.join('\n  '));
    if (flag('dry') || flag('dry-run')) {
      if (!concise) for (const file of files) console.log('  - ' + (file.root === 'project' ? '[project] ' : '') + file.rel);
      const preview = writeFiles(files, { dir, project, dry: true, force: flag('force'), upgradeRuntime: flag('upgrade-runtime'),
        updateDocs: flag('update-docs'), prevManifest: prev, backupExisting: applySnippets });
      if (concise) console.log(`  would write ${preview.written.length} files`);
      else for (const path of preview.written) console.log('  would write ' + path);
      for (const path of preview.skipped) console.log('  would keep ' + path);
      for (const path of [...preview.conflicts, ...preview.docsConflict]) console.log(`  would keep ${path} (CONFLICT, edited)`);
      for (const path of [...preview.unverifiable, ...preview.docsUnverifiable]) console.log(`  would keep ${path} (UNVERIFIABLE)`);
      for (const path of preview.docsRenamed) console.log('  would rename ' + path);
      for (const path of preview.backups) console.log('  would back up ' + path);
      warnAboutGateway(preview.written, preview.conflicts, preview.unverifiable);
      if (preview.lanesWithheld.length) console.log(("  lanes withheld: " +
        `${preview.lanesWithheld.join(', ')}` +
        " (the kept bin/cli-run.mjs predates them; re-run with --upgrade-runtime to enable)"));
      console.log('\n--dry: nothing written.');
      rl && rl.close();
      return;
    }
    if (yes) break;
    const canChoose = level === 1 && setup.level1 && !setup.models;
    if (canChoose) console.log('Type c to review or change which models your subscription covers.');
    const go = (await ask('\nWrite these files?\n[Y/n/e]  (e to change anything above): ', 'y')).toLowerCase();
    if (go === 'y' || go === 'yes') break;
    if (go === 'c' && canChoose) {
      printCoverage(setup.level1);
      while (true) {
        const answer = await ask('Covered IDs separated by commas (blank clears all): ', null);
        try {
          resolveLevel1Models(primary.id, { roster: opt('roster'), included: answer, metered: opt('metered'), hermesMap: opt('hermes-map') });
          included = answer;
          coverageEdited = true;
          break;
        } catch (error) {
          console.log(error.message);
          if (!answer) bad('Check the supplied model options and restart.');
        }
      }
      continue;
    }
    if (go === 'e') {
      const oldPrimary = setup.primary.id;
      const oldDir = setup.dir;
      const oldPlans = setup.plans;
      await editSetup(setup, sources);
      if (setup.primary.id !== oldPrimary || level !== setup.level) {
        if (rosterFlags || opt('included')) bad('Restart with model choices for the new harness.');
        included = null;
        coverageEdited = false;
      }
      if (setup.plans !== oldPlans) plansKept = false;
      if (oldDir !== setup.dir) {
        prev = readManifest(setup.dir);
        if (!setup.plansChosen) {
          setup.plans = plansFromManifest(prev, setup.selected);
          plansKept = Object.keys(setup.plans).length > 0;
        }
      }
      continue;
    }
    if (go !== 'n' && go !== 'no') bad(canChoose ? 'answer y, n, e or c' : 'answer y, n or e');
    console.log('Nothing written.');
    rl && rl.close();
    return;
  }
  const { level, selected, primary, dir, project, tools, apis, plans, effortAuto, applySnippets } = installation;
  // Q1 safety: a doomed write (global agent config, path escape) must never
  // first run a real vendor status command such as `claude auth status`.
  // Check the same path safety writeFiles() will check, before any subprocess.
  const earlyProblems = writePreflightProblems(files, { dir, project });
  if (earlyProblems.length) bad('refusing to write:\n  ' + earlyProblems.join('\n  '));
  const { installHealthCheck, signInStatus } = await import('../src/postinstall.js');
  const authStatuses = signInStatus(selected);
  // Final remaining steps include the observed sign-in and MCP merge results.
  // Render before writing so README ownership and preservation stay unchanged.
  const applications = files.filter(file => file.applySnippet);
  files = [...planFiles({ ...installation, authStatuses, registrations }), ...applications];
  const plannedManifest = JSON.parse(files.find(file => file.rel === 'MANIFEST.json').content);

  // Reconfiguration: compare what a previous run recorded with what was asked now.
  const changed = prev
    ? ['level', 'primary'].filter((k) => String(prev[k]) !== String(k === 'level' ? level : primary ? primary.id : null))
        .concat(['ais', 'tools', 'apis'].filter((k) => JSON.stringify(prev[k] || []) !== JSON.stringify({ ais: selected, tools, apis }[k].map((x) => x.id))))
        .concat(JSON.stringify(prev.plans || {}) !== JSON.stringify(Object.fromEntries(Object.entries(plans).map(([id, p]) => [id, p.id]))) ? ['plans'] : [])
        .concat(JSON.stringify((prev.effortAuto || []).slice().sort()) !== JSON.stringify(effortAuto.slice().sort()) ? ['effortAuto'] : [])
        .concat(JSON.stringify(prev.models ?? null) !== JSON.stringify(plannedManifest.models ?? null) ? ['models'] : [])
        .concat(JSON.stringify(prev.level1?.assignments) !== JSON.stringify(plannedManifest.level1?.assignments) ? ['worker models'] : [])
        .concat(JSON.stringify(prev.roles || {}) !== JSON.stringify(plannedManifest.roles || {}) ? ['roles'] : [])
    : [];

  let written, skipped, upgraded, conflicts, unverifiable, lanesWithheld, docsUpdated, docsConflict, docsUnverifiable, docsRenamed;
  try {
    ({ written, skipped, upgraded, conflicts, unverifiable, lanesWithheld, docsUpdated, docsConflict, docsUnverifiable, docsRenamed } =
       writeFiles(files, { dir, project, force: flag('force'), upgradeRuntime: flag('upgrade-runtime'), updateDocs: flag('update-docs'),
          prevManifest: prev, backupExisting: applySnippets, onBackup: (path) => console.log('  backup ' + path) }));
  } catch (e) {
    if (e && e.code === 'PREFLIGHT') bad(e.message);
    throw e;
  }
  const ownedWritten = written.filter((w) => MACHINE_OWNED.has(toPosixRel(w)));
  console.log(`\nWrote ${written.length} file(s)` + (skipped.length ? `, kept ${skipped.length} existing:` : '.'));
  for (const s of skipped) console.log('  kept ' + s);
  warnAboutGateway(written, conflicts, unverifiable);
  const existingRuntime = files.filter((f) => f.root !== 'project' && RUNTIME.has(toPosixRel(f.rel))).length;
  if (prev || existingRuntime && (upgraded.length || conflicts.length || unverifiable.length) || docsUnverifiable.length) {
    console.log(("\nExisting installation found" +
      (`${prev ? ` (MANIFEST.json from generator ${prev.generatorVersion || 'pre-0.1.1'}, ${prev.generatedAt ||
         'undated'}; this run is ${GENERATOR_VERSION})` : ' (no MANIFEST.json: it predates 0.1.1)'}`) +
      "."));
    if (prev) {
      if (changed.length) {
        console.log(`  selection changed: ${changed.join(', ')}`);
        console.log(`  applied: ${ownedWritten.join(', ') || 'nothing'} (machine-owned files refresh when changed)`);
        if (changed.includes('roles')) console.log(("  the role assignment changed; MANIFEST.json and aunx route are current. Any kept documents may " +
          "still carry the previous assignment."));
      } else console.log('  selection identical.');
    }
    if (lanesWithheld.length) console.log(("  lanes withheld: " +
      `${lanesWithheld.join(', ')}` +
      " (the kept bin/cli-run.mjs predates them; re-run with --upgrade-runtime to enable)"));
    if (upgraded.length) console.log(("  runtime upgraded: " +
      `${upgraded.join(', ')}` +
      " " +
      (`${flag('upgrade-runtime') ? '(--upgrade-runtime: replaced whether or not you had edited them)' :
         '(each installed copy matched the hash of a previous run, so nobody had edited it)'}`)));
    if (conflicts.length) {
      console.log(`  runtime CONFLICT, kept: ${conflicts.join(', ')}`);
      console.log(("    these differ from what a previous run generated, so you edited them. The fixes in this release " +
        "were NOT applied to them."));
      console.log(("    Options: move your copy aside and re-run; or --upgrade-runtime to replace runtime files only; or " +
        "--force to replace current generated files."));
    }
    if (unverifiable.length) {
      console.log(`  runtime kept, UNVERIFIABLE: ${unverifiable.join(', ')}`);
      console.log(("    the previous install left no manifest, so it is not possible to tell whether you edited these. " +
        "Executable fixes were NOT applied."));
      console.log(("    Re-run with --upgrade-runtime to replace runtime files only (documents stay), or --force to " +
        "replace everything."));
    }
    if (docsUpdated.length) console.log(("  documents updated: " +
      `${docsUpdated.join(', ')}` +
      " (each matched the hash of a previous run, so nobody had edited them)"));
    if (docsRenamed.length) console.log(`  documents renamed: ${docsRenamed.join(', ')} (the old copy matched its installed hash)`);
    if (docsConflict.length) {
      console.log(`  document CONFLICT, kept: ${docsConflict.join(', ')}`);
      console.log(("    these differ from what a previous run generated, so you edited them. Edit them by hand; --force " +
        "replaces current generated paths. Edited legacy briefs stay."));
    }
    if (docsUnverifiable.length) {
      console.log(`  documents kept, UNVERIFIABLE: ${docsUnverifiable.join(', ')}`);
      console.log(("    the previous install left no manifest, so --update-docs cannot tell your edits from generated " +
        "text. --force replaces current generated paths. Unverifiable legacy briefs stay."));
    }
    if (skipped.length && prev && changed.length &&
       !flag('update-docs')) console.log(("  documents kept: they may describe the old selection. --update-docs regenerates the ones you have " +
      "not edited; --force regenerates all of them (this overwrites your edits)."));
  }

  // 6. Print manual installation commands for missing CLIs.
  const missing = selected.filter((a) => a.bin && !which(a.bin));
  if (missing.length) {
    console.log('\nInstall these yourself (binary presence checked; versions need your verification):');
    for (const a of missing) {
      const command = a.install.npm
        ? 'npm install -g ' + npmSpec(a)
        : a.install.script
          ? ("curl -fsSL " +
            `${a.install.script}` +
            " -o /tmp/" +
            `${a.id}` +
            "-install.sh && less /tmp/" +
            `${a.id}` +
            "-install.sh && bash /tmp/" +
            `${a.id}` +
            "-install.sh")
          : a.install.brew ? `brew install ${a.install.brew}` : 'Follow the vendor setup guide';
      console.log(("  " +
        `${a.name}` +
        ": " +
        `${command}` +
        "\n    " +
        `${a.install.url ? 'official guide' : 'install script'}` +
        ": " +
        `${a.install.url || a.install.script}`));
    }
  }

  // 7. Run the presence check, then print only the remaining actions. The
  // generated README renders the same array for a fresh installation (#20).
  await installHealthCheck({ level, selected, primary, dir });
  if (level === 2) {
    try { printLevel2Check(verifyLevel2(readManifest(dir), { dir, project })); }
    catch (error) { console.error('Files installed. Verification incomplete: ' + error.message); }
  }
  if (level === 1) {
    try { printVerification(verifyLevel1({ dir, project })); }
    catch (error) {
      console.error('Files installed. Verification incomplete: ' + error.message);
      process.exitCode = 1;
    }
  }
  const steps = activationSteps({ level, selected, primary, tools, dir, project, applySnippets, authStatuses, registrations });
  console.log("\nWhat's left for you:");
  steps.forEach((st, i) => console.log(`  ${i + 1}. ${st}`));
  if (!steps.length) console.log(level === 1 ? '  Check the active rule and model in a fresh session.' : '  Nothing left to do.');
  console.log(`\nStart here: ${join(dir, 'README.md')} (written for level ${level} and the AIs you picked).`);
  console.log('\nIf this saved you time, a star helps people find it: https://github.com/aunysillyme/model-orchestrator\n');
  rl && rl.close();
}

import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
function isEntryPoint() {
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === pathToFileURL(realpathSync(fileURLToPath(import.meta.url))).href;
  } catch {
    return false;
  }
}
if (isEntryPoint()) main().catch((e) => {
  console.error('model-orchestrator: ' + (e && e.message ? e.message : e));
  process.exit(e && ['EOF', 'UNINSTALL', 'PREFLIGHT', 'USAGE'].includes(e.code) ? 2 : 1);
});
