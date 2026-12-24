# Agent instructions

## Use the model router in a project

Use 1.4.0 or later. If `npx model-orchestrator --help` lacks `--coverage`, use `npx model-orchestrator@latest` instead. Keep the working directory at the target project root.

When the user asks you to install the router for yourself, open the target project root. Use only your own harness unless the user requested several. For several, jump to [Coordinate several clients](#coordinate-several-clients). See [the setup guide](docs/part-1-beginner.md) for the steps specific to your client. Run `npx model-orchestrator --list` for other supported IDs.

1. Check the active provider, model picker and supported effort settings. Verify subscription coverage separately. Use `npx model-orchestrator --coverage --ais codex --json` with your client ID. Supply a roster when available. Ask the returned question only when needed. A choice shown by the client can still be metered. If unclear, keep a confirmed included default and ask only for the missing coverage information. Do not add providers, change account defaults, or run paid probes.
2. Preview **one** command. Each uses the current project and `./ai-orchestrator`. If the user named different locations, pass both `--project` and `--dir`.

| Client | Preview only |
|---|---|
| [Claude Code](docs/part-1-beginner.md#claude-code) | `npx model-orchestrator --yes --level 1 --ais claude-code --apply-snippets --dry-run` |
| [Codex](docs/part-1-beginner.md#codex) | `npx model-orchestrator --yes --level 1 --ais codex --apply-snippets --dry-run` |
| [Antigravity CLI](docs/part-1-beginner.md#antigravity-cli) | `npx model-orchestrator --yes --level 1 --ais agy --apply-snippets --dry-run` |
| [Hermes](docs/part-1-beginner.md#hermes-agent) | `npx model-orchestrator --yes --level 1 --ais hermes --apply-snippets --dry-run` |

3. Where supported, [pipe the roster directly](docs/install.md#send-a-model-list-directly) from `codex debug models` or `agy models` with `--roster -` and `--yes`. Keep raw output out of logs and chat. Include only [confirmed model choices](docs/install.md#level-1-model-choices) and review the resulting preview. Check the requested harness, project files, existing instructions, worker permissions and any hooks. Remove only `--dry-run` to apply the authorized plan. With `--yes`, omitting `--apply-snippets` leaves rule activation manual. Definitions and scripts can still be written.
4. Run `npx model-orchestrator --verify --json`. Read the generated README and remaining steps. Before reading files in a fresh session, ask which guide the active project rule names. Expect `ai-orchestrator/ORCHESTRATOR.md`. Check the completed worker result and the resolved model in Claude Code `/tasks`, Codex `/subagents` then `/status`, Antigravity `/agents` or Hermes `delegate_task`. If absent, report unknown. [Compare session evidence](docs/level-1-verification.md) with `--verify --evidence FILE --json`. Report files, client availability, loaded rules and observed worker model separately. Only use a live worker with approval and confirmed quota. Leave unknowns explicit.
5. To refresh, preview again with current coverage and `--update-docs`. Keep changed workers idle. Preview restoring just one previously managed role with `npx model-orchestrator --level 1 --ais codex --repair-worker reader --dry-run` using the original harness, folders and model choices. Only replace an edited role after review. To undo, preview `npx model-orchestrator --uninstall --project . --dir ./ai-orchestrator --dry-run` from the original root. Remove `--dry-run` to apply the reviewed removal.

For [Grok and chat apps](docs/part-1-beginner.md#manual-setup), supply the manual block. For multiple tools see the [Level 2 guide](docs/part-2-intermediate.md). Interactive installs apply supported rules and settings with backups after confirmation. Use `--no-apply` to keep activation manual. The local presence check runs after installation. Live `--run` canaries remain opt-in.

When choosing tools, select companions explicitly with `--tools`. Defaults select none, including with `--yes`. With activation enabled, supported project MCP configuration is merged with backups; global configuration remains a manual step. The installer runs no third-party installs or login flows. Uninstall removes unchanged recorded activation blocks and the hook or MCP entries it added, preserving surrounding content.

## Coordinate several clients

1. Identify the coordinator the user wants and the helpers they allow. The seven CLI IDs are `claude-code`, `codex`, `agy` (Antigravity), `hermes`, `grok`, `qwen` and `opencode`. Use the [client steps](docs/part-2-intermediate.md#choose-your-coordinator) in both directions. Check the actual terminal, rule precedence, accounts, models, effort, data permissions and quota. Never enable an extra helper based on detection alone.
2. From the target project root, check `npx model-orchestrator --help` for `--worker` and `--pins`. Use the [checkout fallback](docs/part-2-intermediate.md#before-you-start) if missing. Inspect prior rules and `ai-orchestrator/MANIFEST.json`. Adapt this **one** preview to the entire selection. Put the coordinator first in `--ais`, name it in `--primary`, and preserve the order of helpers on refresh. Add `--update-docs` when refreshing unchanged managed docs.

```sh
npx model-orchestrator --yes --level 2 --ais codex,hermes --primary codex --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run --json
```

3. Compare the primary, helpers, roles, files, permissions and pins to the request. Each helper needs a job and verified account coverage before use. `assist-hermes` extracts a checklist from public text. `assist-qwen` classifies public examples. `assist-opencode` summarizes a public diff. Use the actual roles from the preview. A model name or billing label cannot prove entitlement. Leave unknown coverage unverified and do not dispatch.
4. Apply the approved plan by removing `--dry-run` and `--json`. Withhold new hooks unless authorized. If activation must stay manual, replace `--apply-snippets` with `--no-apply` and preview again. Honor any refusal about an existing activation. Preserve edited files. Never run one install per helper.
5. Run `npx model-orchestrator --verify --json` and `npx model-orchestrator --verify --worker hermes --json` with the actual helper ID. Compare the selected and enabled clients and check `roles` in the manifest. In a fresh coordinator session before file reads, check that the active rule names `ai-orchestrator/ROUTING.md`. A worker receiving a brief returns directly. Only the coordinator delegates.
6. Keep all live checks opt-in. After approval and confirmed coverage, use the [single-worker check](docs/part-2-intermediate.md#check-one-approved-handoff) with the project runner and `--no-fallback`. Compare expected and observed result, exit status, worker, model, provider and any vendor fallback. Record missing evidence as unknown. Report changes, backups, remaining steps and each helper's status separately. To undo, preview `npx model-orchestrator --uninstall --project . --dir ./ai-orchestrator --dry-run`, then remove only `--dry-run` for authorized removal.

## Project commands

When `aunx` is installed, use:

- **Worker call:** `aunx cli-run codex --brief TASK_BRIEF.md --effort high`.
- **Shared facts:** `aunx context CONTEXT.md`.
- **Task scope:** `aunx brief new TASK_BRIEF.md`.
- **Verification:** `aunx checks ACCEPTANCE_CHECKS.json`, then fill and run trusted commands with `aunx checks run ACCEPTANCE_CHECKS.json`.
- **Routing suggestion:** `aunx route "rename this file"`, then apply `ORCHESTRATOR.md` at Level 1 or `ROUTING.md` at higher levels to the actual context.
- **Class route:** `aunx route --class frontier|fast|swarm [--data public|private] [--write]`.
- **Own measurements:** `aunx route-metrics --summary`; use [proof/README.md](proof/README.md) for package measurements and scripts.

When using the Claude Code plugin, follow [plugin/README.md](plugin/README.md). The installer supplies project-specific routing rules. Use [llms.txt](llms.txt) for the documentation index.

## Change this repository

- **Read first:** `CONTRIBUTING.md`, `src/README.md`, `SECURITY.md` (security scope) and `docs/security-review-history.md`.
- **Catalog:** when adding an AI or companion, edit `src/catalog.js`; keep templates free of logic.
- **Templates:** when changing installed instructions, edit `templates/`. Use public terms: task brief, context file, acceptance checks, definition of done and result.
- **Generated files:** run `npm run gen:catalog` after catalog changes and `npm run gen:plugin` after plugin-template changes. `plugin/` is generated from `templates/`; only `plugin/README.md`, `plugin/hooks/hooks.json` and `plugin/.claude-plugin/icon.svg` are hand-owned. Every package run the plugin prints pins the release version (`npx model-orchestrator@<version>`); bump `plugin/README.md` with each release, because the directory review refuses floating versions and `test/plugin.test.js` checks it. `test/plugin.test.js` fails on drift. Before a release, `claude plugin validate --strict plugin` must pass.
  Run `npm run gen:agensi` after template changes; `agensi/` is generated, only `templates/agensi/` is hand-owned.
- **Plugin safety:** hooks may only read and emit context. No network, file writes, subprocesses or credential access.
- **Installer safety:** `bin/cli.js` writes only inside `--dir` and `--project`, refuses home-level agent configuration and runs no third-party installer or vendor script.
- **Installer ownership:** existing documents stay unless `--force` replaces them or `--update-docs` verifies their recorded hash. Machine-owned configuration refreshes, unchanged managed runtime files upgrade, and `--upgrade-runtime` explicitly replaces runtime files. Project activation merges supported entries with backups. Preserve these rules; `test/install.test.js` and `test/cli.test.js` check them.
- **Runner safety:** preserve exit codes and the log schema. `bin/cli-run.mjs` exits non-zero when a lane produced nothing. Every judge has a red case in `test/judges.test.js`; add one before changing a judge.
- **Systemd:** when touching `templates/advanced/vm/jobs/`, run `test/systemd/run-on-ubuntu.sh` by hand on a Linux host with systemd to check `TimeoutStartSec` and `KillMode`. This check sits outside `npm test`; follow `test/systemd/README.md`.
- **Fixtures:** `test/fixtures/` is real vendor output. When a vendor upgrade changes a shape, capture again at the new version and update `manifest.json` and the README compatibility table together.
- **Secrets:** use environment-variable names only. Never add a credential value to code, examples or tests.
- **Proof:** measure through `proof/scripts/`, store results in `proof/results.json` and regenerate the proof page. An expired entry warns and is re-measured; it never blocks tests or releases.
- **Verify:** before proposing a change, run `npm test` and report tests, pass, fail, skipped and exit code. The suite prints current counts. Use `npm pack --dry-run` to inspect publication contents.
- **Commits:** commit messages and PR text describe the change only. No internal tracker ids.
- **Style:** use short condition-to-action instructions and no em dashes. `test/prose.test.js` checks public vocabulary and examples.

Each rule is the fix for a failure that reached an audit or CI. `CHANGELOG.md` names the issue behind each.
