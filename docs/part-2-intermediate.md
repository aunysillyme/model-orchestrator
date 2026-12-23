# Part 2: delegate across your AI CLIs

Keep one main agent coordinating the work. Each other AI is a **lane**: a CLI or model the main agent can call with a scoped task brief.

If you want routing guidance inside your main client, [choose its plugin](plugins.md). One plugin is enough. Check your project assignments before the first handoff.

## Subscription lanes, pay-per-token lanes and local models

- **Subscription lanes:** use the tools and quota included in your vendor plan. Check that plan's current limits before assigning volume.
- **Pay-per-token lanes:** use metered APIs for programmatic work, with an explicit budget and model choice.
- **Local models:** keep private input on your machine when the task requires that boundary.

The generated **Your stack: who does what** table assigns roles using capability facts, billing and selection order. The delegation matrix states each assignment and its reason. An independent reviewer needs a known different model family from the main agent; an unknown family cannot establish independence. Check current model names, permissions and tool reach before assigning a section. [Assignment rules](how-it-routes.md#your-stack-who-does-what).

## Lane runner (`aunx cli-run`)

Replace `<lane>` with a supported CLI named in your installed stack table.

```bash
aunx cli-run --doctor
# Direct form from the installed rules folder:
node bin/cli-run.mjs --doctor
aunx cli-run '<lane>' --brief TASK_BRIEF.md --effort high
# Direct form: node bin/cli-run.mjs '<lane>' --brief TASK_BRIEF.md --effort high
```

`cli-run` reads each vendor's terminal result and returns nonzero when the response is missing, interrupted, timed out or rejected by an output contract. It distinguishes authentication, quota and unavailable-tool failures so the next action can address the cause. Use `--expect-file` or `--expect-json` when your task needs a specific output shape.

`--model` and `--effort` set a request for one call. `defaults` in `bin/lanes.json` supplies per-tool defaults. The local log records requested values and their source; the vendor's own output is the place to confirm actual model execution.

## OpenCode with local or hosted models

Select `opencode` explicitly in the installer. With OpenCode as the main agent, review the generated `AGENTS.snippet.md` or opt in to applying it to your project's `AGENTS.md`. This leaves your provider configuration alone.

```bash
aunx opencode --discover --prefer-local
aunx opencode --discover --free-label
aunx cli-run opencode --model '<provider>/<model-id>' --brief TASK_BRIEF.md
```

The first two commands list candidates. Check the actual endpoint and rates. The third sends a task after you replace the placeholder with a listed chat model. Omit the effort flag for OpenCode and Qwen. See the [OpenCode runner guide](../bin/README.md#send-a-task-to-opencode) for pins, timeouts and exit codes.

The underlying model determines whether a review is independent. OpenCode can run many model families, so it never qualifies by name alone. Use an approved local runtime for private tasks.

## Plans and automatic effort

`--plans codex=pro-200,agy=ultra-5x` records plan headroom for volume allocation. Capability and independent review still follow the task and available tools. `--effort-auto` opts eligible high-headroom tools into the runner's prompt-size heuristic. Explicitly choose higher effort for security or irreversible work when the heuristic is insufficient. [Runner reference](../bin/README.md).

## Task brief (`aunx brief`)

Each worker reads the shared context file and a brief naming the whole build, its own section, permissions, non-goals, interfaces to preserve and acceptance commands. On a split build, identify who merges and require conflicts to be named before the audit of the final combined result.

When a requested write is refused by the worker's sandbox, hand that exact file change to an authorized writer and continue independent work. For a background call, arrange a heartbeat; the protocol defines when unchanged output requires investigation.

## Review and verify

Use one audit step. One reviewer checks build against scope; a companion reviewer checks scope against the user's request at the same time. Prefer different model families from the author. If an independent reviewer is unavailable, record that limitation and arrange the required review before release.

The verification role tries to reproduce each claim and probe the named definition of done. Where your main agent has an installed agent set, `finding-verifier` and `done-verifier` supply these prompts. Repairs follow confirmed findings and each fix gets a regression that is demonstrated to fail before the fix.

## Research and shared notes

Give independent research questions to tools that can answer them, then inspect primary sources before accepting the claims. Compute consequential figures independently. Use one writer for the final shared record.

Optional companions can help: codecalc for execution and calculations, reliquary-tc for searchable notes, Context7 for current library docs. Without them, use the runtime, notes and official documentation already available to your agent.

## Measure your own routing

`aunx route-metrics --summary` reads your local Claude Code routing log. It reports where work went, route-marker coverage, subagent durations, and whether the route each reply named matches the delegation that followed. Your own measurements are the basis for changing assignments and checking whether the rules are being followed.

## What the installer gives you at this level

Everything from [Part 1](part-1-beginner.md), plus `ROUTING.md`, `TIERS.md`, `DELEGATION_MATRIX.md`, `RESEARCH_TRIAGE.md`, `CLI-RUN.md`, `bin/cli-run.mjs` and `bin/lanes.json`.

- **`fallbacks.json`:** an ordered quota fallback walk across unused billing pools and installed CLIs.
- **`classes.json`:** editable `frontier`, `fast` and `swarm` capability classes with shared data and read or write eligibility rules.

## Run scheduled work

When the setup needs an always-on host or scheduled review, move to [Part 3](part-3-advanced.md).
