// OpenCode v2 server plugin. The context hook contributes one static text part per request.
const reminder = [
  'model-orchestrator routing guidance',
  'If you are a worker, follow the task brief, return evidence to the caller and never delegate again.',
  'Before routing, check ai-orchestrator/MANIFEST.json in the project or the configured rules folder.',
  'Level 1 stays inside its harness under ORCHESTRATOR.md. OpenCode supports Level 2 or 3 under ROUTING.md.',
  'Only coordinate when primary is opencode. If the owner or rules are unclear, skip delegation.',
  'Use one hop and only approved routes. Verify the provider, model, billing, data scope and permissions first.',
  'Keep plan mode read-only. These roles are guidance and grant no tools or permissions.',
  '- reader: extract facts with source locations.',
  '- bulk-worker: classify or reformat a bounded batch.',
  '- live-researcher: verify current claims against dated primary sources.',
  '- deep-planner: resolve unknowns and order the steps.',
  '- builder: implement only the approved scope and run acceptance checks.',
  '- code-reviewer: inspect changes independently and cite concrete failures.',
  '- finding-verifier: try to reproduce each finding before repair.',
  '- done-verifier: check the artifact against the definition of done and report MET, NOT_MET or UNVERIFIABLE.'
].join('\n');

export default {
  id: 'model-orchestrator',
  async setup(ctx) {
    await ctx.session.hook('context', (event) => {
      if (event.agent !== 'build' && event.agent !== 'plan') return;
      if (event.system.some(part => part.type === 'text' && part.text === reminder)) return;
      event.system.push({ type: 'text', text: reminder });
    });
  }
};
