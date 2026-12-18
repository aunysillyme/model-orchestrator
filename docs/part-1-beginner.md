# Part 1: route work inside one agent

> Install model-orchestrator for yourself. Use the models available through my existing subscription and configure yourself to route work appropriately.

Give that request to your coding agent or follow **one** guide from your project root. Use Node.js 18+ and npm. The first `npx` run may ask to download the package.

These steps cover model-orchestrator 1.4.0. Check `npx model-orchestrator --help` for `--coverage`. If it is missing, use an updated package or run `node /path/to/model-orchestrator/bin/cli.js` from a checkout that supports it in place of `npx model-orchestrator`. Stay in your target project.

[Claude Code](#claude-code) · [Codex](#codex) · [Antigravity CLI](#antigravity-cli) · [Hermes Agent](#hermes-agent) · [Grok and chat](#manual-setup)

## Check coverage

A model can appear in the picker and still cost extra. Check the active account, provider, plan limits, paid extras and fallback destinations in the client or provider dashboard. If a client cannot tell you what is covered, ask the account owner which choices are included. Never request keys or a full configuration dump.

To check the proposed choices before installing anything in your project, run `npx model-orchestrator --coverage --ais codex` with your own tool ID (`claude-code`, `codex`, `agy` or `hermes`). [Add a model list and confirmed choices](install.md#preview-coverage) to see which jobs can use them. This command reads only the information you supply. It cannot check your subscription.

Choose either the interactive install in step 2 or the agent preview in step 3 of your guide. During the interactive install, type `c` at “Write these files?” to review covered models. Enter IDs separated by commas. A blank answer clears the list.

- **One covered model:** keep it for all tasks. Adjust effort only where supported. If no choice is confirmed, install guidance only and hold new model calls.
- **Several covered choices:** pass their confirmed worker IDs or supported aliases with `--included`. Codex also needs the supported efforts in its roster. Use `--roster` for model details and `--metered` to identify paid choices. [See examples](install.md#level-1-model-choices) or [pipe a roster directly](install.md#send-a-model-list-directly). A subscription plan name alone cannot set model access.
- **No extra calls:** inspect existing client metadata first. Commands starting with `/` belong in the client UI. If the agent cannot open the picker, ask for the visible choices. Never send a slash command as a model prompt to inspect settings.

## Claude Code

1. In your project session check `/status` and `/usage`. Open `/model` and inspect available models and effort settings. Close without selecting to keep your defaults. Confirm which choices draw only from your subscription. An API key or different account can change how a separate command is billed.
2. Run `npx model-orchestrator --level 1 --ais claude-code`. At `c`, enter only the covered worker aliases (`haiku` for fast, `sonnet` for standard, `opus` for deep). Review `CLAUDE.md`, eight `.claude/agents/*.md` files and three scripts in `.claude/hooks/`. Activation merges hooks into `.claude/settings.json`. They supply routing reminders, pass context and record local metrics under `~/.ai-orchestrator/`. Check for existing plugin roles and hook conflicts.
3. For a headless preview use `npx model-orchestrator --yes --level 1 --ais claude-code --apply-snippets --dry-run`. Without a pin, workers normally inherit model settings. Explicit invocation, policy or a forced override can change the model. A hook reminder alone cannot switch it.
4. [Apply and check](#apply-and-check). In a fresh session inspect `/hooks`. During an approved handoff, use `/tasks` to check the reader and its model where supported. Check completion and any model changes separately. [Claude Code commands](https://code.claude.com/docs/en/commands) · [Subagent model choice](https://code.claude.com/docs/en/sub-agents#choose-a-model) · [Authentication](https://code.claude.com/docs/en/authentication#authentication-precedence)

## Codex

1. Check `/status` and open `/model` in the CLI, or use the local app's model picker. Inspect reasoning levels. An agent can check `codex debug models --help` and use `codex debug models` where available. Filter to visible models for the current provider. Keep raw JSON private, outside project files and logs. The bundled catalog cannot confirm access. Check plan limits separately.
2. Run `npx model-orchestrator --level 1 --ais codex`. To assign a specific model, add `--roster` with the [path to your private list](install.md#example-with-a-private-roster) and enter the exact covered IDs at `c`. Expect a block in `AGENTS.md` or the existing nonempty `AGENTS.override.md` at the project root, plus eight `.codex/agents/*.toml` files. Check deeper instructions, the combined guidance size limit and project trust. Leave permissions and trust unchanged.
3. For a headless preview use `npx model-orchestrator --yes --level 1 --ais codex --apply-snippets --dry-run`. Inspect each worker's model and reasoning effort. Unset choices can inherit parent settings. Custom instructions cannot grant new permissions. If subagents are disabled, keep work in the main session.
4. [Apply and check](#apply-and-check). In a new project session confirm the active rule. For an authorized worker, switch to its thread with `/subagents` and check `/status` on supported clients. Confirm its result and the worker model ID shown there. Note any rerouting. [Instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) · [Model catalog](https://learn.chatgpt.com/docs/developer-commands?surface=cli) · [CLI commands](https://learn.chatgpt.com/docs/cli/slash-commands)

## Antigravity CLI

1. Run `agy models`. Keep each exact model ID and its label together, including any suffix. Check `/usage`, the model's `/effort` settings and plan coverage. Inspect existing instructions with `/context` and available roles with `agy --add-dir "$PWD" agents` in a POSIX shell at the project root. Use the absolute project path on other shells.
2. Run `npx model-orchestrator --level 1 --ais agy`. At `c`, confirm `flash` for fast tasks or `pro` for deep work only if those worker aliases are covered. Normal coding inherits the parent model. Expect `GEMINI.md` and eight agents under `.agents/agents/`. Check duplicate guidance in `AGENTS.md` or `.agents/rules/`. New Level 1 workers use `commandExecutionPolicy: off`, including the builder. Inspect any retained definitions. Keep your current permissions.
3. For a headless preview use `npx model-orchestrator --yes --level 1 --ais agy --apply-snippets --dry-run`. A session can request an exact ID with `agy --model`. Native workers use `inherit`, `flash` or `pro`. A tier alone cannot establish which exact model served a request.
4. [Apply and check](#apply-and-check). After installation, [list all eight project roles](level-1-verification.md#list-project-agents-in-antigravity). Reload and inspect `/context` and `/agents`. Follow `invoke_subagent` in `/agents` through completion. Check the result for an exact model ID and worker tier. Leave the child model unknown unless the client reports it. [CLI model IDs](https://antigravity.google/docs/cli/headless/) · [Workers](https://antigravity.google/docs/subagents/) · [CLI controls](https://antigravity.google/docs/cli/reference/)

## Hermes Agent

1. Check the active profile and actual project directory. Inspect `/context`, `/tools` and the `/model` picker where available. Leave defaults unchanged. Check `hermes fallback list` and the parent and worker providers, models and endpoint overrides. Confirm each destination's coverage. For example, the Hermes provider guide says Claude Max OAuth consumes extra usage credits.
2. Run `npx model-orchestrator --level 1 --ais hermes`. At `c`, enter at most one covered ID for the existing shared worker. The installer uses the first applicable root file among `.hermes.md`, `HERMES.md`, `AGENTS.override.md`, `AGENTS.md` and `CLAUDE.md`. A new project uses `HERMES.md`. If a parent rule or Cursor file would be hidden, keep activation manual and place only the generated routing block in the active instructions.
3. For a headless preview use `npx model-orchestrator --yes --level 1 --ais hermes --apply-snippets --dry-run`. Expect project guidance. Profiles, plugins and fallback settings stay unchanged. Standard `delegate_task` uses one shared worker configuration. Keep coding and planning in the main session. If your profile already offers named `model_map` options, follow the [Hermes setup guide](hermes.md) to match them to covered models with `--hermes-map`.
4. [Apply and check](#apply-and-check). Confirm the active file with `/context` after restarting in the same workspace. Inspect the completed `delegate_task` result for `route.provider`, `route.model` and `route.fallback_activated`. Leave missing values unknown. Withhold delegation if a fallback could add charges. [Context precedence](https://hermesagent.com/docs/user-guide/features/context-files) · [Delegation](https://hermesagent.com/docs/user-guide/features/delegation) · [Billing](https://hermesagent.com/docs/integrations/providers) · [Fallbacks](https://hermesagent.com/docs/user-guide/features/fallback-providers)

## Apply and check

1. **Review one plan.** At the interactive summary check that only your tool appears at Level 1. Review the updated choices, then answer `y` to apply or `n` to stop. For an agent, add confirmed IDs with `--included` to the headless preview. Include any required roster and review the plan before removing `--dry-run`. Keep `--apply-snippets` for automatic activation. With manual activation the installer may still write agent files and scripts.
2. **Check the files.** Run `npx model-orchestrator --verify` or `npx model-orchestrator --verify --json`. Check the project rule points to `ai-orchestrator/ORCHESTRATOR.md` and review any missing client or retained edits. An installed CLI still needs access to the intended account.
3. **Check what loaded.** In a fresh session in this project, during approved use, ask “Without opening any files, which instructions did you load and where do they point? How would you route a simple sort, a coding task and a difficult architecture decision?” Compare the answer with the project rule.
4. **Check actual execution only with approval.** During a covered task, confirm the worker finished. If the client shows the worker's exact model ID, compare it with the requested choice. Leave missing details unknown. Follow the [client verification guide](level-1-verification.md) to check the loaded rule, completed handoff and model separately. If you have a report, compare it offline with `npx model-orchestrator --verify --evidence ../report.json --json` using your file's path.

## Refresh or undo

After a model, profile or plan change, repeat the preview with fresh coverage flags and `--update-docs`. Review retained edits, apply by removing `--dry-run` and verify again.

If one installed worker differs from its recorded definition, inspect the changes first. Keep intentional edits. To restore just that worker, [preview a single-worker repair](install.md#repair-one-worker) using the original model choices.

Preview removal from the same project root. If you changed either path, use the original values. Remove only `--dry-run` to apply. Review retained edits and remove manually pasted instructions separately.

```sh
npx model-orchestrator --uninstall --project . --dir ./ai-orchestrator --dry-run
```

## Manual setup

1. Run one of the commands below. Review the project and confirm. Open `ai-orchestrator/PASTE-INTO-YOUR-AGENT.md`.
2. Copy the instruction block into the intended session or project. Only upload approved content. A chat app cannot read the local files simply because the installer wrote them.
3. Use the picker to choose an included model. The block guides decisions. A different selection may require your intervention. Check the instructions in a new session and [remove them separately](#refresh-or-undo) when finished.

| Client | Command | Where to check or paste |
|---|---|---|
| Grok Build CLI | `npx model-orchestrator --level 1 --ais grok` | Check `grok models` or `/model`, then paste into the terminal session. Review included usage and paid extras. |
| Claude chat | `npx model-orchestrator --level 1 --ais claude-app` | [Project instructions](https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects) |
| ChatGPT | `npx model-orchestrator --level 1 --ais chatgpt-app` | [Project settings](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) |
| Gemini chat | `npx model-orchestrator --level 1 --ais gemini-app` | [Skills](https://support.google.com/gemini/answer/17094296?hl=en) where available, or a session message |

## Choose a tier for the job

| Tier | Job | Effort guidance |
|---|---|---|
| Planning model | Ambiguous requirements, architecture and root-cause analysis | Increase reasoning for the unresolved decisions |
| Working model | Build a scoped change, review code, synthesize research | Match effort to complexity and consequences |
| Cheap model | Classify, extract, format and digest many files | Keep routine work bounded |

Use only the choices confirmed for this account. If a worker cannot access the needed tools, keep the task on a capable, covered route.

The installer detects available tools, shows the proposed setup and asks for one confirmation. With no detected tool, choose your AIs first. Level 1 includes a **Your stack: who does what** table in its README and a summary in `ORCHESTRATOR.md`. The main agent carries eligible jobs; review and private work remain **none selected** unless the stack meets their separate requirements. [Assignment rules](how-it-routes.md#your-stack-who-does-what).

Role selects the job. Complexity sets effort. Security, privacy, data loss and irreversible changes affect which model and reviewer can safely handle it. Check the current tool and model roster before deciding.

## Classify a task

The installed decision tree covers bulk work, reading many files, live data, review, verification of findings, definition-of-done checks, ambiguous planning and builds. `aunx route "rename this file"` gives a keyword-based suggestion; the agent applies the full rules to the task's context.

When a worker fails, inspect the evidence and choose the next action explicitly. A reproducible problem can justify a stronger model or more capable tools. A simple lookup belongs with a reader or a direct tool call.

## Build from checks to verified use

The build protocol starts by quoting the request and assigning acceptance checks. It probes available tools, tests uncertain assumptions, orders work by dependencies and collects one context file. An Assign step chooses the worker by reasoning fit, permissions, context capacity and headroom.

After the build, use a known different model family to review the final merged artifact. A companion reviewer checks the scope against the original ask in the same audit step. When the stack has one family, a fresh-context review is a self-check; record that independent review is unavailable. Findings get reproduced before repair, and each fix gets a regression that can fail. Release means the change is in use on named surfaces, with live behavior checked and a rollback identified.

The mechanical audit-skip conditions are documented in `protocols/build-protocol.md`. They are evaluated together against the diff. The process uses one audit pass, with regression checks for its fixes.

## Give each worker a task brief

```bash
aunx context CONTEXT.md
aunx brief new TASK_BRIEF.md
aunx checks ACCEPTANCE_CHECKS.json
```

The context file carries verified facts once. The task brief quotes the ask and names scope, files, non-goals, interfaces to preserve, available and missing tools, checks, measurements, order of work and a coverage-table report. A worker gets the same task boundaries whether it is a subagent or a separate CLI.

Claude Code subagents load the project's instruction hierarchy. A separate CLI or chat window may need those instructions supplied explicitly. Probe what the worker receives and include the missing context.

## Compute, record and verify with your tools

- **Numbers:** use a calculator or execution tool for figures someone will act on. codecalc is an optional companion.
- **Notes:** search before writing, keep the index accurate and use one writer. A notes folder works; reliquary-tc adds search and controlled writes.
- **APIs:** read current official documentation and test the call. Context7 can retrieve the documentation when available.
- **Decisions:** record Did / Why / Serves / Rejected when choosing between approaches. Keep evidence and operational consequences in the record.

Every protocol names the fallback when its optional companion is absent. [Companion setup](companions.md).

## What the installer gives you at this level

- **Rules:** `ORCHESTRATOR.md` and the loading surface for your main agent.
- **Briefs:** `TASK_BRIEF.md`, a context-file template and acceptance-check template.
- **Protocols:** building, context, acceptance checks, decisions, propagation, gap analysis, research, calculation, notes and documentation verification.
- **Optional tools:** setup guides and MCP snippets only for companions you select.

## Add a second model family

When a task would benefit from another model's review or a CLI with different tools, move to [Part 2](part-2-intermediate.md).
