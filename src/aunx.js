import { spawn } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST_BYTE_CAP, readRegularFile } from './bounded-file.js';
import { byId } from './catalog.js';
import { hermesChoice } from './level1-hermes.js';
import { verifyLevel1 } from './level1-verify.js';
import { ROLE_SPECS, helperSuggestion } from './roles.js';
import { routeClass, takeClassFlags } from './classes.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const COMMON = join(ROOT, 'templates', 'common');
const HELP = `aunx: model router tools for AI coding agents

  aunx [installer flags]              Run the model-orchestrator installer
  aunx cli-run [--dir PATH] <args>     Run a lane; --dir names a project's own runner
  aunx route --explain --policy FILE "<task>"  Preview eligible workers and checks
  aunx coordinate --policy FILE --verify CMD "<task>"  Run and verify a task
  aunx learn --summary|--recommend|--export   Inspect local outcomes
  aunx dashboard > report.html         Save a local report
  aunx route-metrics [--summary]      Read the local routing summary
  aunx models --help                 Resolve current Claude models or check installed agent pins
  aunx opencode --discover [--prefer-local] [--provider ID] [--free-label]
  opencode models | aunx opencode [--used FILE] [--json]
                                      Suggest roles for listed models you can choose manually
  aunx brief [PATH]                   Print the task brief template, or scaffold it at PATH
  aunx brief new [PATH]               Create TASK_BRIEF.md
  aunx context [new] [PATH]           Create CONTEXT.md
  aunx checks [new] [PATH]            Create ACCEPTANCE_CHECKS.json
  aunx checks run [PATH]              Run local checks; exit 1 on any FAIL. checks run executes
                                       the commands in your checks file, so run it only on files you trust.
  aunx route [--dir PATH] "<task>"    Suggest a stack role, tier and effort
  aunx route --class frontier|fast|swarm [--data public|private] [--write] [--json]
                                      First enabled, installed and eligible lane for that class

Route reads MANIFEST.json from --dir, then ./ai-orchestrator, then the current
directory. \`aunx route --class\` reads classes.json the same way and checks the
corresponding bin/lanes.json when present. It reads regular JSON files of at
most 1 MiB and executes no project code.
cli-run reads ./ai-orchestrator/bin/lanes.json when present, or --dir for a
custom rules folder. The health check executes the packaged runner.

Scaffolds preserve existing files. Check commands run only with checks run.
Use aunx install --help for the installer flags (or model-orchestrator --help).
Use aunx cli-run --help for the lane runner flags.
`;

function regular(path) {
  try { return lstatSync(path).isFile(); } catch { return false; }
}

// Run Node entry points directly, including on Windows. No command shell parses lane prompts.
export function runNode(path, args) {
  return new Promise(resolveExit => {
    const child = spawn(process.execPath, [path, ...args], { stdio: 'inherit' });
    const handlers = new Map();
    for (const signal of ['SIGINT', 'SIGTERM']) {
      const handler = () => { try { child.kill(signal); } catch {} };
      handlers.set(signal, handler);
      process.on(signal, handler);
    }
    const cleanup = () => { for (const [signal, handler] of handlers) process.removeListener(signal, handler); };
    child.once('error', error => { cleanup(); console.error(`aunx: ${error.message}`); resolveExit(2); });
    child.once('close', (code, signal) => { cleanup(); resolveExit(code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1)); });
  });
}

// dir stays undefined unless --dir is given explicitly: the project runner is
// opt-in, never a default guessed from the current directory (R1).
function runnerArgs(args) {
  const rest = [];
  let dir;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--') { rest.push(...args.slice(i)); break; }
    if (args[i] === '--dir' || args[i].startsWith('--dir=')) {
      if (dir !== undefined) throw new Error('duplicate --dir');
      dir = args[i] === '--dir' ? args[++i] : args[i].slice(6);
      if (!dir || dir.startsWith('--')) throw new Error('--dir needs a path');
    } else rest.push(args[i]);
  }
  return { dir: dir === undefined ? undefined : resolve(dir), rest };
}

