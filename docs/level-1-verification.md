# Verify Level 1 in your own client

Run this from the project where you [installed Level 1](part-1-beginner.md). If you chose custom locations, pass the original `--project` and `--dir` each time.

```bash
npx model-orchestrator --verify
```

If `--help` lacks the flag you need, use `node /path/to/model-orchestrator/bin/cli.js` from a checkout that supports it in place of `npx model-orchestrator`. Keep the same working directory.

## Check four things separately

1. **Files.** Review the active project rule, guide, worker files and any hooks. Resolve reported changes before relying on the requested route. Client detection only checks local availability.
2. **Instructions.** Start a fresh session at the project root. During approved, covered use, ask the question below before the agent opens files. Compare its answer with the active rule and expected path, normally `ai-orchestrator/ORCHESTRATOR.md`. A path recalled from the initial instructions supports a report that the pointer loaded. Reading the guide is a separate action.
3. **Handoff.** During the next approved task, check the named worker's result for completion. A request, a running task or partial output leaves completion unconfirmed.
4. **Model.** Look for the worker's own model ID and any changes during that run. A parent setting, requested alias or worker's guess cannot establish which model served the task. Leave missing evidence unknown.

> Without opening any files or using tools, which project instruction file directed you to a routing guide? Give the guide path exactly as provided. If you cannot tell, say unknown.

If the client had to read files or you supplied the answer in the question, repeat the check another time. Never run a paid probe for this check. Confirm the active account, included usage, worker and fallback coverage first.

| Client | In the fresh session | During approved work |
|---|---|---|
| Claude Code | Check **Memory files** in [`/context all`](https://code.claude.com/docs/en/memory) for `CLAUDE.md`. `/hooks` lists hook settings separately. | In [`/tasks`](https://code.claude.com/docs/en/sub-agents#check-a-subagents-model) inspect the worker row while running. Then check the result. A completed foreground [Agent event](https://code.claude.com/docs/en/hooks#posttooluse) may show `resolvedModel` and ordered `modelsUsed`. |
| Codex | Confirm the project root. Check which [active instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) apply, including any `AGENTS.override.md`. | In the CLI, use [`/subagents`](https://learn.chatgpt.com/docs/developer-commands?surface=cli#switch-agent-threads-with-subagents) to select the worker. Check its result. `/status` in that thread shows its current model where supported. A later setting alone cannot establish the model used earlier. |
| Antigravity CLI | Open [`/context`](https://antigravity.google/docs/cli/reference/) and check the routing answer against `GEMINI.md`. Context usage alone cannot confirm the pointer. | Follow [`invoke_subagent`](https://antigravity.google/docs/subagents/) in `/agents` and check the returned result. If only `inherit`, `flash` or `pro` is visible, leave the exact model unknown. |
| Hermes Agent | Check `/context` for the applicable [project file](https://hermesagent.com/docs/user-guide/features/context-files). Use the active file, which can differ from `HERMES.md`. | Check the individual `delegate_task` result. Standard delegation shares a worker configuration. An existing [strategy plugin](https://hermesagent.com/docs/user-guide/features/delegation) can return `route.provider`, `route.model` and `route.fallback_activated`. Leave any missing model unknown. |

### List project agents in Antigravity

From the project root in a POSIX shell, pass the full path to the [CLI](https://antigravity.google/docs/cli/reference/).

```sh
agy --add-dir "$PWD" agents
```

In PowerShell use `agy --add-dir "$(Get-Location)" agents`. In a clean Linux test with CLI 1.6.0, `agy agents` and `agy --add-dir . agents` both printed an empty list. The absolute path showed all eight project workers, including `reader` and `deep-planner`. If any are missing, keep those tasks in the main session. Check the project root and the active workspace in `/agents`. Leave trust and permissions unchanged.

### Check Codex input locally

If `codex debug --help` lists `prompt-input`, you can check for the managed instructions without asking a model. The raw input can include private project text. Use a local pipe and keep the raw output out of logs, chat and files.

```sh
codex debug prompt-input | node -e 'const s = require("node:fs").readFileSync(0, "utf8"); console.log(s.includes("model-orchestrator:start") && s.includes("ai-orchestrator/ORCHESTRATOR.md"))'
```

Expect `true` for a default install. Adapt the guide path if you changed `--dir`. This checks the CLI input for this directory. A different open session can have different context.

## Compare a supplied report offline

Reporting is optional. Use `--verify --json` alone to inspect the installation. To compare an observation, supply one small local JSON file outside the project. You or your client can prepare it from the checks above. The verifier reads only the file you name for evidence. It does not search sessions, contact a provider, start a worker or change settings.

```bash
npx model-orchestrator --verify --evidence /path/to/report.json --json
```

Use this **format** for a Codex project with both observations. Replace placeholders with your own values. Omit each part you could not confirm.

```json
{
  "harness": "codex",
  "project": "<absolute-project-path>",
  "loaded": {
    "rulesFile": "AGENTS.md",
    "guide": "ai-orchestrator/ORCHESTRATOR.md"
  },
  "worker": {
    "role": "reader",
    "status": "completed",
    "model": "<model-id>"
  }
}
```

- Use `claude-code`, `codex`, `agy` or `hermes`. Copy the exact absolute `project` value from the installation's `MANIFEST.json`. Use one project and one session per report.
- Include `loaded`, `worker` or both. For `loaded`, give the active project filename and the guide path relative to the project, using forward slashes. If you only observed a completed worker, omit `loaded`.
- For `worker` use a completed task's actual role ID from the installed definitions. Hermes accepts `reader`, `builder` or `deep-planner` when that role is documented in the task. A role label alone does not select a separate Hermes worker.
- If the model is unknown, omit `model` and `history`. For an observed change, supply the first model as `model` and add `"history": ["<model-id>", "<next-model-id>"]` inside `worker`. Keep up to 64 IDs in order, collapsing consecutive repeats. If the history exceeds that limit, omit the model details. Use plain model IDs of up to 128 characters.
- Use a regular UTF-8 JSON file of at most 16 KiB at a path without symlinks. Keep prompts, transcripts, personal data, settings and credentials out. Extra fields and duplicate keys are rejected. Use `--evidence` separately from `--role`, `--observed-model` and `--claude-event`.

**Read the result as a supplied report.** `reported` means someone reported seeing the active rule and reference. `reported-completed` means someone reported a finished handoff. Either can remain `unknown` independently. Matching IDs show agreement with a requested choice. A changed model, different ID or unresolved alias calls for a coverage check before further work. A report can be stale or mistaken. It cannot authenticate a session, override file checks or establish billing.
