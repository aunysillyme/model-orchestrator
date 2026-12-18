# Set up Level 1 in Hermes Agent

Ask Hermes in the project you want to configure.

> Install model-orchestrator for yourself in this project. Use only models my subscription covers. Keep my profile and providers unchanged. Show me what you can verify without sending a test prompt.

The ordinary setup needs no plugin. If your active profile already has named model routes, the [optional map](#use-existing-named-routes) gives Hermes an exact option for each covered tier. Both paths write project guidance. Neither changes your account, launches a worker or installs a plugin.

## 1. Check the active session

1. Confirm the project root and current Hermes profile. Where supported, inspect `/context`, `/tools` and the `/model` picker without saving a new default. Check whether `delegate_task` is available. A listed model can still cost extra. [Hermes CLI](https://hermesagent.com/docs/user-guide/cli) · [Choosing models](https://hermesagent.com/docs/user-guide/configuring-models)
2. Confirm the provider for the current model, worker and any fallback. Check `hermes fallback list` locally and review any separate delegation and option fallbacks. Check the provider account for coverage, remaining quota and any paid speed setting. If a destination could cost extra, keep that task in the current session. [Provider billing](https://hermesagent.com/docs/integrations/providers) · [Fallbacks](https://hermesagent.com/docs/user-guide/features/fallback-providers)
3. Identify which project instructions load. Hermes prefers the nearest `.hermes.md` or `HERMES.md`, then the directory chain of `AGENTS.override.md` or `AGENTS.md`, then `CLAUDE.md` and Cursor rules. A new higher-priority file can hide existing instructions. Review the project target in the preview. If needed use `--no-apply` in place of `--apply-snippets` and load the generated block manually in the active instructions. [Context discovery](https://hermesagent.com/docs/user-guide/features/context-files)

## 2. Preview the setup

From the project root, check `npx model-orchestrator --help` for `--verify` and, for named routes, `--hermes-map`. If a flag is missing, use a release that supports it or replace `npx model-orchestrator` with `node /path/to/model-orchestrator/bin/cli.js` from a current checkout.

### Use the existing shared worker

The built-in default backend uses one shared worker configuration. Without an override a child normally inherits the parent model. The default backend has no per-task model argument. Use the confirmed worker for suitable routine work and keep planning and coding in the main session. [Default delegation](https://hermesagent.com/docs/user-guide/features/delegation)

```sh
npx model-orchestrator --yes --level 1 --ais hermes --apply-snippets --dry-run
```

If you confirmed the existing shared worker, you can add `--included` followed by its exact model ID. This records advice. It cannot change the worker. If you use profile routes or cannot confirm the active backend, leave the worker unassigned and stay inline. Continue to [apply and verify](#3-apply-and-verify).

### Use existing named routes

Use this path only with Hermes 0.22.5 or newer and the [official Advanced Delegation plugin](https://github.com/NousResearch/hermes-official-plugins/blob/main/advanced-delegation/README.md) already enabled in the current profile.

1. Check `hermes --version` and `hermes delegation config --show` privately. Confirm `model_map` is active and the session exposes an `option` field on each `delegate_task` task. Check the model ID, provider, effort, speed and fallback chain behind each option. Existing sessions can keep old choices after profile changes.
2. Create a small JSON file outside the repository. Copy only the exact option names as `alias` and the corresponding model IDs as `model`. Assign each route to one tier. Never pass the original profile, a saved preset, raw command output or credentials. Choose only names and IDs suitable for the project's instructions and manifest.
3. The example below uses fictional names. Replace them with your verified values. Keep just the rows you need. One row works.

```json
{
  "harness": "hermes",
  "backend": "model_map",
  "routes": [
    { "tier": "fast", "alias": "scan", "model": "brief-v1" },
    { "tier": "standard", "alias": "build", "model": "vendor/code" },
    { "tier": "deep", "alias": "think", "model": "vendor/org/large" }
  ]
}
```

Use a regular UTF-8 file up to 8 KiB with no symlinks in its path. Supply one to three rows, each with a distinct tier and alias. Aliases accept up to 64 characters. Model IDs accept up to 128 characters and one to three slash-separated components. Each name or component starts with an ASCII letter or digit and uses only letters, digits, periods, underscores and hyphens. Avoid consecutive periods and the reserved aliases `constructor` and `prototype`. Use exact IDs instead of automatic selection or inheritance markers. Credential-like strings are refused. Preserve provider prefixes exactly. If a route cannot be represented, leave it out.

Use the actual file location and only model IDs you confirmed as included. For example, if the first two routes are included and the third costs extra, preview this selection.

```sh
npx model-orchestrator --yes --level 1 --ais hermes --apply-snippets \
  --hermes-map ../hermes-routes.json --included brief-v1,vendor/code \
  --metered vendor/org/large --dry-run
```

The map alone grants no coverage. In this example, the generated instructions tell Hermes to set `tasks[].option` to `scan` for routine work and `build` for coding. Deep planning stays inline. If a route is missing, outdated or unconfirmed, keep that task inline. Omitting the option during delegation could activate a different default.

## 3. Apply and verify

1. Check that the preview lists only Hermes, the correct project file and the intended assignments. Repeat your command without `--dry-run` to apply the reviewed setup. Run `npx model-orchestrator --verify --json` to check the files.
2. Start a fresh session in that project. Check `/context` where available. Ask Hermes to name the routing file it loaded and explain the route for sorting, coding and planning without invoking a worker. Check any named options against the current task schema.
3. For an already authorized task with confirmed coverage, inspect the completed result. For named routes compare the returned route label, provider, model, effort and speed against the selected option. Check `route.refused` and `fallback_activated`. A dispatch handle alone does not prove completion. Report missing evidence as unknown and investigate differences before another call. [How Hermes reports routes](https://hermesagent.com/docs/user-guide/features/delegation)
4. If you have a reported reader model ID, use [the verification command](install.md#verify-level-1) to compare it with the requested model. An ID match alone cannot establish the provider, route, billing or completion.

## Refresh or undo

After a profile, model, preset or plan change, repeat the checks, rebuild the small map and preview with current coverage flags and `--update-docs`. Review any preserved edits. Start a fresh session after applying.

To undo the project setup, preview `npx model-orchestrator --uninstall --project . --dir ./ai-orchestrator --dry-run`. Use the original paths if customized. Remove `--dry-run` after review. The separate map file, manually copied instructions and Hermes profile remain yours to manage.