export function scaffold(template, target) {
  const path = resolve(target);
  const parts = dirname(path).slice(parse(path).root.length).split(sep).filter(Boolean);
  let parent = parse(path).root;
  for (const part of parts) {
    parent = join(parent, part);
    try {
      const stat = lstatSync(parent);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`scaffold parent must be a real directory: ${parent}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      mkdirSync(parent);
    }
  }
  try {
    writeFileSync(path, readFileSync(join(COMMON, template)), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`${basename(path)} already exists; kept it`);
    return 0;
  }
  console.log(`Created ${path}`);
  return 0;
}

function readChecks(path) {
  const config = JSON.parse(readRegularFile(path, MANIFEST_BYTE_CAP).toString('utf8'));
  if (!config || config.version !== 1 || !Array.isArray(config.checks) ||
     !config.checks.length) throw new Error('expected version: 1 and a non-empty checks array');
  const ids = new Set();
  for (const check of config.checks) {
    if (!check || typeof check.id !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(check.id) ||
       ids.has(check.id)) throw new Error('each check needs a unique id (letters, digits, _, . or -)');
    ids.add(check.id);
    if (check.manual !== true && !(typeof check.command === 'string' && check.command.trim()) && !(Array.isArray(check.command) &&
       check.command.length && check.command.every(s => typeof s === 'string' && s.length > 0 &&
          !s.includes('\0')))) throw new Error(`${check.id}: command must be a string or a non-empty argv array`);
    if (typeof check.command === 'string' && check.command.includes('\0')) throw new Error(`${check.id}: command contains a null byte`);
    if (check.cwd !== undefined && (typeof check.cwd !== 'string' || !check.cwd)) throw new Error(`${check.id}: cwd must be a path`);
    if (check.timeoutMs !== undefined && (!Number.isInteger(check.timeoutMs) || check.timeoutMs < 1 ||
       check.timeoutMs > 3600000)) throw new Error(`${check.id}: timeoutMs must be between 1 and 3600000`);
  }
  return config.checks;
}

function runCheck(command, args, options, cwd, timeoutMs, killTree) {
  return new Promise(resolveCheck => {
    let child, timer, settled = false, timedOut = false, interrupted;
    const stop = () => {
      if (!child?.pid) return;
      try { killTree(child.pid); }
      catch { try { child.kill('SIGKILL'); } catch { /* already exited */ } }
    };
    const finish = (status, signal, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.off('SIGINT', onInterrupt);
      process.off('SIGTERM', onTerminate);
      stop();
      resolveCheck({ status, signal, error: timedOut ? { code: 'ETIMEDOUT' } : error, interrupted });
    };
    const onSignal = signal => { interrupted ||= signal; stop(); };
    const onInterrupt = () => onSignal('SIGINT');
    const onTerminate = () => onSignal('SIGTERM');
    process.on('SIGINT', onInterrupt);
    process.on('SIGTERM', onTerminate);
    try {
      child = spawn(command, args, { ...options, cwd, stdio: 'inherit', detached: process.platform !== 'win32' });
      child.once('error', error => finish(null, null, error));
      child.once('exit', (status, signal) => finish(status, signal));
      timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
      if (interrupted) stop();
    } catch (error) { finish(null, null, error); }
  });
}

export async function runChecks(file) {
  const path = resolve(file);
  // Validate the whole file before the first command can mutate anything.
  const checks = readChecks(path);
  const { killTree, windowsSpawnPlan } = await import('../bin/cli-run.mjs');
  let failed = false;
  for (const check of checks) {
    if (check.manual === true) {
      console.log(`FAIL ${check.id}: manual check is UNVERIFIED`);
      failed = true;
      continue;
    }
    const cwd = resolve(dirname(path), check.cwd || '.');
    let command, args, options = {};
    if (typeof check.command === 'string') {
      command = check.command;
      args = [];
      options.shell = true; // Explicit local shell program supplied by the checks file's author.
    } else {
      const argv = [...check.command];
      if (argv[0] === 'node') argv[0] = process.execPath;
      const plan = windowsSpawnPlan(argv);
      if (plan.refuse) {
        console.log(`FAIL ${check.id}: ${plan.refuse}`);
        failed = true;
        continue;
      }
      ({ command, args, options = {} } = plan);
    }
    const result = await runCheck(command, args, options, cwd, check.timeoutMs || 30000, killTree);
    const pass = !result.error && result.status === 0;
    failed ||= !pass;
    console.log((`${pass ? 'PASS' : 'FAIL'}` +
      " " +
      `${check.id}` +
      ": " +
      `${result.error ? result.error.code : result.signal ? `signal ${result.signal}` : `exit ${result.status}`}`));
    if (result.interrupted) return result.interrupted === 'SIGINT' ? 130 : 143;
  }
  return failed ? 1 : 0;
}

// Unlike a runner lookup, this discovers data only. lstat plus O_NOFOLLOW
// refuses symlinks; an identity check and bounded read cover replacement/growth.
/** @param {{dir?: string, cwd?: string}} [options] */
function routingManifest({ dir, cwd = process.cwd() } = {}) {
  const candidates = [
    ...(dir === undefined ? [] : [join(resolve(cwd, dir), 'MANIFEST.json')]),
    join(cwd, 'ai-orchestrator', 'MANIFEST.json'),
    join(cwd, 'MANIFEST.json')
  ];
  const roleIds = new Set(ROLE_SPECS.map(spec => spec.id));
  for (const path of new Set(candidates)) {
    try {
      const manifest = JSON.parse(readRegularFile(path, MANIFEST_BYTE_CAP).toString('utf8'));
      const roles = manifest?.roles;
      if (!roles || typeof roles !== 'object' || Array.isArray(roles) || !Object.keys(roles).length) continue;
      if (Object.entries(roles).some(([id, role]) => !roleIds.has(id) || !role || typeof role !== 'object' || Array.isArray(role)
          || (role.ai !== null && (typeof role.ai !== 'string' || !role.ai))
          || !['main-agent', 'cli-run', 'subagent', 'manual', 'local', 'none'].includes(role.via)
          || ['agent', 'tier', 'command', 'why', 'reason'].some(key => role[key] !== undefined && typeof role[key] !== 'string'))) continue;
      return manifest;
    } catch {
      // Missing, invalid, non-regular or unreadable JSON is an absent manifest.
    }
  }
  return null;
}

export function readManifestRoles(options = {}) {
  return routingManifest(options)?.roles ?? null;
}

function embeddingAdvice(manifest, task) {
  if (/\b(private|confidential|local[- ]only|offline|sensitive)\b/i.test(task)) {
    return 'Suggestion: use an approved local embedding backend for both documents and queries. Keep the model and dimensions consistent.';
  }
  const lines = ['Suggestion: embeddings for retrieval. Use the same model and dimensions for queries and indexed documents.'];
  if (manifest?.level === 3 && Array.isArray(manifest.apis) && manifest.apis.includes('google')) {
    lines.push('Google was selected. Check vm/gateway.config.yaml for google-embed or google-embed-text before using /v1/embeddings.');
    lines.push('Check data permissions and rates first. Keep private content on an approved local backend.');
  } else {
    lines.push('No Google embedding route confirmed. Check the index configuration before choosing a local or hosted embedding provider.');
  }
  return lines.join('\n');
}

// A single verify assignment covers two prompts. Older manifests also name
// the finding agent for both. External verification stays on its chosen lane.
function taskAssignment(route, roles, level) {
  const assignment = roles?.[route?.role];
  if (route?.agent === 'done-verifier' && assignment?.via === 'main-agent' && assignment.agent === 'finding-verifier'
    && (byId[assignment.ai]?.facts?.agentDefinitions || level === 1 && byId[assignment.ai]?.level1?.facts?.agentDefinitions)) {
    return { ...assignment, agent: route.agent };
  }
  return assignment;
}

const clean = value => String(value).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
function stackSuggestion(assignment) {
  if (!assignment) return 'Your stack: none selected. Re-run the installer to assign this role.';
  const reason = assignment.why || assignment.reason;
  if (!assignment.ai) return `Your stack: none selected${reason ? `. ${clean(reason)}` : '.'}`;
  const name = clean(byId[assignment.ai]?.name || assignment.ai);
  let via;
  if (assignment.command) via = '`' + clean(assignment.command.startsWith('cli-run ') ? `aunx ${assignment.command}` : assignment.command) + '`';
  else if (assignment.agent) via = '`' + clean(assignment.agent) + '` on your main agent';
  else via = { 'main-agent': 'your main agent', local: 'your local runtime', manual: 'manual handoff', subagent: 'a subagent', 'cli-run':
     'cli-run' }[assignment.via];
  if (assignment.ai === 'claude-code' && assignment.via === 'cli-run' && assignment.command === 'cli-run claude' && assignment.preferredTransport === 'mcp') {
    via = `connected Claude worker MCP when available; fallback ${via}`;
  }
  return `Your stack: ${name}, via ${via || 'your selected tool'}${reason ? ` (${clean(reason)})` : ''}.`;
}

// Ordered by the action requested. These are suggestions, so the project rules remain authoritative.
/** @type {Array<[RegExp, string, string, string, string, string]>} */
const ROUTES = [
  [/\b(verify|reproduce|validate|confirm|check)\b.*\b(findings?|reports?|bugs?)\b/, 'finding-verifier', 'working model', 'high',
     'Reproduce each claim against the named evidence.', 'verify'],
  [new RegExp(
    "\\b(definition[- ]of[- ]done|acceptance " +
    "checks?|completion|finished|done)\\b.*\\b(check|verify|met|audit)\\b|\\b(check|verify)\\b.*\\b(done|comple" +
    "te|completion|acceptance)\\b"
  ), 'done-verifier', 'cheap model', 'low', 'Probe the stated definition of done.', 'verify'],
  [/\b(review|audit)\b/, 'code-reviewer', 'working model', 'high', 'Review the change and reproduce potential defects.', 'review'],
  [/\b(latest|current|live|news|search|browse|research|look up)\b/, 'live-researcher', 'working model', 'medium',
     'Fetch current evidence before drawing a conclusion.', 'research'],
  [/\b(read(?:ing)?|summari[sz]e|digest|scan)\b.*\b(files|notes|documents|codebase|repo|folder)\b/, 'reader', 'cheap model', 'low',
     'Read the requested files and return cited facts.', 'read'],
  [/\b(design|architect(?:ure)?|ambiguous|tradeoffs?|plan|strategy|unknown cause|find why|debug|diagnose|investigate)\b/, 'deep-planner',
     'planning model', 'xhigh', 'Resolve the design and interfaces before building; use equivalent effort where xhigh is unavailable.', 'plan'],
  [/\b(rename|format|sort|classify|tag|bulk|mechanical|replace|lint)\b/, 'bulk-worker', 'cheap model', 'low',
     'Apply a repeatable mechanical change.', 'bulk'],
  [/\b(build(?:ing)?|implement|code|fix|create|write|add|refactor)\b/, 'builder', 'working model', 'high',
     'Build within a task brief and run its acceptance checks.', 'build']
];

export function suggestRoute(task) {
  const text = task.toLowerCase();
  // Keep tasks about implementing, reviewing or researching retrieval on
  // their usual engineering routes. Direct vector requests need no agent.
  const vectors = /\b(?:semantic search|vector search|vector similarity|embeddings?)\b/.test(text);
  const embed = /^(?:please )?(?:re-?)?embed\b.*\b(text|queries|documents?|files?|passages?|images?|corpus|notes?|chunks?)\b/.test(text);
  if ((vectors || embed) && !/\b(review|audit|verify|check|compare|explain|research|latest|news|browse|current)\b/.test(text)) {
    if (/\b(debug|design|architect|plan|diagnose)\b/.test(text)) {
      return raiseForRisk(text, { role: 'plan', agent: 'deep-planner', tier: 'planning model', effort: 'xhigh',
        reason: 'Plan the index and retrieval tests.' });
    }
    if (/\b(build|implement|add|fix|refactor|write)\b/.test(text)) {
      return raiseForRisk(text, { role: 'build', agent: 'builder', tier: 'working model', effort: 'high', reason: 'Test retrieval against known queries.' });
    }
    const request = /^(?:(?:please )?(?:generate|compute|create|get|make|run|use|perform|find)\b|semantic search\b|vector search\b)/;
    if (!RISK.test(text) && !CHANGE.test(text) && (embed || request.test(text))) {
      return { role: 'embeddings', agent: null, tier: null, effort: null, reason: 'No chat worker is required for vector generation.' };
    }
  }
  for (const [pattern, agent, tier, effort, reason, role] of ROUTES) {
    if (pattern.test(text)) return raiseForRisk(text, { agent, tier, effort, reason, role });
  }
  // An unmatched risky change ("drop table users") still gets the guarded build route;
  // an unmatched question about a risky topic ("explain the production auth flow") stays unknown.
  return RISK.test(text) && CHANGE.test(text) ? raiseForRisk(text, { role: 'build' }) : null;
}

// Production, auth, payments, secrets and schema work are high-stakes even
// when the wording sounds mechanical ("rename", "replace"), so they never
// stay on the cheap tier at low effort (TIERS.md: security or irreversible
// work needs xhigh on the builder).
const RISK = new RegExp([
  /\b(prod|production|o?auth(?:2|entic\w*|ori[sz]\w*|n|z)?|payments?|billing)\b/.source,
  /\b(secrets?|credentials?|migrations?|databases?|schemas?)\b/.source,
  /\b(drop|delete|truncate|rename|alter|replace)\b.*\b(tables?|columns?)\b/.source
].join('|'));
const CHANGE = /\b(drop|delete|truncate|remove|wipe|alter|migrate|rotate|revoke|deploy|change|update|modify|move|switch|enable|disable)\b/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh'];

function raiseForRisk(text, route) {
  const match = text.match(RISK);
  if (!match) return route;
  const why = ` Risk: "${match[0]}" touches production, auth, payments, secrets or schema; name the boundary and test it.`;
  if (route.role === 'bulk' || route.role === 'build') {
    return { agent: 'builder', tier: 'working model', effort: 'xhigh', reason:
       'Build within a task brief and run its acceptance checks; use equivalent effort where xhigh is unavailable.' + why, role: 'build', risk: true };
  }
  const tier = route.tier === 'cheap model' ? 'working model' : route.tier;
  const effort = EFFORTS.indexOf(route.effort) < EFFORTS.indexOf('high') ? 'high' : route.effort;
  return { ...route, tier, effort, reason: route.reason + why, risk: true };
}

export async function main(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) { console.log(HELP); return 0; }
  const [command, ...rest] = args;
  if (['coordinate','learn','dashboard','optimize'].includes(command) ||
      (command === 'route' && rest.some(a => ['--adaptive','--explain','--policy'].includes(a)))) {
    const api = await import('./coordination/cli.js');
    return api.command(command,rest,suggestRoute);
  }
  if (command === 'models') {
    const { modelsMain } = await import('./models.js');
    return modelsMain(rest);
  }
  if (command === 'opencode') {
    const { opencodeMain } = await import('./opencode.js');
    return opencodeMain(rest);
  }
  if (command === 'install') return runNode(join(ROOT, 'bin', 'cli.js'), rest);
  if (command === 'cli-run') {
    const { main: runnerMain } = await import('../bin/cli-run.mjs');
    const parsed = runnerArgs(rest);
    const here = join(parsed.dir || join(process.cwd(), 'ai-orchestrator'), 'bin');
    if (parsed.rest.includes('--doctor')) {
      try { lstatSync(join(here, 'lanes.json')); } catch (error) {
        if (error.code === 'ENOENT') console.error('doctor: no installed lanes.json found; pass --dir PATH to inspect a custom rules folder.');
      }
      return runnerMain(parsed.rest, { here });
    }
    // The packaged runner is the default. A project's own runner only runs
    // when --dir names it explicitly (R1); this is the one place cli-run
    // dispatch can execute code from outside the package.
    if (parsed.dir !== undefined) {
      const local = join(parsed.dir, 'bin', 'cli-run.mjs');
      if (regular(local)) {
        console.error(`aunx: using project runner ${local}`);
        return runNode(local, parsed.rest);
      }
    }
    return runnerMain(parsed.rest, { here });
  }
  if (command === 'route-metrics') {
    return runNode(join(ROOT, 'templates', 'agents', 'snippets', 'route-metrics.mjs'), rest.length ? rest : ['--summary']);
  }
  if (command === 'brief' && rest.length === 0) { process.stdout.write(readFileSync(join(COMMON, 'TASK_BRIEF.md'), 'utf8')); return 0; }
  if (['brief', 'context', 'checks'].includes(command)) {
    if (rest.length === 1 && ['--help', '-h'].includes(rest[0])) { console.log(HELP); return 0; }
    if (command === 'checks' && rest[0] === 'run') {
      if (rest.length > 2) throw new Error('usage: aunx checks run [PATH]');
      return runChecks(rest[1] || 'ACCEPTANCE_CHECKS.json');
    }
    const tail = rest[0] === 'new' ? rest.slice(1) : rest;
    if (tail.length > 1 || tail[0]?.startsWith('-')) throw new Error(`usage: aunx ${command} [new] [PATH]`);
    const template = { brief: 'TASK_BRIEF.md', context: 'CONTEXT.md', checks: 'ACCEPTANCE_CHECKS.json' }[command];
    return scaffold(template, tail[0] || template);
  }
  if (command === 'route') {
    if (rest.length === 1 && ['--help', '-h'].includes(rest[0])) { console.log(HELP); return 0; }
    const parsed = runnerArgs(rest);
    const classFlags = takeClassFlags(parsed.rest);
    if (classFlags) return routeClass(classFlags, { dir: parsed.dir });
    if (parsed.rest.length !== 1 || !parsed.rest[0].trim()) throw new Error('usage: aunx route [--dir PATH] "<task>"');
    const manifest = routingManifest({ dir: parsed.dir });
    // A local-only request must never fall through to a generic external job.
    if (manifest?.level === 2 && (/\b(private|confidential|sensitive|secrets?|credentials?|offline|local[- ]only|non[- ]?public|not public)\b/i
      .test(parsed.rest[0]) || /\b(keep|stay|remain|run|process)\b.*\blocal(?:ly)?\b/i.test(parsed.rest[0]))) {
      const id = manifest.roles.private?.ai;
      const local = Array.isArray(manifest.ais) && manifest.ais.includes(id) && byId[id]?.facts?.runsLocally === true;
      console.log('Suggestion: private | local only. ' + (local
        ? 'Confirm ' + byId[id].name + ' runs entirely on this machine before use.'
        : 'No local worker is assigned. Keep this task on the machine and do not delegate.'));
      return 0;
    }
    const route = helperSuggestion(parsed.rest[0], manifest) || suggestRoute(parsed.rest[0]);
    if (route?.role === 'embeddings') {
      console.log(embeddingAdvice(manifest, parsed.rest[0]));
      return 0;
    }
    const roles = manifest?.roles;
    const assignment = taskAssignment(route, roles, manifest?.level);
    if (manifest?.level === 1) {
      if (!route) { console.log('Suggestion: unknown task category. Read your ORCHESTRATOR.md and choose a route for the task.'); return 0; }
      console.log(`Suggestion: ${route.role} | tier: ${route.tier}`);
      let worker, mapped;
      try {
        const report = verifyLevel1({ dir: resolve(parsed.dir || 'ai-orchestrator'), project: process.cwd() });
        if (!report.filesReady || report.client !== 'detected') console.log('Project route unverified. Run --verify and review kept files.');
        else if (!route.risk) {
          worker = report.workers.find(entry => entry.id === assignment?.agent && entry.id === route.agent);
          const tier = { 'cheap model': 'fast', 'working model': 'standard', 'planning model': 'deep' }[route.tier];
          if (report.harness === 'hermes') mapped = hermesChoice(manifest.level1, tier);
        }
      } catch (error) {
        console.log('Cannot verify the project route. ' + clean(error.message));
      }
      if (mapped) {
        console.log(`Hermes advisory: confirm tasks[].option "${mapped.alias}" selects ${mapped.model} and check fallback coverage. Observed model unknown.`);
      } else if (worker?.status === 'current' && worker.requested) {
        console.log(stackSuggestion(assignment));
        console.log(`Requested model: ${worker.requested} | effort: ${worker.effort || 'inherit'} | observed: unknown`);
      } else console.log('Keep the current session until worker settings and coverage are confirmed. Observed model unknown.');
      console.log('Confirm against your ORCHESTRATOR.md.');
      return 0;
    }
    console.log(route ? ("Suggestion: " +
      `${route.role}` +
      " | tier: " +
      `${route.tier}` +
      " | effort: " +
      `${route.effort}` +
      "\nAgent: " +
      `${assignment?.ai ? clean(assignment.agent || assignment.ai) : route.agent}` +
      "\n" +
      `${roles ? stackSuggestion(assignment) + '\n' : ''}` +
      `${route.reason}` +
      " Confirm against your ROUTING.md.") : 'Suggestion: unknown task category. Read your ROUTING.md and choose a route for the task.');
    if (!roles) console.log('No install found; run the installer or pass --dir to see who your stack assigns.');
    return 0;
  }
  if (command && !command.startsWith('-')) {
    throw new Error(("unknown aunx subcommand: " +
      `${command}` +
      "\nAvailable subcommands: install, cli-run, route-metrics, brief, context, checks, route, models, opencode"));
  }
  return runNode(join(ROOT, 'bin', 'cli.js'), args);
}
