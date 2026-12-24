# Installing

**Using several clients?** Start with the [Level 2 guide](part-2-intermediate.md#choose-your-coordinator) for a preview specific to your main tool. You can [choose worker models](#level-2-model-pins) and [check one helper](#level-2-worker-evidence) without starting a live task.

To use one tool, choose its [Level 1 guide](part-1-beginner.md). Run **one** command from the target project root. At the summary, use `c` to confirm covered model IDs if needed. Check the proposed files and choices, then answer `y` to apply or `n` to stop. Use Node.js 18 or later and npm.

| Guide | Interactive install |
|---|---|
| [Claude Code](part-1-beginner.md#claude-code) | `npx model-orchestrator --level 1 --ais claude-code` |
| [Codex](part-1-beginner.md#codex) | `npx model-orchestrator --level 1 --ais codex` |
| [Antigravity CLI](part-1-beginner.md#antigravity-cli) | `npx model-orchestrator --level 1 --ais agy` |
| [Hermes Agent](part-1-beginner.md#hermes-agent) | `npx model-orchestrator --level 1 --ais hermes` |

See [headless previews](../AGENTS.md#use-the-model-router-in-a-project) for agents and [manual setup](part-1-beginner.md#manual-setup) for Grok at Level 1 and for chat apps. To detect several installed tools and edit the proposed setup, run

```bash
npx model-orchestrator
```

## Level 1 model choices

The coverage preview, Hermes map, evidence report and individual worker repair below target model-orchestrator 1.4.0. Check `npx model-orchestrator --help` for the flag you need. If it is missing, use a supporting release or replace `npx model-orchestrator` with `node /path/to/model-orchestrator/bin/cli.js` from a current checkout. Keep the working directory at the project root.

To start with inherited settings, omit the model flags. Check that your current model, workers and fallback destinations are covered before delegating. An inherited model can still have a cost. Use the [client-specific discovery steps](part-1-beginner.md#check-coverage) and confirm included usage separately.

| Flag | What to supply |
|---|---|
| `--roster` | Path to a local model list for the selected client, or `-` for standard input. Piping into an install requires `--yes`. The standalone coverage check accepts a pipe without it. |
| `--included` | Comma-separated IDs or worker aliases confirmed as included for this account. This is your confirmation. A list alone cannot authorize usage. |
| `--metered` | Comma-separated choices that would cost extra. These are excluded from new assignments. Leave unknown choices out of both flags. |
| `--hermes-map` | Path to a small JSON list of existing Hermes `model_map` options. Supply only [tier, alias and model details](hermes.md#use-existing-named-routes), never a profile or credentials. |
| `--response-format detailed` | Show the detailed installer output when you need to inspect the full plan. |

You can supply known choices with `--included` alone. Codex also requires supported effort settings for a pin. When a roster is supplied, use exact visible entries. The Antigravity worker aliases below can be confirmed separately. Do not put the same ID in both flags.

### Preview coverage

Run this read-only check with one tool ID. Without a model list, it shows what to check in that client. With choices supplied, review which roles can use each model and where work should stay in the main session.

```sh
npx model-orchestrator --coverage --ais codex
```

For example, if your Codex CLI supports model discovery, pipe its list into the check. The first command supplies the list. The coverage check itself launches no vendor client, queries no account and writes no project files.

```sh
codex debug models | npx model-orchestrator --coverage --ais codex --roster - --json
```

For a file, use `--roster` with the actual path. Add `--included` for models you have confirmed, `--metered` for extra-cost choices and `--hermes-map` only for existing Hermes routes. Omit `--json` for a readable summary. Review warnings and any unassigned tiers. The check saves nothing. Repeat the same model options on your install command.

During an interactive Level 1 install, choose `c` at confirmation to enter covered IDs or worker aliases separated by commas. A blank answer clears the list. Check the revised summary before applying. For Codex, start the interactive install with `--roster` pointing to a file so the installer can use supported reasoning levels.

### Send a model list directly

For a headless preview, run just the pipeline for this project. With `--yes`, `--roster -` reads standard input. Keep raw output out of logs and chat. No need to store it.

```sh
codex debug models | npx model-orchestrator --yes --level 1 --ais codex --roster - --apply-snippets --dry-run
```

```sh
agy models | npx model-orchestrator --yes --level 1 --ais agy --roster - --apply-snippets --dry-run
```

Check coverage, then repeat the entire pipeline with `--included` and any `--metered` choices on the installer side. Review the updated preview. Repeat with the same choices and remove only `--dry-run` to apply.

### Match the format to the client

- **Claude Code.** Use only confirmed worker aliases. `haiku` maps to fast, `sonnet` to standard and `opus` to deep. For example, add `--included haiku,sonnet` only if both are covered. Leave the other tier unpinned. The separate [Claude snapshot workflow](#current-claude-model-snapshots) checks the public catalog.
- **Codex.** Use the JSON output of `codex debug models` where supported, a complete App Server `model/list` result, or the compact format below. A visible ID needs advertised efforts and separate inclusion. If several models fit equally, specify a single choice per tier in the compact format.
- **Antigravity CLI.** Use `agy models` output with a tab between the exact session ID and display name. Session IDs cannot pin project workers. If the client confirms both worker tiers, `--included flash,pro` assigns Flash to fast tasks and Pro to deep ones. Standard work inherits the parent.
- **Hermes Agent.** Use at most one included ID for the existing shared worker. If the active profile already has named `model_map` options, [supply the Hermes map](hermes.md) and confirm the corresponding model IDs with `--included`. The guide then specifies the `delegate_task` option for each covered tier. Check each provider, model and fallback before delegating. Profiles and plugins stay unchanged.
- **Grok.** Choices are advisory. Check the model in the client and apply instructions manually.

### Example with a private roster

Use an ordinary UTF-8 file in a private directory outside the project. Use its real path without symlinks. Keep raw client data, credentials and instructions out of your project and logs. Delete temporary raw output after use. Only use model IDs you can safely include in the project's generated settings.

In this **illustrative** Codex roster, replace the sample IDs and effort lists with real client values. `fast` is for bounded routine work, `standard` for normal coding and `deep` for difficult decisions. A single covered model without a `tier` can serve all three roles at supported effort levels.

```json
{
  "harness": "codex",
  "models": [
    {"id": "example-reader", "tier": "fast", "efforts": ["low", "medium"]},
    {"id": "example-builder", "tier": "standard", "efforts": ["medium", "high"]},
    {"id": "example-extra", "tier": "deep", "efforts": ["high"]}
  ]
}
```

If only the first two models are included, preview with their IDs, the metered ID and the path to your private file. Replace the examples before running.

```sh
npx model-orchestrator --yes --level 1 --ais codex --apply-snippets --dry-run \
  --roster ../private/roster.json --included example-reader,example-builder --metered example-extra
```

Review which settings will be inherited before applying. The installer excludes the metered choice from new pins. It cannot enforce billing limits on the provider or prevent a client override. Remove only `--dry-run` to apply. On a change of account, plan, model or effort support, repeat the preview with the refreshed roster, coverage flags and `--update-docs`. Inspect retained edits before using the new assignments.

## Verify Level 1

Run `npx model-orchestrator --verify` from the original project. For structured output use `npx model-orchestrator --verify --json`. Use the original `--project` and `--dir` values for custom paths.

1. Check the installed files and expected rule location. Resolve missing clients, manual activation or conflicting instructions before relying on a route.
2. In a fresh session ask which routing rule loaded before opening any files. Confirm it refers to `ai-orchestrator/ORCHESTRATOR.md` under the default paths.
3. If you have permission to use quota, observe a completed worker in the client. If the client reports an exact model, compare that observation with the requested role. For a reader, replace the sample ID below.

```sh
npx model-orchestrator --verify --role reader --observed-model example-reader
```

The observation is supplied by you. The command cannot watch the client or prove a handoff. Leave the model unknown if the client supplies only a tier or a requested model. See [refresh and removal](part-1-beginner.md#refresh-or-undo).

To compare a report from a fresh session, use the [per-client checks and JSON format](level-1-verification.md). Supply the loaded rule and guide path, a completed worker observation, or both. Use the path to your own report. Omit any model you could not observe.

```sh
npx model-orchestrator --verify --evidence ../report.json --json
```

Omit `--json` for a readable result. Run `--evidence` separately from `--role`, `--observed-model` and `--claude-event`. The verifier compares your report offline. It cannot confirm session authenticity or subscription coverage.

If you already have a [Claude Code foreground Agent result](https://code.claude.com/docs/en/hooks#posttooluse), `--verify --claude-event PATH --json` accepts one local JSON record up to 1 MiB. Use only a trusted record from the project root. It needs `cwd`, `hook_event_name` set to `PostToolUse`, `tool_name` set to `Agent`, `tool_input.subagent_type` and the completed `tool_response` fields `status`, `resolvedModel` and optional `modelsUsed`. Omit prompts and output. This reads supplied evidence without enabling new hooks, storing the record or running a model. It reports mid-run changes separately. A supplied record cannot prove billing.

Verification exits 1 when files or the client still need attention, including manual activation, or an exact model differs or changes. A worker alias can resolve to a longer model ID. Check that mapping in the client. A zero exit leaves actual instruction loading and subscription coverage for you to confirm.

## Repair one worker

If `--verify` reports a changed worker in Claude Code, Codex or Antigravity CLI, review that file before using it. Keep any intentional changes. To restore the **entire recorded definition**, including its instructions, preview a repair using the original tool, model options, `--project` and `--dir`. This example assumes a Codex reader with inherited settings and default paths.

```sh
npx model-orchestrator --level 1 --ais codex --repair-worker reader --dry-run
```

1. Check the role, path, model and effort changes and backup destination. For a pinned worker, repeat the same roster and coverage options used at installation.
2. After review, replace `--dry-run` with `--yes` to apply that repair. The installer backs up the changed file and restores the selected role. Leave out `--apply-snippets`, `--force`, `--update-docs` and `--upgrade-runtime`.
3. Run `npx model-orchestrator --verify` with the original paths. Start a fresh project session before using the worker.

Repair requires an existing, changed worker tracked by this installation. If the role is missing, untracked or cannot be regenerated from the recorded choices, review the files and [preview a normal refresh](part-1-beginner.md#refresh-or-undo) instead.

## Level 2 model pins

**Optional.** Use `--pins FILE` to choose the model or effort the project runner requests from an enabled CLI. Check `npx model-orchestrator --help` for `--pins` and `--worker` first. If either is missing, follow [the checkout instructions](part-2-intermediate.md#before-you-start). These settings leave each client's own account and default model alone.

1. Confirm the actual provider, exact model ID, supported effort, permissions and billing for unattended requests. A pin does not establish access or included usage. Stay with the current account and skip the handoff if anything is unresolved.
2. Save an ordinary JSON file such as `pins.json`. Use runner names, including `claude` for Claude Code. Include only selected clients and replace these example IDs with verified values. Never store account credentials or tokens in the file.

```json
{
  "hermes": { "provider": "example-provider", "model": "example-model" },
  "opencode": { "model": "example-provider/example-model" }
}
```

3. Add `--pins ./pins.json` to your preview. This example uses Codex with two helpers.

```sh
npx model-orchestrator --yes --level 2 --ais codex,hermes,opencode --primary codex --project . --dir ./ai-orchestrator --no-tools --apply-snippets --pins ./pins.json --dry-run --json
```

4. Review `workers`, `changes` and `projectChanges`. Each supplied entry replaces that runner's defaults, so include every setting you intend to keep for that client. Remove `--dry-run` and `--json` to apply the reviewed setup. Verify `defaults` in `ai-orchestrator/bin/lanes.json`. Inspect inherited settings in the actual client.
5. A normal refresh in the same project and rules folder retains valid pins for clients that stay enabled. To clear only Hermes, supply `{"hermes":null}` in the file. To remove a helper, remove it from both the selection and the pins file. Recheck all jobs and defaults on the preview. Avoid `--force` when preserving choices.

`provider` is a separate setting only for Hermes and requires `model` with it. OpenCode requires an exact `provider/model` in `model`, either pinned or supplied with `--model` for a single approved call. Omit `effort` for OpenCode and Qwen. An explicit runner flag overrides that setting for its call. Confirm what the provider actually served.

## Level 2 worker evidence

With Level 2 installed, check the whole project, then use `--worker` with one selected helper's installer ID. These checks require no worker prompt. Use the original `--project` and `--dir` for custom locations.

```sh
npx model-orchestrator --verify --json
npx model-orchestrator --verify --worker hermes --json
```

Compare who leads, the selected tools, each job, the active rules file, the enabled commands and requested defaults. A local check leaves live access, loaded instructions and completed work unproven. [Check a fresh session and one approved result](part-2-intermediate.md#verify-without-sending-work) separately.

If you already observed and checked a worker's return, use `--evidence` with `--worker` to compare a report. This example shows the expected shape for Codex and Hermes. Replace the path with the project's absolute path, use an actual assigned role from `MANIFEST.json` and record only observed facts. Keep unknown models and providers as `null`. Never copy these example claims into a report to pass verification.

```json
{
  "project": "/absolute/path/to/project",
  "primary": "codex",
  "worker": "hermes",
  "role": "assist-hermes",
  "status": "completed",
  "resultChecked": true,
  "model": "example-model",
  "provider": "example-provider",
  "fallback": false
}
```

```sh
npx model-orchestrator --verify --worker hermes --evidence ./report.json --json
```

Use `resultChecked: true` only after comparing the actual result with the expected answer. If the run stopped, the provider switched, the model differs from a pin or the recipient was wrong, preserve that information and investigate before retrying. A matching report is supplied evidence. It cannot independently authenticate vendor usage, cost or the author of the report.

## Install walkthrough

![Terminal walkthrough of the installer](demo.gif)

This recording shows a Level 2 dry run from the published 1.4.0 package. The preview lists the routes and files without writing them. Run `npx model-orchestrator` without flags to choose tools interactively and confirm the setup. Companions start unselected.

To reproduce the recording, run `bash scripts/record-demo.sh 1.4.0`.

## What a run does


The installer checks PATH. With several detections, choose the tool for this project or explicitly select several for Level 2. A scoped run goes straight to the plan. Use `--response-format detailed` for the full file and assignment list. At Level 1, use `c` when offered to [review coverage](#preview-coverage). The standard confirmation is

```text
Write these files?
[Y/n/e]  (e to change anything above):
```

- **Confirm:** press Enter or `y` to write the displayed files and apply the displayed project activation changes. Existing files changed outside the rules folder get backups. `n` exits without writing.
- **Edit:** enter `e`, choose one setting and return to the summary. The edit menu includes activation, level, AIs, main agent, companions, paths and plans; level 3 also includes API providers. Turn activation off here or pass `--no-apply`.
- **No detected tools:** answer "Which AIs do you have access to?" first, then confirm. This path asks two questions.
- **Defaults:** one selected tool starts at level 1; several tools including a supported worker start at level 2, subject to each tool's minimum level. Level 3 requires an explicit choice. Companions and API providers start unselected.
- **Main agent:** capability ranking prefers project-rule-loading subagents, then an agent-definition surface, then a CLI with a project rules file. Ties keep selection order.
- **Overrides:** explicit flags take precedence and appear in the plan. Existing recorded plans and automatic-effort consent survive a rerun.

The installer never writes a secret, runs no third-party installer, and preserves existing documents by default. `--force` explicitly replaces them. Interactive activation updates the main agent's project rules and supported settings with backups; `--yes` requires `--apply-snippets` for those changes. The Level 1 summary groups worker files by directory. Pass `--response-format detailed` for individual paths before confirmation.

`MANIFEST.json` and `bin/lanes.json` are machine-owned and refreshed on every run. Runtime files upgrade when their content matches the previous installed hash; edited or unverifiable copies stay and are named. `--upgrade-runtime` replaces runtime files only. `--update-docs` applies the same hash check to generated documents, preserving your edits. Docs and protocols go to `--dir` (default `./ai-orchestrator`). Supported subagent definitions and Claude Code hook scripts go to `--project` (default the current directory); their locations appear in the summary.

Every non-dry install runs a compact local health check. The final **What's left for you** section lists remaining actions, such as sign-ins or a chat app's paste step, and says when nothing remains. The generated `README.md` explains activation for the selected main agent and level. [Uninstall](#uninstall) removes recorded activation changes as well as unedited managed files.

The manifest's `roles` assignment is refreshed on every run. If a changed assignment leaves edited documents in place, the installer names that difference: `aunx route` uses the current manifest while those documents retain your edits. Use `--update-docs` to regenerate unchanged managed documents.

## Project activation

Interactive installs apply activation by default as part of the one confirmation. Turn it off with `--no-apply` or the edit screen. Headless `--yes` preserves 0.1.x behavior: add `--apply-snippets` to apply activation; without it, project rules and settings remain untouched.

- **Rules:** the main agent determines the file. Common targets include `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` and `QWEN.md`. At Levels 1 and 2, Codex respects a nonempty `AGENTS.override.md` before `AGENTS.md`. Hermes uses the first applicable file among `.hermes.md`, `HERMES.md`, nonempty `AGENTS.override.md`, `AGENTS.md` and `CLAUDE.md`. With only Cursor context, review the manual step. Otherwise a new Hermes setup uses `HERMES.md`. At Level 2, Grok uses `AGENTS.md`. Check which rules actually load in a fresh session. A block between `<!-- model-orchestrator:start -->` and `<!-- model-orchestrator:end -->` is created or replaced in place, keeping every byte outside it. Incomplete or duplicate markers are refused before writing.
- **Changing the coordinator.** When moving an existing activation to Level 2, switching primary or changing the active rules file, preview with `--apply-snippets --update-docs --dry-run`. Check retirement of the prior managed rule and any owned hooks. Resolve conflicting edits before applying. Manual changes stay yours. [Upgrade and undo](part-2-intermediate.md#refresh-or-undo)
- **Applied content:** the marked block holds plain routing rules with project-relative paths. Manual `.snippet.md` guides retain their copy instructions and fenced blocks.
- **Hook ownership:** hook executables are runtime files. Unchanged owned hooks upgrade; activation refuses edited or unverified hooks. Inspect them before using `--upgrade-runtime` to replace them.
- **Write safety:** generated files are published through temporary files in the same directory, without writing through existing hard links. Target paths containing double quotes are refused before rendering systemd commands.
- **Hooks:** a Claude Code main agent gets its generated hooks merged into `.claude/settings.json`, preserving existing keys and hooks. A command with the same arguments already present in that event is kept once. Invalid JSON exits 2, names the file and writes nothing.
- **Companions:** a Claude Code main agent gets selected tools registered in the project's `.mcp.json` when activation is enabled. Existing settings and server names stay; a conflicting server entry becomes a printed step. Other main agents retain manual registration steps because the catalog has no verified project config target for them. `reliquary-tc` also needs your actual configuration path. No global config is changed.
- **Backups:** existing files changed during application get `<name>.bak-YYYYMMDDTHHMMSSZ` backups in the rules folder's gitignored `.backups/` directory, including generated files replaced on a rerun. The trailing `Z` identifies UTC. Each path is printed; unchanged and newly created files need no backup. Machine-owned `MANIFEST.json` and `bin/lanes.json` need no backup. Existing backups are preserved.
- **Preview:** `--dry` and `--dry-run` list the proposed writes and backups without changing files or running the health check. For a headless activation preview, pass `--yes --apply-snippets --dry` with your selection and paths.
- **Manual surfaces:** a chat app keeps one paste step. A main agent without a catalog-supported project rules file keeps its instruction step. `--no-apply` leaves the relevant rules, hook and companion merge steps in the final list.
- **Removal:** the manifest records the applied block and added hook and MCP entries. Uninstall removes unchanged owned entries and preserves surrounding content, existing entries and backups. Edited owned content is kept and named for review.

```bash
npx model-orchestrator --yes --level 2 --ais claude-code,codex --primary claude-code --project . --dir ./ai-orchestrator --apply-snippets
```

## Health check and sign-in

Every non-dry install runs the existing runner's `--doctor` presence check automatically, with no network or prompt sent. A missing CLI is reported alongside its installation command; the installer never runs that command. `--doctor --run` remains an explicit live check through your own vendor sign-ins.

Sign-in status is checked only when the catalog records a reliable command. Codex uses `codex login status`; a confirmed session removes its sign-in from **What's left for you**, and a confirmed sign-out prints a direct "sign in to Codex" step. Claude Code uses `claude auth status` and trusts only a confirmed sign-in the same way, but never a confirmed sign-out: an author-machine probe found a working, signed-in session that still reports a JSON sign-out, so any result other than a confirmed sign-in keeps the conditional "if you have not signed in yet" step for Claude Code. Every other CLI gets that same conditional step followed by its sign-in instruction. The installer never runs a login flow.

Start a fresh agent session in the displayed project to load the installed rules. For a later presence check, use `aunx cli-run --doctor`, or at level 2 and up `node ./ai-orchestrator/bin/cli-run.mjs --doctor` with your chosen rules path.

## Plans and automatic effort

Use `--list` to check plan IDs. Existing manifests and flags can still name legacy plans. Select your current plan explicitly to change the allocation guidance. Clearing a plan or switching to a base plan clears automatic effort for that lane.

State known subscription plans with `--plans codex=pro-200,agy=ultra-5x`, or choose subscription plans from the edit menu. The generated guidance uses plan headroom to allocate volume only. A plan alone leaves the model unpinned. [Confirmed Level 1 choices](#level-1-model-choices) can set native worker models. Probe the available models before dispatching work. Claude Code also honors `CLAUDE_CODE_SUBAGENT_MODEL`; a manual `model:` line can set a verified choice. Plan support for `xhigh` and `max` effort remains UNVERIFIED.

`--effort-auto` is explicit consent to set `auto` only for selected high or max headroom CLI lanes. Auto chooses medium below 4,000 prompt characters and high otherwise, never higher. An audit lane may impose its own effort floor; check its configuration. Name `xhigh` explicitly for security-critical or irreversible work. The default install skips plan and effort questions; choosing plans in the edit menu enables the effort choice in that same step.

## Current Claude model snapshots

Without a snapshot or an explicit model choice, workers normally inherit the configured model. To choose current Claude models explicitly, run `aunx models --probe > models.json`. The command reads the official model overview and prints a JSON snapshot; it writes no files itself. `--docs FILE` reads a saved overview for offline use. By default it uses full current IDs and runs no vendor CLI. `--probe-aliases` opts into paid, isolated Claude canaries with no tools, project settings or MCP servers. An alias is selected only when its observed model matches the official current ID. If every requested canary fails, the command exits 3 and produces no snapshot.

The resolver keeps the catalog's capability families: planning uses Opus, working uses Sonnet and cheap work uses Haiku. A new family blocks installation until an explicit `--approve-family family=<current-model-id>` acknowledges it as unrouted. A price increase above the last approved snapshot or initial catalog ceiling requires `--approve-tier deep=<current-model-id>`, `standard=<current-model-id>` or `fast=<current-model-id>`. Pass `--previous models.json` on subsequent probes to preserve approved prices and pending holds; a later cheaper probe does not clear a hold automatically. Haiku's published prices are stated as "From", so that initial ceiling is a lower bound. Approvals apply only to the named current candidate. Inspect a blocked snapshot's structured `escalations` before approving; a blocked probe exits 1 and the installer refuses that snapshot.

Preview with `npx model-orchestrator --yes --level 2 --ais claude-code,codex --primary claude-code --project . --dir ./ai-orchestrator --models models.json --update-docs --dry`. Apply by removing `--dry`. Snapshots must be regular JSON files of at most 256 KiB, include the expected schema and official source, and be at most 72 hours old. The installer reads the snapshot offline. Unchanged managed agent documents update with `--update-docs`; edited definitions stay and are reported. Subsequent installs preserve an earlier snapshot selection and require fresh evidence after 72 hours. `--models none --update-docs` restores inheritance for unchanged managed definitions.

On a first probe you may see `NEW_FAMILY` for Fable. Check the returned ID against [Anthropic’s current catalog](https://platform.claude.com/docs/en/models/overview). To leave that family unrouted, repeat the probe with `--approve-family fable=<current-model-id>` using the exact returned ID. Save the new result separately from the file passed to `--previous`. A replacement ID requires a fresh acknowledgement. When using `--docs`, verify the age of the saved overview yourself. The snapshot timestamp records the probe time.

Haiku pricing starts at the published lower bound. Prompts over 100,000 tokens use a higher [long-context rate](https://platform.claude.com/docs/en/about-claude/pricing#long-context-pricing) for the whole request. Check that rate before assigning a large read.

Run `aunx models --check models.json --project .` to compare all eight installed Claude agent definitions with the snapshot offline. Missing files, unsafe paths, mismatched values, outdated full IDs and stale snapshots fail the check. A family alias is accepted only when the snapshot records that it loaded the current official ID. The check executes no project code. Snapshot and saved overview paths require canonical parent directories without symlinks. Resolver snapshots configure Claude Code as the main agent and the selected Anthropic gateway lanes at level 3; other agents and providers retain their existing model selection.
## The two folders every run writes to

An install has two targets, and a scripted run should set both.

| Flag | Default | What lands there |
|---|---|---|
| `--dir` | `./ai-orchestrator` | the docs, protocols and (level 2+) `bin/cli-run.mjs`. Named after what it contains, not after this package, so a project can hold one without looking like a checkout of it. Pass `--dir ./model-orchestrator` if you prefer the package name. |
| `--project` | the current directory | the main agent's supported subagent definitions: `.claude/agents/` for Claude Code, `.codex/agents/` for Codex at Level 1 or `.agents/agents/` for Antigravity; Claude Code's hook scripts in `.claude/hooks/`. With activation enabled, the catalog-supported rules file, Claude Code's `.claude/settings.json` and selected companion entries in its `.mcp.json` are merged with backups. |

`--project` defaults to the current directory. Home-level agent configuration is refused: a Claude Code install targeting your home folder cannot write its subagents, hooks or project settings there. Choose a project folder below your home directory and set `--project` explicitly. The installer prints the resolved project path in the plan and says when you left it at the default.

Rules inside the project use project-relative snippet paths, so moving the whole project preserves them. Rules outside the project use absolute paths and carry a relocation note. After moving those rules, re-run the installer or set `MODEL_ORCHESTRATOR_RULES_DIR` for the installed rule-reading hooks, and update your agent instruction paths. An absolute override names the new folder; a relative override is relative to `CLAUDE_PROJECT_DIR`. `route-metrics` reads no rules and keeps its home-directory log. The separately installed Claude Code plugin keeps its existing default-path lookup.

## Headless installation

`--yes` requires both `--level` and `--ais`, giving scripted installs an explicit selection. It never prompts and applies project activation only with `--apply-snippets`. Detection-based inference applies to the interactive flow. All existing flags remain available, including `--primary`, `--tools`, `--plans`, `--apis`, `--no-tools` and `--no-install`.

```bash
# both targets set: docs in ./ai-orchestrator, subagents into ./my-app/.claude/agents
npx model-orchestrator --yes --level 2 --ais claude-code,codex,grok --primary claude-code \
  --dir ./ai-orchestrator --project ./my-app
# Companions default to none, including with --yes.
# Add --tools codecalc,reliquary-tc,context7 to write their guides and snippets.

npx model-orchestrator --yes --level 3 --ais claude-code,codex,agy,grok,hermes,qwen,ollama --apis anthropic,openrouter --dry   # print the plan, write nothing
npx model-orchestrator --yes --level 2 --ais claude-code,codex --project ~/my-app --dir ~/my-app/ai-orchestrator --no-tools  # subagents into ~/my-app/.claude/agents
npx model-orchestrator --yes --level 2 --ais claude-code,codex,grok --primary claude-code --dir ./ai-orchestrator --project . --update-docs   # added a lane: regenerate the docs you never edited
```

## Adding OpenCode

Use the [upstream OpenCode release](https://github.com/anomalyco/opencode/releases/tag/v2.5.1). Detection shows its presence. Choose `opencode` explicitly at Level 2 or 3 and keep your other tools selected. OpenCode project rules start in manual mode. Choose activation explicitly to merge them into `AGENTS.md`.

Check `aunx opencode --discover` in your project. Pass the exact `provider/model` to `aunx cli-run opencode --model` or use [Level 2 pins](#level-2-model-pins) to set `defaults.opencode.model` in `bin/lanes.json`. A normal refresh keeps a valid enabled OpenCode pin in the same managed project. Removing the lane or using `--force` clears the pin. Review your [provider and model choice](part-2-intermediate.md#opencode-with-local-or-hosted-models) before sending a prompt.

## Upgrading companion launch commands

Version 1.0.1 pins newly generated companion launch commands. Existing MCP server entries remain yours and are not silently replaced. Preview your existing selection and paths with `--update-docs --dry`, then apply that update after checking the plan. Unchanged managed snippets in `mcp/` refresh; edited snippets are preserved and named. Compare the refreshed snippets with each client's configuration and manually replace any preserved floating package command with its catalog-pinned form. Keep unrelated server settings and credentials unchanged.

For a level 3 weekly job, also follow the generated `vm/jobs/README.md` migration to the separate `weekly-audit.env` file and reload any copied systemd unit.

## Upgrading from 0.1.x

Use the same project and rules folder as your existing install. Preview first:

```bash
npx model-orchestrator@1 --yes --level 2 --ais claude-code,codex --primary claude-code --project . --dir ./ai-orchestrator --update-docs --dry
```

- **Documents:** `--update-docs` replaces only files matching their recorded installed hashes. The former brief filename migrates to `TASK_BRIEF.md` when unedited. An edited legacy brief stays and is named so you can move your changes deliberately.
- **Runtime:** unchanged managed runtime files upgrade automatically. Use `--upgrade-runtime` when you intend to replace an edited runtime; it leaves document edits alone.
- **Companions:** existing codecalc guides and snippets stay managed. New installs select none unless you pass `--tools`. `--uninstall` still removes companion files only when unedited.
- **Activation:** interactive reruns apply the main agent's catalog-supported project rules and settings with backups; turn this off with `--no-apply`. Headless reruns require `--apply-snippets` for activation changes.
- **Compatibility:** every 0.1.x installer flag remains accepted. `--no-tools` and `--no-install` remain accepted for older scripts.
- **Verification:** remove `--dry` to apply. The health check runs automatically; start a fresh agent session to load the updated rules.

The installer writes its own files and the displayed project activation changes. Missing selected CLIs and companions appear in one **Install these yourself** block with official commands and links.

## Uninstall

Use the same `--dir` and `--project` paths you installed with. The uninstall reads `MANIFEST.json` under `--dir` and checks every recorded path before removing any file.

```bash
# Preview the exact removals and kept files.
npx model-orchestrator --uninstall --dir ./ai-orchestrator --project ./my-app --dry
# Remove the files whose content still matches the recorded hash.
npx model-orchestrator --uninstall --dir ./ai-orchestrator --project ./my-app
```

- **Unedited files:** removed when their content hash matches the manifest.
- **Edited files:** kept and listed by path, with the manifest retained so you can review them.
- **Applied activation:** an unchanged recorded rules block and the exact hook or MCP entries added by the installer are removed. Existing entries and surrounding content stay. An edited owned entry stays and is named; the manifest remains for a later retry.
- **Backups:** existing project files changed during cleanup get backups. Timestamped backups stay for a reviewed restore.
- **Other files:** anything outside the manifest stays, including your own files in shared `.claude/agents/` and `.claude/hooks/` folders.
- **Directories:** removed only when the manifest records that the installer created them and they are empty after removal. Older manifests leave directories in place because they carry no directory ownership record.
- **Manifest:** removed last, only when every managed file has been removed.
- **Path safety:** an absolute path, traversal entry, or symlink is refused before any removal. Entries must stay inside their declared `--dir` or `--project` root.
- **Global configuration:** installation and uninstall refuse home-level agent rules and global agent folders such as `~/.claude` and `~/.codex`. Choose a project directory below your home folder for project activation.
- **Missing manifest:** exits 2 and names the expected `MANIFEST.json` path.
- **Target paths:** `--dir` and `--project` must match the installation paths in the manifest. A mismatch exits 2 before removal.
- **Preview:** `--dry` (or `--dry-run`) lists the planned removals and writes nothing.

Manually pasted activation from an older install has no ownership record, so the command prints its cleanup steps. Applied blocks use `<!-- model-orchestrator:start -->` and `<!-- model-orchestrator:end -->`. Review any retained entry or backup before changing it so later edits survive.

## What gets written (level 3, everything)

The tree shows the activation alternatives. Each install writes the main agent's snippet and its supported agent set; companion files appear when selected. Paths beginning with `<project>/` are relative to `--project`, separate from the rules folder.

```
ai-orchestrator/
  README.md                 start here, written for your level and your AIs
  ORCHESTRATOR.md           single-agent routing rules (level 1)
  TASK_BRIEF.md            the brief every delegation carries
  CONTEXT.md               shared facts every delegation reads
  ACCEPTANCE_CHECKS.json   executable acceptance checks
  DECISIONS.md             the decision log: Did / Why / Serves / Rejected
  protocols/                acceptance-checks · build-protocol · context-file · decision-log · deep-research · docs-then-prove · gap-analysis · memory-and-record · numbers-and-logic · propagate
  CODECALC.md  RELIQUARY-TC.md  CONTEXT7.md  mcp/   companion-tool install docs + per-agent registration snippets (if selected)
  CLAUDE.snippet.md         rules block for CLAUDE.md (Claude Code main agent)
  settings.hooks.snippet.json  hooks for .claude/settings.json (Claude Code main agent)
  GEMINI.snippet.md         rules block for GEMINI.md (Antigravity main agent)
  AGENTS.snippet.md         rules block for AGENTS.md (Codex or OpenCode main agent)
  QWEN.snippet.md           rules block for QWEN.md (Qwen Code main agent)
  PASTE-INTO-YOUR-AGENT.md  paste into instructions (main agent with no project rules file)
  ROUTING.md                multi-lane decision tree (level 2+)
  TIERS.md  DELEGATION_MATRIX.md  RESEARCH_TRIAGE.md  CLI-RUN.md
  bin/cli-run.mjs  bin/lanes.json          (aunx cli-run --doctor, or node bin/cli-run.mjs --doctor)
  vm/                       gateway config, compose, box rules, privacy gates, jobs/ (level 3)

<project>/.claude/agents/  Claude Code main agent's subagent set
<project>/.claude/hooks/   route-gate.mjs, subagent-context.mjs, route-metrics.mjs (Claude Code main agent)
<project>/.codex/agents/   Codex worker definitions at Level 1
<project>/.agents/agents/  Antigravity main agent's custom agent set
```

## Project commands (`aunx`)

Install the command with `npm install -g model-orchestrator`, then run these from your project. `aunx` without a subcommand accepts the installer flags.

| Command | Result |
|---|---|
| `aunx cli-run --doctor` | Check selected CLIs; add `--run` for live vendor canaries |
| `aunx route-metrics --summary` | Summarize your local routing history |
| `aunx brief` | Print the task brief template |
| `aunx brief new TASK_BRIEF.md` | Scaffold a task brief |
| `aunx context CONTEXT.md` | Scaffold a shared context file |
| `aunx checks ACCEPTANCE_CHECKS.json` | Scaffold executable acceptance checks |
| `aunx checks run ACCEPTANCE_CHECKS.json` | Execute trusted check commands; exit 1 on any failure |
| `aunx route [--dir PATH] "rename this file"` | Print the role, assigned AI, tier, effort and reason from your manifest |

`aunx cli-run` uses the packaged runner by default. `--doctor` reads selected lanes from `./ai-orchestrator/bin/lanes.json` when present, without executing project code; custom rules folders need `--dir PATH`. Pass `--dir PATH` to use that project's own installed runner under `PATH/bin/` instead, and `aunx` prints the runner path it is using. Review check commands before running them: they execute with your shell permissions.

`aunx route` reads `MANIFEST.json` first under `--dir`, then under `./ai-orchestrator`, then in the current folder. It reads regular JSON files of at most 1 MiB, refuses symlinks and executes no project code. A missing or invalid manifest gives the generic suggestion plus an install notice.

## Installer operation

The installer creates routing instructions and activates the supported project surfaces so you can start using them from a fresh agent session.

| Part | Operation |
|---|---|
| Trigger | Run `model-orchestrator`, `npx model-orchestrator` or `aunx` without a subcommand. The installer is a one-off command, with no schedule. |
| Invocation chain | `bin/cli.js` parses flags, detects tools, plans files and activation, shows the summary, obtains the interactive confirmation, writes the plan, runs the presence check and prints remaining actions. `--yes` skips confirmation; `--dry` stops before writes and checks. |
| Dependencies | Node 18 or newer; writable chosen target folders. Vendor CLIs and companions are detected locally and installed by you. |
| Reads | Catalog and templates, CLI presence, the previous manifest, existing project rules and settings, and reliable catalog-listed sign-in status. |
| Writes | Managed files under `--dir` and `--project`, the displayed project activation merges, ownership records in the manifest, and backups of changed existing files in `<dir>/.backups/`. |
| Closed loop | The terminal reports written, preserved and applied files, health results and remaining actions. Nothing watches a completed install or retries it automatically. Start a fresh agent session to check that it loads the rules. |
| Failure modes | Invalid flags, refused paths, malformed activation markers or invalid JSON exit 2 before application. A missing CLI or unconfirmed sign-in is reported for manual setup. Edited managed files or activation entries are kept and named. Report a reproducible installer failure with its command and exit code to the repository's issue tracker. |
| Run and verify | Preview the headless example above with `--dry`; remove `--dry` to apply. Check the marked rules block, Claude Code's hook settings when selected, and the printed health result. Run `npm test` from the source checkout for fixture checks; use `aunx cli-run --doctor --run` only when you choose a live vendor check. |
| Source of truth | `bin/cli.js` owns the flow, `src/catalog.js` owns host capabilities, `src/install.js` owns planning and writes, `src/apply-snippets.js` and `src/apply-companions.js` own activation merges, `src/postinstall.js` owns presence and sign-in checks, and `src/uninstall.js` reads the manifest to remove owned content. |

The automatic presence check proves that configured binaries can be found. It does not prove authentication, a live response or that a new agent session loaded the rules; those checks require the corresponding vendor session.

## Repo layout

| Folder | What |
|---|---|
| [`bin/`](../bin/README.md) | `cli.js` (the installer), `aunx.js` (the CLI entry point) and `cli-run.mjs` (the lane runner) |
| [`src/`](../src/README.md) | the catalog, the pure planner, detection, rendering |
| [`templates/`](../templates/README.md) | everything the installer can write, by level, plus `tools/` for companions |
| [`docs/`](../docs/README.md) | the three parts and the catalog |
| [`plugin/`](../plugin/README.md) | the Claude Code plugin, generated from `templates/` by `npm run gen:plugin`; `.claude-plugin/marketplace.json` at the root lists it |
| [`proof/`](../proof/README.md) | the measured numbers behind the README's claims: method, sample size, date and expiry |
| [`test/`](../test/README.md) | `npm test`: judges proven to go red, catalog integrity, planner, end-to-end install in a temp dir; `.github/workflows/test.yml` runs it on Ubuntu, macOS and Windows, Node 18/20/22 |
