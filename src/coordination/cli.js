import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readRegularFile } from '../bounded-file.js';
import { parseClasses, resolveCapabilityClass } from '../classes.js';
import { readReport } from '../level2.js';
import { badRouteValue, laneConfig, LANE_FLAGS } from '../../bin/cli-run.mjs';
import { classify, plan, validId, validate } from './plan.js';
import { dashboard, digest, history, summary, transaction } from './history.js';
import { coordinate, dispatch } from './run.js';

const boolean = { type: 'boolean' };
const string = { type: 'string' };
const common = {
  dir: string,
  policy: string,
  data: string,
  write: boolean,
  session: string,
  files: string,
  context: string,
  current: string,
  cached: string,
  'context-file': string,
  depth: string,
  tools: string,
  adaptive: boolean,
  explain: boolean,
  json: boolean,
  snapshot: string,
  'retry-safe': boolean,
  advice: string
};

function parse(args, options) {
  const parsed = parseArgs({ args, options, allowPositionals: true, tokens: true });
  const seen = new Set();
  for (const token of parsed.tokens) {
    if (token.kind !== 'option') continue;
    if (seen.has(token.name) && token.name !== 'verify') throw new Error('Duplicate option');
    seen.add(token.name);
  }
  return parsed;
}

function number(s = '0') {
  if (!/^\d{1,8}$/.test(s)) throw new Error('Use a nonnegative integer');
  return Number(s);
}

function recommendation(path, workers) {
  if (!path) return '';
  const data = readReport(path, '--advice');
  // Import a saved selection only. Never execute a provider URL or insert an unknown model.
  const choice = data.providers?.[0] ?? data.provider ?? data;
  const matches = workers.filter((w) =>
    data.worker
      ? w.id === data.worker
      : (choice.model === w.model || choice.model === w.family + '/' + w.model) &&
        (!choice.provider || choice.provider === w.family || choice.provider === w.provider)
  );
  if (matches.length !== 1) throw new Error('Advice must identify one approved worker');
  return matches[0].id;
}

export function eligibility(classes, config, data) {
  const available = new Map();
  return (w, write) => {
    const key = w.id + ':' + write;
    if (available.has(key)) return available.get(key);
    const defaults = config.defaults[w.lane] || {};
    const flags = Object.hasOwn(LANE_FLAGS, w.lane) && LANE_FLAGS[w.lane];
    if (
      !flags ||
      badRouteValue('model', w.model) ||
      (w.effort != null && (!flags.effort || !['low', 'medium', 'high', 'xhigh', 'max'].includes(w.effort))) ||
      (w.provider != null && (!flags.provider || badRouteValue('provider', w.provider)))
    )
      throw new Error('Invalid model, effort or provider for ' + w.id);
    if (['model', 'effort', 'provider'].some((k) => defaults[k] != null && defaults[k] !== w[k]))
      return 'project pin mismatch';
    const result = resolveCapabilityClass(
      { eligibility: classes.eligibility, classes: { selected: [w] } },
      { name: 'selected', data, write, enabled: config.enabled, openCodePin: config.defaults.opencode?.model }
    );
    const why = result.lane ? '' : result.skipped[0].reason;
    available.set(key, why);
    return why;
  };
}

