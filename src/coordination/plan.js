// Pure planner. No clock, randomness, network or mutable training state.
const tiers = ['fast', 'standard', 'deep'];
export const validId = (s) => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(s);
const count = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
const fields = (v, names) =>
  v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => names.includes(k));

export function validate(policy) {
  const { workers, attempts, taskMicros, sessionMicros, sessionTokens, maxDepth, review, pools } = policy;
  if (
    !fields(policy, [
      'workers',
      'attempts',
      'taskMicros',
      'sessionMicros',
      'sessionTokens',
      'maxDepth',
      'review',
      'pools',
      'subscriptionsOnly'
    ]) ||
    !Array.isArray(workers) ||
    !workers.length ||
    workers.length > 64 ||
    ![1, 2, 3].includes(attempts) ||
    ![taskMicros, sessionMicros, sessionTokens, maxDepth].every(count) ||
    typeof review !== 'boolean' ||
    typeof policy.subscriptionsOnly !== 'boolean' ||
    !pools ||
    typeof pools !== 'object' ||
    Array.isArray(pools) ||
    !Object.keys(pools).every((k) => validId(k) && count(pools[k]))
  ) {
    throw new Error('Invalid policy. Check budgets, pools, review and attempts.');
  }
  const ids = new Set();
  for (const w of workers) {
    if (
      !fields(w, [
        'id',
        'lane',
        'model',
        'family',
        'tier',
        'effort',
        'pool',
        'billing',
        'micros',
        'tokens',
        'handoffTokens',
        'tools',
        'roles',
        'provider'
      ]) ||
      ![w.id, w.lane, w.family, w.pool].every(validId) ||
      ids.has(w.id) ||
      !Object.hasOwn(pools, w.pool) ||
      !tiers.includes(w.tier) ||
      !['subscription', 'local', 'metered'].includes(w.billing) ||
      ![w.micros, w.tokens, w.handoffTokens].every(count) ||
      !w.tokens ||
      !Array.isArray(w.tools) ||
      !w.tools.every(validId) ||
      !Array.isArray(w.roles) ||
      !w.roles.every(validId)
    ) {
      throw new Error('Invalid worker or duplicate id');
    }
    ids.add(w.id);
  }
  return policy;
}

export function classify(task, route, files = 0, context = 0) {
  const complex =
    /\b(intermittent|race condition|deadlock|distributed|concurren\w*|multi[- ]service|cross[- ]module)\b/i.test(task);
  const risk =
    Boolean(route?.risk) ||
    /\b(production|credentials?|schema|payments?|auth|billing|secrets?|migration)\b/i.test(task);
  let tier = route?.tier === 'cheap model' ? 0 : 1;
  if (/\btypo\b/i.test(task) && files <= 1 && route?.role === 'build') tier = 0;
  if (files > 3 || context > 8000) tier = Math.max(1, tier);
  if (risk || complex || files > 12 || context > 32000 || route?.role === 'plan') tier = 2;
  return { role: route?.role || 'unknown', risk, tier: tiers[tier] };
}

export function aggregate(rows) {
  const groups = new Map();
  for (const r of rows) {
    // Reviewers may veto correct-looking work. Do not reward agreement or penalize a veto as a bad review.
    if (r.reviewing || !['passed', 'failed'].includes(r.result)) continue;
    const key = [r.role, r.difficulty, r.worker].join('/');
    const g = groups.get(key) || { key, checks: 0, passed: 0, ms: 0 };
    g.checks++;
    g.passed += Number(r.result === 'passed');
    g.ms += r.ms;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// Ledger governs limits only. History affects order only when explicitly frozen.
export function plan(policy, job, eligibility, ledger = [], history = []) {
  const session = ledger.filter((r) => r.session === job.session);
  const spent = session.reduce((a, r) => a + r.micros, 0);
  const tokens = session.reduce((a, r) => a + r.tokens, 0);
  const groups = aggregate(history);
  const usedPools = new Map();
  for (const row of session) usedPools.set(row.pool, (usedPools.get(row.pool) || 0) + 1);
  const skipped = [];
  const rank = (role, write, minimum, used, otherFamily = '') => {
    const choices = [];
    for (const w of policy.workers) {
      const why = eligibility(w, write);
      const reuse = job.current === w.id && !otherFamily;
      const handoff = reuse ? Math.max(0, job.context - (job.cached || 0)) : w.handoffTokens + job.context;
      const size = w.tokens + handoff;

      const rejection =
        why ||
        (!w.roles.includes(role) && 'role') ||
        (otherFamily && (w.family === otherFamily || w.model === used.at(-1).model) && 'same family or model') ||
        (policy.subscriptionsOnly && w.billing === 'metered' && 'metered') ||
        (tiers.indexOf(w.tier) < minimum && 'tier floor') ||
        (!otherFamily && job.tools.some((t) => !w.tools.includes(t)) && 'missing tool') ||
        (w.id !== job.current && job.depth >= policy.maxDepth && 'depth limit') ||
        ((usedPools.get(w.pool) || 0) + used.filter((r) => r.pool === w.pool).length >= policy.pools[w.pool] &&
          'pool limit') ||
        (used.reduce((a, r) => a + r.micros, w.micros) > policy.taskMicros && 'task estimate') ||
        (spent + used.reduce((a, r) => a + r.micros, w.micros) > policy.sessionMicros && 'session estimate') ||
        (tokens + used.reduce((a, r) => a + r.tokens, size) > policy.sessionTokens && 'token estimate');
      if (rejection) {
        if (!otherFamily && !used.length) skipped.push({ id: w.id, reason: rejection });
        continue;
      }
      const g = !otherFamily && groups.find((g) => g.key === [role, job.tier, w.id].join('/'));
      const failures = g && g.checks >= 5 ? Math.round(1000 * (1 - g.passed / g.checks)) : 0;
      const score = [
        failures,
        Number(w.id !== job.preferred),
        tiers.indexOf(w.tier),
        w.micros,
        size,
        g && g.checks >= 5 ? Math.round(g.ms / g.checks) : 0
      ];
      choices.push({ ...w, tokens: size, role, score, checks: g?.checks || 0 });
    }
    // Stable sort preserves declared policy order for exact ties.
    return choices.sort((a, b) => {
      for (let i = 0; i < a.score.length; i++) if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
      return 0;
    });
  };
  const attempts = [];
  const reserved = [];
  let minimum = tiers.indexOf(job.tier);
  const candidates = rank(job.role, job.write, minimum, []);
  let options = candidates;
  while (attempts.length < (job.retry ? policy.attempts : 1)) {
    let chosen;
    for (const worker of options) {
      if (attempts.some((a) => worker.model === a.worker.model && worker.effort === a.worker.effort)) continue;
      const reviewer = policy.review ? rank('review', false, 1, [...reserved, worker], worker.family)[0] : null;
      if (!policy.review || reviewer) {
        chosen = { worker, reviewer };
        break;
      }
      skipped.push({ id: worker.id, reason: 'no independent reviewer within budget' });
    }
    if (!chosen) break;
    attempts.push(chosen);
    reserved.push(chosen.worker);
    if (chosen.reviewer) reserved.push(chosen.reviewer);
    minimum = tiers.indexOf(chosen.worker.tier) + 1;
    options = rank(job.role, job.write, minimum, reserved);
  }
  return {
    job,
    candidates,
    skipped,
    attempts,
    reservedMicros: reserved.reduce((a, w) => a + w.micros, 0),
    order: [
      'failures per thousand after five checks',
      'explicit preference',
      'tier',
      'estimated microdollars',
      'tokens',
      'mean ms',
      'policy order'
    ]
  };
}
