# Install a routing plugin

Choose the client you work in. Install only its plugin. The coordinator can send a scoped task to another signed-in CLI without installing a second copy of the plugin there.

## Ask your agent to install it

Open your project in the client that should coordinate work. Paste this request. For a new Level 2 setup, add the names of the other clients it may use.

```text
Install the model-orchestrator plugin for yourself using
https://github.com/aunysillyme/model-orchestrator/blob/main/docs/plugins.md
Check your version and inspect this project's existing router first.
Preserve the current coordinator, assignments, permissions and subscription limits.
Show me what will change. Leave trust decisions and new hooks to me.
If this is a new setup, use only this client unless I name others.
Tell me if this client needs a different setup or a restart.
Verify what loaded and explain who would review a change, using the project rules.
Do not send a test task. Show me how to undo the install.
```

If you have no project rules yet, follow [the project setup steps](#connect-the-project-and-check-the-route) after installing the plugin. The guided single-client setup covers Claude Code, Codex, Antigravity CLI and Hermes.

## Choose your client

| Client | What loads | How to use it |
|---|---|---|
| [Claude Code](../plugin/README.md) | Two read-only hooks and eight native subagents | Open the project and check the routing reminder on your next prompt. |
| [Codex](#codex) | Nine skills from the repo marketplace | Select `route-work` in the skills picker. |
| [Antigravity CLI](#antigravity-cli) | Nine skills from a local plugin | Select `route-work` in a new session. |
| [Hermes](#hermes) | Nine namespaced skills, initially disabled | Enable the plugin and load `model-orchestrator:route-work`. |
| [Grok Build](#grok-build) | Nine skills from a trusted plugin folder | Inspect the plugin inventory, then select `route-work`. |
| [Qwen Code](#qwen-code) | Nine skills in a workspace extension | Select `route-work` from the extension's skills. |
| [OpenCode v2](#opencode-v2) | A context hook with eight role descriptions | Start a new Build or Plan session in the project. |

The [portable package](../plugins/model-orchestrator) uses [Agent Plugins 1.0](https://agent-plugins.org/). It contains Markdown instructions, a manifest and a license. The [OpenCode plugin](../plugins/opencode/index.js) adds a fixed routing reminder. Neither starts a background service, launches workers, changes billing or grants permissions. Native skills use the permissions and model of the client that loads them. Review the project before trusting its instructions.

## Get the files

For local installation, use a reviewed checkout of this repository. If you already have one, start there. Otherwise run these commands from a separate tools folder.

```sh
git clone https://github.com/aunysillyme/model-orchestrator.git
cd model-orchestrator
```

The commands below use the checkout as their working directory except where they explicitly switch to the target project. Do not clone the router into your application. You can also extract the [portable package](../plugins/model-orchestrator) from a reviewed source archive.

## Codex

With a Codex CLI that offers `codex plugin add`, register the repository and install the plugin. Use `codex plugin marketplace add .` instead of the first line if you are testing a local checkout.

```sh
codex plugin marketplace add aunysillyme/model-orchestrator
codex plugin add model-orchestrator@model-orchestrator
codex plugin list --marketplace model-orchestrator --json
```

Check that the plugin is installed and enabled. Start a new session and open `/skills`. If your organization restricts plugins, leave its controls intact. To remove this plugin run `codex plugin remove model-orchestrator@model-orchestrator`. Remove the marketplace only if you added it for this purpose and no longer need it. [Codex packaging and marketplaces](https://developers.openai.com/plugins/build/plugins)

## Antigravity CLI

Use a CLI with Agent Plugins 1.0 support. The vendor documents this starting with 1.5.9. Check the reported component counts before installing.

```sh
agy plugin validate ./plugins/model-orchestrator --strict --json
agy plugin install ./plugins/model-orchestrator
agy plugin list --json
```

Expect nine skills. If disabled, use `agy plugin enable model-orchestrator` after review. Start a fresh session. Remove with `agy plugin uninstall model-orchestrator`. [Plugin commands](https://antigravity.google/docs/plugins/?tab=cli) and [portable packages](https://antigravity.google/docs/build-plugins/)

## Hermes

The first command validates the local files. The second installs the portable subfolder from GitHub. Check the source and revision carefully. If installing a specific reviewed revision, add `--ref` with its full commit ID.

```sh
hermes plugins validate ./plugins/model-orchestrator
hermes plugins install 'aunysillyme/model-orchestrator#plugins/model-orchestrator' --no-enable
hermes plugins list --user --json
```

Use `hermes plugins enable model-orchestrator` if that is the key listed. Otherwise use the exact displayed key. In a new session have the agent use `skills_list` and `skill_view` to inspect `model-orchestrator:route-work`. If a skill is missing, check the installed version and name conflicts. To undo, run `hermes plugins disable model-orchestrator` and `hermes plugins remove model-orchestrator` with that same key. [Portable plugins](https://hermesagent.com/docs/developer-guide/plugins) and [subdirectory support](https://github.com/NousResearch/hermes-agent/blob/v1.0.8/hermes_cli/plugins_cmd.py#L303-L337)

## Grok Build

Validate the manifest. Review the skill files before accepting the trust decision in the second command.

```sh
grok plugin validate ./plugins/model-orchestrator
grok plugin install ./plugins/model-orchestrator --trust
grok plugin details model-orchestrator
```

If needed, use `grok plugin enable model-orchestrator`. Start a new session and check that the skills are visible. To undo, run `grok plugin uninstall model-orchestrator`. [Grok plugin manual](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/09-plugins.md)

## Qwen Code

Set an absolute path to the plugin, then change to the project where you want it enabled. Replace the example project path.

```sh
plugin_dir="$PWD/plugins/model-orchestrator"
cd /path/to/your/project
qwen extensions install "$plugin_dir" --scope project --local-only
qwen extensions list
```

Review Qwen's prompt. The workspace selection is stored on this host. Check for `AgentPlugins`, workspace enablement and all nine skills. Restart and open `/skills`. To undo, run `qwen extensions uninstall model-orchestrator` after checking whether other workspaces use it. [Qwen extensions](https://qwenlm.github.io/qwen-code-docs/en/users/extension/introduction/)

## OpenCode v2

Copy the single file into the project. This POSIX shell example refuses to overwrite an existing plugin. Replace the example path.

```sh
project=/path/to/your/project
test -d "$project" &&
  mkdir -p "$project/.opencode/plugins/model-orchestrator" &&
  cp -n ./plugins/opencode/index.js "$project/.opencode/plugins/model-orchestrator/index.js"
```

Compare the installed file with the source before loading it. Restart the project and try the check below in Build or Plan mode. This plugin contributes instructions on each model request in those two modes. It skips other agents and never reads the filesystem itself. For removal, compare the files again and remove only the copy you installed. Restart the session. [OpenCode plugin discovery](https://opencode.ai/docs/plugins/) and [server hooks](https://opencode.ai/docs/build/plugins/server/)

## Connect the project and check the route

A plugin supplies reusable instructions. The project controls the allowed clients and role assignments. If you already have a router, check its current `ai-orchestrator/MANIFEST.json` first. Preserve its primary, model choices and custom paths.

1. In the target project, use the [single-client guide](part-1-beginner.md) for one supported Level 1 client or the [multi-client guide](part-2-intermediate.md) for Level 2. The installer writes project files. It does not run the plugin manager.
2. For a new two-client setup, the example below previews Codex coordinating Claude Code. Replace both the ordered list and the primary for your setup. Use `agy` for Antigravity CLI and `claude-code` for Claude Code. Review every planned file. Remove only `--dry-run` to apply. This example leaves project rule activation manual. Check that existing instructions do not assign a different coordinator.
3. Check the resulting rules before sending a task. With a portable plugin, explicitly select `route-work`. With OpenCode, start Build or Plan. In an authorized session ask, “Using the project manifest, who would review a change, and why? Do not launch a worker or edit files.” Compare the answer with `roles.review` and `primary`. A missing reviewer should be reported as unavailable.
4. Inspect the eight individual role skills if using the portable plugin. Each `mo-` skill guides the current session through one role. Only use `mo-builder` on an approved brief. The other role skills also remain subject to the client's permissions. A role name alone never proves model selection or a successful delegation.
5. For real handoffs, check the [project runner](../bin/README.md) and the destination's account first. Keep one coordinator and one hop. Confirm the returned evidence. Never send a live test merely to install the plugin.

```sh
npx model-orchestrator@1.4.1 --yes --level 2 --ais codex,claude-code --primary codex --project . --dir ./ai-orchestrator --no-tools --no-apply --dry-run
```

Refresh a local copy by reviewing the new files and reinstalling through the same manager. To remove project rules separately, review the [uninstall procedure](install.md). Uninstalling a plugin leaves those files in place.

Chat-only selections use manual instructions. Ollama is a model runtime, so install the plugin in its host client when available.
