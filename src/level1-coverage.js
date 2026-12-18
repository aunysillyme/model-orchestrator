import { MODEL_POLICY } from './catalog.js';
import { discovery } from './level1.js';
import { inspectWorker, workerChange } from './level1-workers.js';

const prompts = {
  'claude-code': 'Which worker aliases (haiku, sonnet, opus) are included with extra usage off?',
  codex: 'Which visible model IDs and their listed efforts are included in this account?',
  agy: 'Which worker aliases (flash, pro) are covered? Session model names do not confirm worker access.',
  hermes: 'Which existing worker model IDs are covered, including the provider and any fallback?',
  grok: 'Which picker choices are included in this session? Keep selection manual.'
};

export function coverageReport(plan) {
  const { harness, assignments } = plan;
  const roles = Object.entries(MODEL_POLICY.tiers).map(([tier, policy]) => ({
    tier, roles: policy.agents, choice: assignments[tier]?.model ? assignments[tier] : null
  }));
  return { ...plan, roles, check: discovery[harness], question: prompts[harness], source: 'user-supplied' };
}

export function printCoverage(plan) {
  const report = coverageReport(plan);
  console.log(report.check);
  for (const row of plan.models) console.log(`  ${row.id} (${row.access}) ${row.efforts?.join(', ') || 'efforts unknown'}`);
  if (!plan.models.length) console.log('No list supplied. Check the active account. Visibility alone does not establish coverage.');
  for (const warning of plan.warnings) console.log(warning);
  for (const { tier, roles, choice } of report.roles) {
    const label = choice ? [choice.alias, choice.model, choice.effort].filter(Boolean).join(' / ') : 'keep inline until confirmed';
    console.log(`  ${tier} (${roles.join(', ')}): ${label}`);
  }
  console.log(report.question);
  console.log('Confirm with --included ID,ID or leave unset when unsure. Exclude paid options with --metered ID,ID.');
}

// The plan here comes from this invocation, never a path from a saved manifest.
export function previewWorkerChanges(files, project) {
  const plan = JSON.parse(files.find(file => file.root === 'dir' && file.rel === 'MANIFEST.json').content).level1;
  for (const worker of plan.workers) {
    const choice = plan.assignments[worker.tier];
    const item = inspectWorker(project, { ...worker, requested: choice?.model, effort: choice?.effort });
    if (item.status === 'different') console.log('  ' + workerChange(item) + '. Keep this role idle until --verify reports it current.');
  }
}
