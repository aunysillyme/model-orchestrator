# Part 2: delegate across your AI CLIs

**Choose one coordinator. Give each helper a job.** For example, open a project in Codex and let Hermes turn a public brief into a checklist. Codex keeps control of the project and checks the returned list. To stay inside a single client, use [Level 1](part-1-beginner.md).

**Give this to your agent** with the names changed to match your setup.

> Install model-orchestrator Level 2 for this project. Keep Codex in charge. Use only Hermes as a helper. Stay within my current subscriptions and permissions. Show me each job, model choice and file change before installing. Preserve existing rules and model choices. Check the installation locally and explain how to undo it. Ask before enabling new hooks, changing accounts or sending a live task.

**Prefer the terminal?** [Pick your coordinator](#choose-your-coordinator), [review and install](#review-and-install), then [verify locally](#verify-without-sending-work). Installing agents follow the same steps with [structured output](#for-installing-agents).

## Before you start

- Work from the target project root with Node.js 18+ and npm. Use the same terminal or container the coordinator will use. Check which vendor commands and sign-ins are available there. The installer never installs another AI or signs you in.
- Check `npx model-orchestrator --help` for `--worker` and `--pins`. Version 1.4.1 lacks the Level 2 checks in this guide. If your release lacks those flags, use a reviewed checkout that has them. Replace `npx model-orchestrator` in every command with `node /path/to/model-orchestrator/bin/cli.js` using the absolute path to that checkout. Stay in your target project.
- Confirm the permitted data, tools, account, model, effort and remaining quota for each client in unattended mode. A listed model can cost extra. Two clients may bill one account. Leave uncertain routes unused. If an approved worker is missing, report the gap instead of silently substituting another.
- **Existing installation?** Read [Refresh or undo](#refresh-or-undo) first. Preserve the project instructions, model choices and a restorable copy of your setup. A [plugin](plugins.md) in the coordinator is optional. The helpers do not need copies.

## Choose your coordinator

Pick **one** preview below. Replace the second ID with your helper. For more helpers extend the same `--ais` list, for example `--ais codex,claude-code,agy,hermes --primary codex`. Put the coordinator first, name it in `--primary` and keep the helpers in your preferred order for ties. Running a separate install per pair would replace your selection.

Read **Lead** for the coordinator and **Receive** for each helper. Each preview includes project activation, excludes optional companions and writes no project files. npm can populate its own cache.

[Claude Code](#claude-code) · [Codex](#codex) · [Antigravity CLI](#antigravity-cli) · [Hermes Agent](#hermes-agent) · [Grok Build](#grok-build) · [Qwen Code](#qwen-code) · [OpenCode](#opencode-with-local-or-hosted-models) · [Chat and Ollama](#chat-and-ollama)

### Claude Code

```sh
npx model-orchestrator --yes --level 2 --ais claude-code,codex --primary claude-code --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Check `claude auth status` and the active account. Review `CLAUDE.md`, shared `AGENTS.md`, `.claude/agents/` and the hooks proposed for `.claude/settings.json`. Check `/memory` after restarting. [Project instructions](https://code.claude.com/docs/en/memory)

**Receive.** Select `claude-code` in the installer and use `claude` in the runner. An API key can take precedence over a subscription for `-p`. Check the effective billing source. The adapter uses `dontAsk`, which retains previously allowed operations. Check the final response and any denied tools. If a verified Claude worker service is already connected, choose one transport before dispatch. Do not send the same task twice. [Authentication](https://code.claude.com/docs/en/authentication) · [Permissions](https://code.claude.com/docs/en/permissions)

### Codex

```sh
npx model-orchestrator --yes --level 2 --ais codex,hermes --primary codex --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Check `codex login status` and `/status`. A nonempty `AGENTS.override.md` takes priority over `AGENTS.md` in the same folder. Check the active instructions from the project root to your working directory. Confirm that the sandbox allows the required command and network access. [Project instructions](https://developers.openai.com/codex/guides/agents-md/) · [Authentication](https://developers.openai.com/codex/auth/)

**Receive.** The runner calls `codex exec --json` and reads its final message. For review or verification, add the runner's Codex-only `--audit` flag to request a read-only filesystem sandbox. Check exit status, completed turn and final result. Check connected tools and network access separately. [Noninteractive mode](https://developers.openai.com/codex/noninteractive/)

### Antigravity CLI

```sh
npx model-orchestrator --yes --level 2 --ais agy,qwen --primary agy --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Check `agy login --status` and `agy usage` where available. Review `GEMINI.md` alongside `AGENTS.md`, `.agents/rules/` and `.agents/agents/`. Confirm the terminal sees this project and can reach the requested helper. [Rules](https://antigravity.google/docs/rules/?tab=cli) · [Usage](https://antigravity.google/docs/cli/commands/usage/)

**Receive.** Use `agy`. Check the final streamed result, denied operations on stderr and any expected artifact. A denied action may still leave a successful process exit. Confirm the model and any extra-credit settings. [Headless mode](https://antigravity.google/docs/cli/headless/) · [Plans](https://antigravity.google/docs/plans/)

### Hermes Agent

```sh
npx model-orchestrator --yes --level 2 --ais hermes,opencode --primary hermes --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Inspect the profile, provider and terminal backend with `hermes status` and your settings. A remote or container terminal needs its own working project path. Check the first applicable context file, starting with `.hermes.md` or `HERMES.md`. Review the [installer's file choice](install.md#project-activation) before applying. [Project context](https://hermesagent.com/docs/user-guide/features/context-files)

**Receive.** Check that the approved provider serves the selected model. Inspect auxiliary calls and fallback settings. The runner adds `--usage-file` to `hermes -z`. Check completion, final text and status. A partial run can print text and still exit 2. Confirm the actual provider and model when available. [One-shot commands and usage reports](https://hermesagent.com/docs/reference/cli-commands)

### Grok Build

```sh
npx model-orchestrator --yes --level 2 --ais grok,claude-code --primary grok --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Use `grok inspect --json` to check which project rules loaded. Review `AGENTS.md`, `CLAUDE.md` and `.grok/rules/` together. Ignored files can be skipped. Verify the current account and quota separately. [Rules](https://docs.grok.com/build/features/project-rules) · [CLI reference](https://docs.grok.com/build/cli/reference)

**Receive.** Inspect the selected model and credits, including any automatic selection. Check the JSON result for `end_turn` and nonempty text. Check sandbox and tool permissions separately. [Headless mode](https://docs.grok.com/build/cli/headless-scripting) · [Usage limits](https://docs.grok.com/x-subscription/usage-limits)

### Qwen Code

```sh
npx model-orchestrator --yes --level 2 --ais qwen,agy --primary qwen --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Check `/auth`, `/doctor` and `/model`. Review `QWEN.md` and shared `AGENTS.md`. Verify workspace trust and permitted shell access. Safe mode skips customizations. [Memory](https://qwenlm.github.io/qwen-code-docs/en/users/features/memory/) · [Account setup](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/)

**Receive.** Confirm coverage for unattended use. The adapter passes the prompt after `-p` and requests JSON. Check the final result, text, API errors and `terminal_reason` when present. Refusal or truncation can accompany `is_error: false`. Omit `--effort`. [Headless results](https://qwenlm.github.io/qwen-code-docs/en/users/features/headless/)

### OpenCode with local or hosted models

```sh
npx model-orchestrator --yes --level 2 --ais opencode,grok --primary opencode --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

**Lead.** Select `opencode` explicitly. Check `opencode --version`, the v2 commands, `opencode auth list` and shared `AGENTS.md`. Confirm the active provider and tool permissions separately. Using the Claude Agent provider for inference leaves tools and project instructions with OpenCode. [Commands](https://opencode.ai/docs/cli/commands/) · [Claude Agent](https://opencode.ai/docs/claude-agent/)

**Receive.** Choose an exact `provider/model` ID from `opencode models --standalone`. Supply it with `--model` or [save a pin](install.md#level-2-model-pins). Check endpoint, available context and cost. Omit `--effort`. Require a normal stop and final-step text. A title or tool event alone is insufficient. [Runner details](../bin/README.md#send-a-task-to-opencode)

### Chat and Ollama

For `claude-app`, `chatgpt-app` or `gemini-app`, preview the intended selection with `--no-apply`. A chat coordinator uses `PASTE-INTO-YOUR-AGENT.md`. A person transfers the approved brief and returns the result. Mark this handoff manual. For `ollama` check the server and actual model location before relying on local processing. These four IDs have no direct CLI runner path. [Ollama cloud models](https://docs.ollama.com/cloud)

## Review and install

1. Match the exact project, rules folder, primary and helpers to your request. Check the jobs and reasons in the preview. A helper can have more than one job. A potential reviewer qualifies as independent only if its actual model family differs from the author's. Check the actual models at run time.
2. **Check what each helper will do.** If a selected coding CLI has no ordinary assignment, it gets a narrow public task. For example, `assist-hermes` extracts a checklist from a supplied brief, `assist-qwen` classifies supplied examples and `assist-opencode` summarizes a supplied diff. These jobs never grant tools, establish subscription coverage or authorize sending data.
3. Review [model pins](install.md#level-2-model-pins), provider defaults and effort. Check the effective account for every helper you plan to use. Leave a worker on hold when quota, coverage, permissions or the selected model are uncertain. An inherited default can change.
4. Inspect the proposed files, backups and hooks. `--no-tools` excludes optional companions. `--apply-snippets` activates supported project instructions and, for Claude Code, hooks. For manual activation replace it with `--no-apply` and preview again. Definitions and scripts can still be written. Reconcile any existing activation first.
5. **To install, rerun your chosen preview with only `--dry-run` removed.** If you added `--json` for the preview, remove it too. Follow any remaining manual steps. The setup sends no worker prompt.

## Verify without sending work

From the same project root, run the first command for the whole setup. For the second, replace `hermes` with the helper's installer ID, such as `claude-code`.

```sh
npx model-orchestrator --verify
npx model-orchestrator --verify --worker hermes
```

| What to check | How to tell |
|---|---|
| Who leads and who helps | Compare `level`, `primary`, `ais` and `roles` in `ai-orchestrator/MANIFEST.json` with the request. The primary can also appear in the enabled list. |
| Can the runner find the requested CLI? | Compare `ai-orchestrator/bin/lanes.json` with `node ./ai-orchestrator/bin/cli-run.mjs --doctor` in a trusted project. Use `claude` as the runner name for `claude-code`. An executable on PATH proves presence only. |
| Did the instructions load? | Start a **fresh coordinator session**. Before it opens files ask, “Which project rule tells you who coordinates work, and which guide does it name?” Check the rule source and expect `ai-orchestrator/ROUTING.md`. Recheck the working directory, overrides and ignored files if missing. |
| Did the helper actually work? | Leave this **unknown** until you see the coordinator's call, the intended helper's completed result and the result returned to the coordinator. Check the actual model and account separately. |

For manual activation, review the generated instruction block and load it in the intended session. Include the path to `ROUTING.md` if necessary. Only the primary delegates. Every worker returns its result directly, even if both clients read the same project instructions. Keep a single writer. If the next session needs the block again, report activation as session-only.

## Check one approved handoff

**Optional. This consumes model usage.** Use a trusted, disposable project without private context or credentials in the prompt. Check that the execution environment restricts tools and writes appropriately. A request to avoid tools cannot enforce isolation. Do not use `--doctor --run` to test one helper because it can contact several.

1. Choose **one** assigned role and one approved worker. Give the coordinator a short public task with a result you can verify. For Codex leading Hermes, ask Codex to use its own terminal to run the following command once. First replace both quoted placeholders with an approved pair. Use the project runner so it reads the project's selection.
2. Compare the result to the two expected actions below. Inspect the actual child, final status, exit code, returned text and unintended changes. Record the vendor's reported provider, model, effort and fallback where visible. A requested model or a model name in generated prose cannot establish what served the task.
3. Keep `--no-fallback` to prevent the router from trying another account. Check the vendor's own fallback policy too. Stop on refusal, missing output, quota failure, unexpected substitution or a permission problem. A successful manual terminal run proves the runner path. To claim the coordinator chose correctly, observe which helper it selects for an approved task without naming the helper.

```sh
node ./ai-orchestrator/bin/cli-run.mjs hermes --no-fallback --timeout 120 --provider '<provider>' --model '<model-id>' 'Extract a checklist from this public brief: publish the notes and archive the draft. Return only the two actions in order. No tools, files or delegation.'
```

Expect **publish the notes** followed by **archive the draft**. For other clients use the assigned job, its expected result and the target's runner options above. Most adapters pass prompts as arguments. Keep private content out of the command. For longer work review the [task brief and verification commands](#task-brief-aunx-brief) before use.

## For installing agents

Use the same selection once for the whole project. Ask only for missing information that changes the plan. Add `--json` to the chosen preview.

```sh
npx model-orchestrator --yes --level 2 --ais codex,hermes --primary codex --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run --json
```

Compare the coordinator, worker IDs and job reasons with the request. Read `workers` for roles, detection, enablement, model, provider, effort, billing, coverage and unresolved checks. An assigned job can still be unavailable. Never promote unknown coverage to included. Apply only the reviewed changes by removing `--dry-run` and `--json`.

```sh
npx model-orchestrator --verify --json
npx model-orchestrator --verify --worker hermes --json
```

Report each worker's job, settings, permission limits, activation, actual completion and missing evidence. Include changed files, backups and how to undo. If you already have an approved run, [compare its evidence](install.md#level-2-worker-evidence). Keep supplied observations distinct from independently verified account usage.

## Refresh or undo

- **Upgrade from Level 1.** Save a restorable copy of the original rules, model choices, definitions and settings. Check existing activation and overrides. Preview the new selection with `--update-docs` and `--apply-snippets`. Level 1 roster flags do not verify several clients. Review retained definitions and old `ORCHESTRATOR.md` references. Confirm only the intended coordinator points to `ROUTING.md` before dispatch.
- **Add, remove or reorder helpers.** Edit the entire `--ais` list on the original command and preview with `--update-docs --dry-run`. Check for reassigned jobs, changed pins and edited documents. Recheck the installed manifest and enabled list. Removed helpers must receive no new work.
- **Switch coordinator.** Update `--primary` and the list order. Use `--apply-snippets` to review retirement of the prior managed rule and hooks. Resolve any modified block with its owner before retrying. Check shared files and manually added instructions. Reopen the project and verify the new primary.
- **Change models.** Recheck the provider and billing pool, then preview your [pin changes](install.md#level-2-model-pins). Keep the original project and rules paths. Avoid `--force`. Review preserved edits rather than treating a stale guide as current.
- **Remove.** Preview the command below. Remove only `--dry-run` to apply reviewed removal. Compare the remaining files against your original setup. Backups and manual entries can remain. To return to a previous Level 1 setup, restore your saved copy or reinstall the original reviewed selection.

```sh
npx model-orchestrator --uninstall --project . --dir ./ai-orchestrator --dry-run
```

## If a check fails

| Symptom | Next step |
|---|---|
| Wrong coordinator or missing guide | Inspect active project root, rules priority and prior managed blocks. Keep delegation paused. |
| CLI missing or disabled | Check the exact selection, executable, terminal PATH and project runner. Recheck in the coordinator's environment. |
| Unpinned OpenCode model | Select an approved `provider/model` from the current list before dispatch. |
| Wrong worker, model or result | Preserve the observation, compare the role and requested settings, and inspect provider fallback. Never mark the requested job complete on this evidence. |
| Runner exits nonzero | Read the [runner exit codes](../bin/README.md). Confirm the job stopped before considering a retry. For authentication or quota failures, preserve the account boundary and report what blocked the call. |

## Subscription lanes, pay-per-token lanes and local models

- **Subscription lanes:** use the tools and quota included in your vendor plan. Check that plan's current limits before assigning volume.
- **Pay-per-token lanes:** use metered APIs for programmatic work, with an explicit budget and model choice.
- **Local models:** keep private input on your machine when the task requires that boundary.

The generated **Your stack: who does what** table assigns roles using capability facts, billing and selection order. The delegation matrix states each assignment and its reason. An independent reviewer needs a known different model family from the main agent; an unknown family cannot establish independence. Check current model names, permissions and tool reach before assigning a section. [Assignment rules](how-it-routes.md#your-stack-who-does-what).

## Plans and automatic effort

`--plans codex=pro-200,agy=ultra-5x` records plan headroom for volume allocation. Capability and independent review still follow the task and available tools. `--effort-auto` opts eligible high-headroom tools into the runner's prompt-size heuristic. Explicitly choose higher effort for security or irreversible work when the heuristic is insufficient. [Runner reference](../bin/README.md).

## Lane runner (`aunx cli-run`)

Use the installed `node ./ai-orchestrator/bin/cli-run.mjs` from your project root or specify your project rules directory explicitly. Use `--expect-file` or `--expect-json` for a concrete result requirement. The log records requested settings. Look for the actual serving model in the client's own records. [Runner reference](../bin/README.md)

## Task brief (`aunx brief`)

Each worker reads the shared context file and a brief naming the whole build, its own section, permissions, non-goals, interfaces to preserve and acceptance commands. On a split build, identify who merges and require conflicts to be named before the audit of the final combined result.

When a requested write is refused by the worker's sandbox, hand that exact file change to an authorized writer and continue independent work. For a background call, arrange a heartbeat; the protocol defines when unchanged output requires investigation.

## Review and verify

Use one audit step. One reviewer checks build against scope; a companion reviewer checks scope against the user's request at the same time. Prefer different model families from the author. If an independent reviewer is unavailable, record that limitation and arrange the required review before release.

The verification role tries to reproduce each claim and probe the named definition of done. Where your main agent has an installed agent set, `finding-verifier` and `done-verifier` supply these prompts. Repairs follow confirmed findings and each fix gets a regression that is demonstrated to fail before the fix.

## Research and shared notes

Give independent research questions to tools that can answer them, then inspect primary sources before accepting the claims. Compute consequential figures independently. Use one writer for the final shared record.

Optional companions include codecalc for execution and calculations, reliquary-tc for searchable notes and Context7 for current library docs. Without them, use the runtime, notes and official documentation already available to your agent.

## Measure your own routing

`aunx route-metrics --summary` reads your local Claude Code routing log. It reports where work went, route-marker coverage, subagent durations, and whether the route each reply named matches the delegation that followed. Your own measurements are the basis for changing assignments and checking whether the rules are being followed.

## What the installer gives you at this level

Along with the shared [single-client guidance](part-1-beginner.md), Level 2 writes `ROUTING.md`, `TIERS.md`, `DELEGATION_MATRIX.md`, `RESEARCH_TRIAGE.md`, `CLI-RUN.md`, `bin/cli-run.mjs` and `bin/lanes.json`.

- **`fallbacks.json`:** an ordered quota fallback walk across unused billing pools and installed CLIs.
- **`classes.json`:** editable `frontier`, `fast` and `swarm` capability classes with shared data and read or write eligibility rules.

## Run scheduled work

When the setup needs an always-on host or scheduled review, move to [Part 3](part-3-advanced.md).