function prepare(v, task, suggest, ledger) {
  if (!v.policy) throw new Error('Name a reviewed --policy FILE');
  const policy = validate(readReport(v.policy, '--policy'));
  if (v.subscriptions) policy.subscriptionsOnly = true;
  const hash = digest(policy);
  const dir = resolve(v.dir || 'ai-orchestrator');
  const here = join(dir, 'bin');
  const classes = parseClasses(readRegularFile(join(dir, 'classes.json'), 1048576).toString('utf8'));
  readRegularFile(join(here, 'lanes.json'), 1048576);
  const config = laneConfig(here);
  if (!classes || !config) throw new Error('Invalid classes or lane configuration');
  const notes = v['context-file'] == null ? '' : readRegularFile(v['context-file'], 8192).toString('utf8');
  const prompt = notes ? task + '\n\nShared project facts:\n' + notes : task;
  const context = number(v.context) + Math.ceil(Buffer.byteLength(notes) / 4);
  const cached = number(v.cached);
  if (cached > context || (cached && !v.current))
    throw new Error('Cached context requires --current and cannot exceed total context');
  const data = v.data ?? 'private';
  const session = v.session ?? 'default';
  const tools = v.tools == null ? [] : v.tools.split(',');
  if (
    !tools.every(validId) ||
    !validId(session) ||
    !['public', 'private'].includes(data) ||
    (v.current != null && !policy.workers.some((w) => w.id === v.current))
  )
    throw new Error('Check tools, session, current worker and data');
  const job = {
    ...classify(task, suggest(task), number(v.files), context),
    context,
    cached,
    session,
    tools,
    data,
    current: v.current || null,
    depth: number(v.depth),
    write: Boolean(v.write),
    retry: Boolean(v['retry-safe']),
    preferred: recommendation(v.advice, policy.workers)
  };
  const frozen = v.snapshot ? history(v.snapshot, false).filter((r) => r.policy === hash) : [];
  const decision = plan(policy, job, eligibility(classes, config, data), ledger, frozen);
  const inputs = digest([classes, config]);
  const snapshot = digest(frozen);
  const planId = digest([prompt, decision, inputs, hash, snapshot]);
  const checkConfig = () => {
    const current = parseClasses(readRegularFile(join(dir, 'classes.json'), 1048576).toString('utf8'));
    readRegularFile(join(here, 'lanes.json'), 1048576);
    if (digest([current, laneConfig(here)]) !== inputs) throw new Error('Configuration changed. Preview again.');
  };
  return { here, prompt, checkConfig, decision: { ...decision, policy: hash, snapshot, planId } };
}

export async function command(name, args, suggest) {
  if (name === 'dashboard') {
    if (args.length) throw new Error('Use aunx dashboard > report.html');
    console.log(dashboard(history()));
    return 0;
  }
  if (name === 'learn') {
    if (args.join(' ') === '--reset --yes')
      return transaction((_, save) => {
        save([]);
        return 0;
      });
    if (args.length > 1 || !['--export', '--summary', '--recommend'].includes(args[0] ?? '--summary')) {
      throw new Error('Use --export, --summary, --recommend or --reset --yes');
    }
    const rows = history();
    const report = summary(rows);
    console.log(
      JSON.stringify(args[0] === '--export' ? rows : args[0] === '--recommend' ? report.recommendations : report)
    );
    return 0;
  }
  const run = name === 'coordinate';
  const { values: v, positionals } = parse(
    args,
    run
      ? {
          ...common,
          'require-plan': string,
          verify: { ...string, multiple: true },
          'expect-file': string,
          'expect-json': boolean,
          'expect-answer': string
        }
      : { ...common, subscriptions: boolean }
  );
  const task = positionals[0];
  if (!task?.trim() || positionals.length !== 1 || task.startsWith('-')) throw new Error('Supply one quoted task');
  if (
    run &&
    (!v.verify?.length ||
      v.verify.some((c) => !c.trim() || c.startsWith('--')) ||
      v['expect-file'] === '' ||
      v['expect-answer'] === '')
  ) {
    throw new Error('Supply --verify with a trusted acceptance command and check any file path');
  }
  if (v.adaptive && !v.snapshot) throw new Error('Use --snapshot FILE to freeze history for adaptive routing');
  if (run && (v.explain || v.json)) throw new Error('Preview with route --explain before coordinate');
  if (!run) {
    const { decision } = prepare(v, task, suggest, history());
    console.log(JSON.stringify(decision, null, v.json ? 0 : 2));
    return decision.attempts.length ? 0 : 13;
  }
  return transaction(async (ledger, save) => {
    const { here, prompt, checkConfig, decision } = prepare(v, task, suggest, ledger);
    if (v['require-plan'] != null && decision.planId !== v['require-plan'])
      throw new Error('Plan changed. Preview again.');
    if (!decision.attempts.length) {
      console.error('No eligible route. Inspect route --explain with the same policy.');
      return 13;
    }
    const expected = v['expect-answer'] ? readReport(v['expect-answer'], '--expect-answer') : null;
    const result = await coordinate(
      decision,
      prompt,
      v.verify,
      { file: v['expect-file'], json: v['expect-json'] || Boolean(expected), expected },
      (worker, brief, checks, contract) => {
        checkConfig();
        return dispatch(here, worker, brief, checks, contract);
      },
      (rows) => save([...ledger, ...rows])
    );
    console.error('Task ' + result.id + ' · ' + result.rows.length + ' calls · exit ' + result.code);
    if (!result.code) console.log(result.text);
    return result.code;
  });
}
