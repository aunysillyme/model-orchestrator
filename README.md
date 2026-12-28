# model-orchestrator

[![npm](https://img.shields.io/npm/v/model-orchestrator.svg)](https://www.npmjs.com/package/model-orchestrator) [![test](https://github.com/aunysillyme/model-orchestrator/actions/workflows/test.yml/badge.svg)](https://github.com/aunysillyme/model-orchestrator/actions/workflows/test.yml) [![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![node >=18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](package.json) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/aunysillyme/model-orchestrator/badge)](https://scorecard.dev/viewer/?uri=github.com/aunysillyme/model-orchestrator)

**Model router for AI coding agents: routes routine work to cheaper models with routing rules, 8 subagents, hooks and a CLI runner.**

## Start with the agent you already use

For **one client (Level 1)**, paste this into your coding agent in the project you want to configure.

> Install model-orchestrator for yourself. Use the models available through my existing subscription and configure yourself to route work appropriately.

For **[several clients (Level 2)](#use-more-than-one-tool)**, name the agent in charge and the helpers it may use. For example, ask Codex in your project.

> Install model-orchestrator Level 2 for this project. Keep Codex in charge and use only Hermes as a helper. Stay within my subscriptions and permissions. Show me each job and the files that will change. Preserve my existing rules. Verify the setup without sending a task.

If `npx model-orchestrator --help` lacks `--coverage`, run `npx model-orchestrator@latest` in place of `npx model-orchestrator`.

**Prefer the terminal?** With Node.js 18+ and npm, run **one** command from your project root. For several tools, jump to [Level 2](#use-more-than-one-tool). Level 1 keeps work inside that tool, even if others are installed.

| Choose your guide | Run this command | What changes |
|---|---|---|
| [Claude Code](docs/part-1-beginner.md#claude-code) | `npx model-orchestrator --level 1 --ais claude-code` | `CLAUDE.md`, eight agents and project hooks |
| [Codex](docs/part-1-beginner.md#codex) | `npx model-orchestrator --level 1 --ais codex` | `AGENTS.md` and eight project agents |
| [Antigravity CLI](docs/part-1-beginner.md#antigravity-cli) | `npx model-orchestrator --level 1 --ais agy` | `GEMINI.md` and eight project agents |
| [Hermes Agent](docs/part-1-beginner.md#hermes-agent) | `npx model-orchestrator --level 1 --ais hermes` | Project instructions for your existing profile |
| [Grok or a chat app](docs/part-1-beginner.md#manual-setup) | Follow the paste-in guide | You load the instructions manually |

At the preview, type `c` to review covered models. Leave choices blank if unsure. Check the proposed files and answer `y` to install or `n` to stop. To preview without writing, append `--dry-run`.

**Check the install.** Run `npx model-orchestrator --verify`. In a fresh session, before opening any file, ask which routing guide the project rule names. Expect `ai-orchestrator/ORCHESTRATOR.md`. On the next approved task, [check the completed worker and the model shown](docs/level-1-verification.md). If you only see the request, the result is still unknown.

| Client | Where to check a completed task |
|---|---|
| Claude Code | Open `/tasks` and check the worker's result and model. |
| Codex | Select the worker in `/subagents`. Check its result and the model in its own `/status`. |
| Antigravity CLI | Open `/agents` and follow `invoke_subagent` to its result. Record the exact worker model only if shown. |
| Hermes Agent | Inspect the completed `delegate_task` result for `route.model`, provider and fallback. Record missing fields as unknown. |

**One model works.** Your agent can keep its current model for every job. To assign specific models, [check what your account includes](docs/part-1-beginner.md#check-coverage) before choosing them. Seeing an option in a picker does not guarantee included usage.

[Agent installation commands](AGENTS.md#use-the-model-router-in-a-project) · [Choose several tools](#use-more-than-one-tool) · [Undo an install](#uninstall)

![Tasks routed to the right model and effort](docs/router-trailer.gif)

## What the model router gives you

A **lane** is one AI tool or model your agent can hand work to. A **tier** describes a model's strength and cost. Use a light model for routine work and stronger reasoning for difficult decisions. Level 2 adds a runner that checks the result of delegated work.

| Part | What you get |
|---|---|
| Routing rules | A decision tree for bulk work, reading, live data, review, verification, planning and builds |
| Subagents and hooks | Named jobs with explicit tools, plus routing reminders inside Claude Code |
| Step-by-step playbooks (protocols) | A build process from acceptance checks through independent review and verified use |
| Task brief and context file | One shared set of facts, plus each worker's scope, permissions and checks |
| Lane runner | Honest exit codes, optional file or JSON checks, requested model and effort recorded per run, verify commands that fail the run (exit 24), and a switch to another installed lane when one hits its quota |
| Routing metrics | Your local routing split and subagent activity |

The package sits **above the request layer**: your agent reads the rules and picks the lane. Request-level proxies and gateways can carry the API calls underneath it. `aunx route` prints a deterministic suggestion for your agent to consider.

**For agents:** [llms.txt](llms.txt) links the reference docs; [AGENTS.md](AGENTS.md) gives headless commands.

## Use more than one tool

**Level 2** lets the agent in your current session coordinate other coding tools. [Choose a preview for your client](docs/part-2-intermediate.md#choose-your-coordinator) or adapt this example from your project root. It gives Hermes the job of extracting a checklist from public text for Codex.

```sh
npx model-orchestrator --yes --level 2 --ais codex,hermes --primary codex --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run
```

1. Put your coordinator first in `--ais` and set `--primary` to its ID. Include only the requested helpers, in the order you prefer for ties. Check `--help` for `--worker`. For older versions, use the [checkout instructions](docs/part-2-intermediate.md#before-you-start).
2. Check each job, provider, model, cost and permission. Review existing instructions and proposed hooks. Remove only `--dry-run` to apply the approved setup. A job assignment launches no worker.
3. Run `npx model-orchestrator --verify --worker hermes`, using your helper's installer ID. In a fresh coordinator session, ask which project rule names `ai-orchestrator/ROUTING.md` before it opens files.
4. Leave the handoff unverified until you authorize a task. [Check the worker's result and actual model](docs/part-2-intermediate.md#check-one-approved-handoff) before counting it as complete. [Refresh or undo](docs/part-2-intermediate.md#refresh-or-undo) from the same project.

## After you install

The interactive installer applies the main agent's project rules and, for Claude Code, merges its hooks. The summary names these changes before the single confirmation; existing files get timestamped backups in `<rules dir>/.backups/`. That directory is gitignored and retained by uninstall, which stores its backups there too. A local health check runs automatically after installation.

- **What's left for you:** follow the remaining sign-in or setup steps printed at the end. Codex sign-in is listed only when its reliable status check cannot confirm it; other CLIs get an "if you have not signed in yet" instruction. A chat-app main agent keeps one paste step. A CLI main agent with no cataloged project rules file (for example, Grok at Level 1) gets a "load the block" instruction instead of a file to copy.
- **Your agent:** start a fresh session in the project. `ai-orchestrator/README.md` (or the README in your chosen `--dir`) explains the installed rules and activation check.
- **Control:** use `--no-apply` or the edit screen to keep activation manual. Headless `--yes` keeps project rules and settings untouched unless you add `--apply-snippets`. Use `--dry` to preview.

Selected companions get project-scoped registration where the host supports it; global configuration remains a printed step. The health check checks CLI presence and sends no prompt. Live checks remain opt-in with `aunx cli-run --doctor --run`. [Installation and upgrades](docs/install.md) cover every flag.

Install the command once to use the shorter forms below:

```bash
npm install -g model-orchestrator
aunx --help
```

`aunx` without a subcommand runs the same installer as `model-orchestrator`. The installer writes its files and the project activation changes shown in the summary. Every companion is opt-in, including with `--yes`; missing tools appear together under **Install these yourself**, with official commands and links.

<!-- set:start -->
## Part of a set

| Repo | What it gives you |
|---|---|
| [agent-personalizer](https://github.com/aunysillyme/agent-personalizer) | AI custom instructions from approved entries: a profile and rules for Claude Code, Codex, Cursor, Gemini CLI and ChatGPT, kept in sync from one source. |
| **model-orchestrator** | Model router for AI coding agents: routes routine work to cheaper models with routing rules, 8 subagents, hooks and a CLI runner |
| [repo-build-skill](https://github.com/aunysillyme/repo-build-skill) | Skill pack that teaches your AI to build, release and launch a GitHub repo: stack pick, README, AGENTS.md, llms.txt, repo SEO and AEO, trusted publishing. |
| [website-build-skill](https://github.com/aunysillyme/website-build-skill) | A skill pack that turns your AI into an expert website builder: current research, design, code, accessibility, speed, SEO and security, alone or as a team. |
| [lean-browser-use](https://github.com/aunysillyme/lean-browser-use) | Cut Claude Code browser use cost 24% to 49% with OpenAI and Gemini keys: checked page answers, safe clicks, fresh runner and token meter. One npx command. |
| [lean-computer-use](https://github.com/aunysillyme/lean-computer-use) | Background Mac computer control for AI agents: desk tools, a fresh runner subagent, retry guards and a transcript token meter, installed with one command |
| [decompose](https://github.com/aunysillyme-dev/aunx-decompose) | Task planner and wave checker for AI coding agents: splits prompts into checkable units and parallel waves, rejecting cycles and overlapping writes |
| [aunx-skills](https://github.com/aunysillyme-dev/aunx-skills) | Ten standalone agent skills for Claude Code, Codex, Cursor and Gemini CLI: full output keeper, number guard, docs fetch ladder, rename sweep and more |
| [stack](https://github.com/aunysillyme-dev/stack) | AI tools list for everything you build with AI: curated stacks of tools, models and workflows as open JSON. Video and design live, more coming. |
| [shared-agent-memory](https://github.com/aunysillyme-dev/shared-agent-memory) | Shared memory for AI coding agents: installs a collector, a local SQLite vector store and one MCP search tool so Claude Code, Codex and Gemini CLI share memory |
<!-- set:end -->

## Model routing and request-level proxies

An HTTP proxy or gateway such as LiteLLM, Portkey, OpenRouter or claude-code-router swaps the model per request underneath the agent. model-orchestrator is an installer that writes routing rules, subagents, hooks and a lane runner above the request layer.

- **Pick a proxy** for request-level model routing and a shared API entry point.
- **Pick model-orchestrator** for task delegation across your agents, model tiers and CLIs.

They compose: your agent follows the installed rules, and a proxy can route its API requests underneath.

## Choose the setup that fits your tools

| Level | Your setup | What it adds |
|---|---|---|
| Beginner | One agent or chat app | Task classification, model tiers, a task brief, acceptance checks and build protocols |
| [Intermediate](#use-more-than-one-tool) | Several AI CLIs | A job for each helper, a runner and checks for each handoff |
| Advanced | An always-on Linux machine | Gateway templates, privacy rules and a scheduled review job |

Read [beginner](docs/part-1-beginner.md), [intermediate](docs/part-2-intermediate.md) or [advanced](docs/part-3-advanced.md).

## Works with the AIs you already pay for

The installer detects your AI tools, shows the proposed setup and asks **Write these files?** with `[Y/n/e]`. Confirm once, or enter `e` to change a setting. With no detected tools, select the AIs you have first. The main agent receives its supported agent set; at level 2 and up, selected CLIs supported by the runner become worker lanes.

| AI | Installer ID | What it is and gives |
|---|---|---|
| Claude Code | `claude-code` | Anthropic's terminal agent; project rules, subagents and routing hooks when main |
| Codex | `codex` | OpenAI's terminal agent; project rules and Level 1 agents, read-only filesystem sandbox for `--audit` |
| Gemini (via Antigravity CLI) | `agy` | Google's terminal agent; project rules and custom agents when main |
| Grok | `grok` | Terminal agent with shared project rules at Level 2 |
| Hermes | `hermes` | Project instructions and delegation through your configured provider |
| Qwen Code | `qwen` | Project rules when main. Check subscription or provider billing for unattended tasks. |
| [OpenCode](https://github.com/anomalyco/opencode) | `opencode` | Opt-in terminal agent for local or hosted models, with project rules when main |
| Ollama | `ollama` | A model runtime that runs on your machine |
| Claude, ChatGPT and Gemini apps | `claude-app`, `chatgpt-app`, `gemini-app` | `PASTE-INTO-YOUR-AGENT.md`: a routing block for your chat app |

Every install includes **Your stack: who does what**: planning, building, independent review, verification, research, bulk work, reading and private work, plus fan-out and long-context roles when supported. One deterministic assignment uses the selected tools' capabilities, billing and selection order. Independent review requires a known different model family; private work requires a local runtime. Unavailable roles are stated explicitly.

Subagent definitions name planning, working or cheap model tiers. Check the installed role settings and the model your client actually uses. A plan name alone never pins a model. `MANIFEST.json` stores the assignment, and `aunx route` reads it even when you keep edited routing documents. [How assignment works](docs/how-it-routes.md).

`npx model-orchestrator --list` prints supported IDs and setup notes. [The catalog](docs/catalog.md) lists installation, sign-in and detection details.

## Lane runner (`aunx cli-run`)

Run from your project. `aunx cli-run` uses the package runner; pass `--dir` to use a project's installed runner. Replace `<lane>` below with a CLI lane from your generated stack table.

```bash
aunx cli-run --doctor
aunx cli-run '<lane>' --brief TASK_BRIEF.md
# Direct form from the installed rules folder:
node bin/cli-run.mjs '<lane>' --brief TASK_BRIEF.md
```

`--doctor --run` sends a small live check through your own vendor sign-ins. Each run records the requested model and effort and a fixed result class in a local log. A missing result returns nonzero. Add `--expect-file` or `--expect-json` when success needs a concrete output contract. Verify commands from a brief's `## Verify commands` section or repeatable `--verify` run after accepted output; a failure exits 24 and keeps the output. After a quota result, `fallbacks.json` guides the runner to the next installed lane in another billing pool and names the lane that ran; `--no-fallback` turns this off. OpenCode stays out of automatic fallback. [Runner reference](bin/README.md).

## Task brief (`aunx brief`) and acceptance checks (`aunx checks`)

```bash
aunx context CONTEXT.md
aunx brief new TASK_BRIEF.md
aunx checks ACCEPTANCE_CHECKS.json
aunx checks run ACCEPTANCE_CHECKS.json
```

Fill the context file with verified facts, quote the user's ask in the brief, and give every requirement a check command. The check runner reports PASS or FAIL and exits 1 when a check fails. Run only check files you trust: their commands execute with your shell's permissions. See [the acceptance-check protocol](templates/common/protocols/acceptance-checks.md).

## Routing suggestions (`aunx route`)

For opt-in independent review, repeatable routing plans and before-and-after tests, see [Coordinate a task and verify the result](docs/coordination.md).

```bash
aunx route "rename this file"
aunx route "design the auth system"
aunx route --class frontier --data private --write
```

The first suggests cheap bulk work; the second suggests planning. Each prints the AI assigned to that role in your installation. Use `--dir PATH` for a custom rules folder; otherwise it reads `./ai-orchestrator/MANIFEST.json`, then `./MANIFEST.json`. With no install, it prints a generic suggestion and an install notice. The classifier uses keywords and points unmatched requests to `ROUTING.md`. It reads JSON and launches no worker.

The class command respects the enabled lanes in your installation and prints the first installed lane eligible for that class, data and read or write access, and names why each earlier candidate was skipped. Classes live in editable `classes.json`; `--json` gives machine output.

## More model choices

For the Level 3 gateway, see [the model and endpoint table](docs/catalog.md#level-3-gateway-models). Try `google-neon` for interactive coding or `openai-astra` for demanding analysis. Each requires its own provider selection. The existing long-context and second-opinion routes keep their models.

For vector retrieval, try `aunx route "generate embeddings for document search"`. Google embedding aliases use the embeddings endpoint. For local text work, two optional Ollama models have manual pull commands in the [Level 3 guide](docs/part-3-advanced.md#optional-local-models).

### Choose a model in OpenCode

```bash
aunx opencode --discover
aunx opencode --discover --prefer-local
opencode models | aunx opencode
```

This shows task suggestions for the IDs in your current list. To see only models with recorded use, [supply a local statistics file](bin/README.md#opencode-model-suggestions). Discovery sends no prompt.

### Delegate to OpenCode

[OpenCode](https://github.com/anomalyco/opencode) is an MIT-licensed coding agent. Select it explicitly at Level 2 or 3. It can use [Ollama](https://docs.ollama.com/integrations/opencode) or hosted providers. Check the endpoint, permissions and cost before dispatch.

```bash
npx model-orchestrator --yes --level 2 --ais codex,opencode --primary codex --no-tools --apply-snippets --dry-run
```

Review the setup before removing `--dry-run` to apply. For an approved task, replace the quoted placeholder with a listed chat model.

```bash
node ./ai-orchestrator/bin/cli-run.mjs opencode --no-fallback --model '<provider>/<model-id>' 'Summarize this public change: tests now run on pull requests.'
```

The runner checks the current listing and uses the chosen ID. You can also [pin the model for this project](bin/README.md#send-a-task-to-opencode). A missing model stops the call. No automatic switch to another lane.

## See where your agent sends work (`aunx route-metrics`)

```bash
aunx route-metrics --summary
aunx route-metrics --summary --since 2026-09-01
```

On Claude Code installs, the routing hook records turns, route markers and subagent activity locally. The summary reports your routing split, valid route-marker coverage, invalid marker count and agent durations. SubagentStop events also record totalTokens, numeric usage counters and model identifiers when the hook payload provides them; the summary totals reported tokens. Older payloads keep those fields absent. Prompt text and the explanation inside a route marker never enter that log. [Measured results and reproduction scripts](proof/README.md) show dated figures with methods and sample sizes. An expired entry is a signal to re-measure; the test suite rejects future-dated or incomplete entries.

## Install a plugin for your client

[Choose a plugin and check that it loaded](docs/plugins.md). Install one in the coordinating client. Other CLIs only need to be available and signed in for the tasks you give them.

| Client | Plugin |
|---|---|
| [Codex](docs/plugins.md#codex), [Antigravity CLI](docs/plugins.md#antigravity-cli), [Hermes](docs/plugins.md#hermes), [Grok Build](docs/plugins.md#grok-build), [Qwen Code](docs/plugins.md#qwen-code) | A portable routing skill and eight role skills. Select `route-work` to look up a project assignment. |
| [OpenCode v2](docs/plugins.md#opencode-v2) | A project plugin that adds routing instructions to Build and Plan. |
| [Claude Code](plugin/README.md) | Routing hooks and eight native subagents. |

## Claude Code plugin

```text
/plugin marketplace add aunysillyme/model-orchestrator
/plugin install model-orchestrator@model-orchestrator
```

The plugin carries read-only routing hooks and the subagents. Generate your project's routing rules with `npx model-orchestrator`. The npm installer also supplies the local metrics hook. On Claude Code installs, every prompt carries the ~1.7 KB route table as context; include that overhead when comparing token use. [Plugin setup](plugin/README.md).

## Skill packs on Agensi

The beginner and intermediate setups are also standalone skill packs on Agensi, a marketplace for agent skills. Each pack is a SKILL.md your AI follows to set itself up, built from the same templates as the installer. No npm needed.

| Pack | What you get |
|---|---|
| [Beginner](https://www.agensi.io/skills/model-router-beginner-right-model-for-every-task) | Routing rules, task briefs and protocols for one main agent |
| [Intermediate](https://www.agensi.io/skills/model-router-intermediate-delegate-across-your-ai-clis) | Adds the CLI runner and lanes file for worker AIs |

`npx model-orchestrator` is free and adds project activation, hooks, health check and uninstall.

## Works well with

These are other authors' projects, maintained in their own repositories. All companions start unselected. Choosing one writes guidance and configuration snippets. With activation enabled, supported project configuration is merged automatically; you install the tool and complete any printed setup steps yourself.

| Project | Author | What it adds |
|---|---|---|
| [codecalc](https://github.com/The-40-Thieves/codecalc) | The-40-Thieves | Local calculation, code execution and logic checks |
| [reliquary-tc](https://github.com/The-40-Thieves/reliquary-tc) | The-40-Thieves | Searchable notes and controlled writes over an Obsidian vault |
| [Context7](https://github.com/upstash/context7) | Upstash | Current, version-specific library documentation |

Use `--tools codecalc,reliquary-tc,context7` to select them. Without a companion, use your available calculator or runtime, a searchable notes folder and official library docs. [Companion setup and upstream support](docs/companions.md).

## Common questions

### What is a model router for coding agents?

A model router helps an AI coding agent match each task to a model tier, effort level and toolset. Run `npx model-orchestrator` to install editable routing rules, subagents and a CLI runner for your setup; your agent makes the routing decision.

### How do I use Claude Code and Codex together?

Preview `npx model-orchestrator --yes --level 2 --ais claude-code,codex --primary claude-code --project . --dir ./ai-orchestrator --no-tools --apply-snippets --dry-run`. Review the rules, hooks and permissions before removing `--dry-run` to apply. [Check the setup](docs/part-2-intermediate.md#verify-without-sending-work) before sending an approved review through `node ./ai-orchestrator/bin/cli-run.mjs codex --audit --no-fallback --brief TASK_BRIEF.md`.

For Codex as the main agent, set `--ais codex,claude-code --primary codex` instead. For an approved review by a different model family, use a connected Claude worker MCP service when the host has one, or `node ./ai-orchestrator/bin/cli-run.mjs claude --no-fallback --brief TASK_BRIEF.md`. The `claude` lane runs in `dontAsk` mode, so calls needing approval are denied. `--audit` stays Codex-only.

### How do I reduce Claude Code token usage?

Install routing rules with `npx model-orchestrator`, so your agent has guidance for sending routine work to cheaper models and keeping reads scoped. Use `aunx route-metrics --summary` to measure where your work goes; savings depend on your tasks and model choices.

### How do I route tasks to cheaper models?

Use `aunx route "rename this file"` for a keyword-based suggestion, then apply your installed `ORCHESTRATOR.md` at level 1, or `ROUTING.md` and `TIERS.md` at level 2 and up, to the actual task. Role selects the job, complexity sets effort, and the consequences of a mistake affect the model and reviewer.

### How does model-orchestrator work with an AI gateway or LLM router?

model-orchestrator coordinates multi-agent work at the task level, while a proxy such as LiteLLM or OpenRouter routes API requests underneath it. `npx model-orchestrator --level 3` includes gateway templates when you want that setup.

### How does an agent install and run model-orchestrator headlessly?

Use the [single-agent commands](AGENTS.md#use-the-model-router-in-a-project) for one tool or the [Level 2 preview](AGENTS.md#coordinate-several-clients) for several. Keep `--apply-snippets` to activate project instructions and remove `--dry-run` after reviewing the plan. Use `--update-docs` on refresh to preserve edited files.

## Uninstall

Run `npx model-orchestrator --uninstall --dir ./ai-orchestrator --project .` (add `--dry` to preview). The installer removes unedited managed files, its recorded activation block and the hook entries it added, preserving surrounding rules and settings. It names edited or manually pasted entries that need your attention; backups stay. [Removal details](docs/install.md#uninstall).

## Read next

- [Install and upgrade](docs/install.md): flags, folders, walkthrough and safe reruns.
- [How routing works](docs/how-it-routes.md): model, effort and independent verification.
- [Guarantees](docs/guarantees.md): executable checks and agent instructions.
- [Proof](proof/README.md): dated measurements and scripts you can rerun.
- [Security review history](docs/security-review-history.md): findings, fixes and regression evidence.

<details>
<summary><strong>Platform support, and every test this suite skips</strong></summary>


Node 18 or newer, with zero runtime dependencies. Works on macOS and Linux; the level 3 box templates assume Ubuntu. Windows: CI runs the suite on `windows-latest` (Node 18, 20, 22, 24), including lane execution end to end through `cli-run` against a fake CLI installed the same way npm installs a real one (a `.cmd` shim). `cli-run` never runs a lane through `cmd.exe`: it resolves the shim to the Node script underneath and spawns Node directly, so a prompt reaching a real lane never passes through a Windows shell. A `.cmd` or `.bat` lane that cannot be resolved that way (an old or hand-edited shim) is refused with exit 13 and a message saying how to fix it, rather than run through `cmd.exe`: a batch file re-reads its arguments after `cmd.exe` has parsed them once, and no escaping fully contains a prompt through both passes. Install, detection, the hooks and `cli-run`'s `taskkill` tree kill are tested on Windows too, including SIGTERM/SIGINT to the wrapper (Windows has no OS-level signals: both terminate it unconditionally, verified there rather than treated the same as POSIX). The Windows skip list covers POSIX behavior, with each skip pinned by `test/prose.test.js`: `statSync().mode`'s executable bit (NTFS has none, so that one assertion is conditional inside a test that otherwise runs everywhere); a lane dying mid-run from a real POSIX signal (a real Windows lane cannot die "by signal"); running `weekly-audit.sh`'s watchdog functions for real under Git Bash's job control, both the end-to-end run and the `bounded()` timeout check (the script itself only ever runs on the Ubuntu box it targets); and a `mkfifo` FIFO at the rules path, the one case that proves `route-gate.mjs` cannot HANG on a non-regular file, since Windows has no `mkfifo` to build one (the guard behind it is covered on every OS by a directory at the same path); and an untracked `mkfifo` FIFO in the repository `cli-run --audit` sizes, the case that proves `--effort auto` never opens a non-regular file (the symlink half of that test runs on every OS). `test/prose.test.js` counts every `skip:` in the suite and requires this list to document each one.

Additional security regressions skip Windows for the worker repair symlink, project-hook symlink and manifest FIFO fixtures and the symlinked-manifest refusal message (symlink privileges and POSIX special files), the fsmonitor helper and runner lanes FIFO fixtures (POSIX executables and special files), the POSIX shell descendant timeout fixture (the argv equivalent still runs on Windows), and five weekly credential, report lifecycle and timeout marker runtime checks (the Ubuntu watchdog requires POSIX process-tree semantics). The rules-file replacement race also needs `mkfifo`. Their configuration and generated syntax remain covered on every platform. The prompt size cap regressions run the oversized-brief refusal on Linux and Windows only (macOS has no single-argument cap, so that brief runs there) and the spawn `E2BIG` fixture on Linux only (it needs a finite `ARG_MAX` to exceed); the cap arithmetic is covered on every platform.

**Privacy.** The installer sends no telemetry and makes no network call of its own once it is running. Two things around that are worth being exact about:

- `npx model-orchestrator` is itself a download: npm fetches this package from the registry before any of it runs. `npm install -g model-orchestrator` once, then run `model-orchestrator`, if you would rather that happen exactly one time.
- Every missing vendor CLI or selected companion is listed under **Install these yourself**, with an official command and link. The installer runs no third-party installs. `--no-install` remains accepted for existing scripts.

`cli-run` calls the vendor CLI you name.


</details>

<details>
<summary><strong>Vendor version compatibility</strong></summary>


**Detection checks whether a binary is present.** Use the compatibility table below to compare vendor versions. `--doctor` reports presence; add `--run` to send a small canary to every enabled worker and check its sign-in and output against the runner's success criteria.

The lane wiring and the output judges were written against these versions, which are the ones this release was exercised on:

<!-- vendor-table:start -->

| Lane | Vendor | Version this release was built against | Where that number is proved |
|---|---|---|---|
| `claude` | Anthropic | 2.1.285 | `test/fixtures/claude-2.1.285-success.json`, a recorded run |
| `codex` | OpenAI | 0.153.4 | `test/fixtures/codex-0.153.4.jsonl`, a recorded run |
| `agy` | Google | 1.1.27 | `test/fixtures/agy-1.1.27.jsonl`, a recorded run |
| `grok` | xAI | 1.0.5 | `test/fixtures/grok-1.0.5.json`, a recorded run |
| `hermes` | Nous Research | 0.20.0 | `test/fixtures/hermes-0.20.0.txt`, a recorded run |
| `qwen` | Alibaba | 0.22.3 | `test/fixtures/qwen-0.22.3-nokey.json`, a recorded run |
| `ollama` | Ollama | 0.40.25 | the pinned image the level 3 box runs, `ollama/ollama:0.40.25@sha256:151985a4d3005beb98698707ed1b55f71b891cf339c8af3e8917e63e52694931` |
| `opencode` | Anomaly | 2.5.1 | `test/fixtures/opencode-2.5.1.jsonl`, a recorded run |

Generated from `src/catalog.js` by `npm run gen:catalog`; `npm test` fails if this table and the catalog disagree. Original vendor fixtures were captured 2026-09-06; [fixture provenance](test/fixtures/README.md) records later captures and remaining gaps.

<!-- vendor-table:end -->

For npm-installed lanes, `builtAgainst` in the catalog supplies both the compatibility table and the install pin. Newer vendor versions may work or may change a flag the generated wiring uses. When a lane starts failing after a vendor upgrade, compare against this table first.

The `claude` lane is checked against recorded Claude Code 2.1.285 runs: a restricted success, a sign-in failure and an expired-session failure.

**The live canary runs on your machine, with your credentials.** That is what `aunx cli-run --doctor --run` (direct form: `node bin/cli-run.mjs --doctor --run`) is: it sends every enabled lane one tiny prompt through your own sign-ins and reports `canary ok` or `canary FAILED rc=` per lane. Choose this optional live check after setup or a vendor upgrade when you want to verify actual responses.

CI runs the full suite against stub lanes on Ubuntu, macOS and Windows, Node 18/20/22, plus a packaged install into a clean consumer. Run the live check locally to verify your own sign-ins, quota and vendor versions.


</details>

## Contributing

Contributions are welcome:

- **New AIs:** add an entry to `src/catalog.js`; prompts, tables, configs and docs use the catalog.
- **Vendor updates:** contribute a lane fixture captured from a newer vendor version and the test that checks it.
- **Docs:** fix an unclear instruction or add a reproducible example.

Pull requests are accepted under the [contributor license agreement](CLA.md); the checkbox in the pull request template records your agreement.

Run `npm test` with your change. Keep templates free of logic and credential values. See [CONTRIBUTING.md](CONTRIBUTING.md), [RELEASING.md](RELEASING.md) and [SECURITY.md](SECURITY.md).

## Credits

- [@shawnwows](https://x.com/shawnwows) reviewed the router and made the case for separating role, complexity and stakes instead of compressing them into one scale, for recording the model and effort a lane was actually asked for, and for verifying findings before they trigger repairs. All three shipped in 0.1.14.
- [@shawnbissell](https://github.com/shawnbissell) added the native Claude Code worker lane (print-mode JSON judge, failure classes, dontAsk permissions) and the connected-MCP preference for Claude workers.

## License

[MIT](LICENSE)
