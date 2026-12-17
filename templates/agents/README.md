# templates/agents/

Loading surfaces for the main agent. The installer writes exactly one of these, based on `--primary`:

| Primary | Written | Why |
|---|---|---|
| `claude-code` | `.claude/agents/*.md` + `CLAUDE.snippet.md` | Claude Code loads project-level subagents from that folder |
| `agy` | `.agents/agents/*.md` + `GEMINI.snippet.md` | Antigravity custom agents live there |
| `codex` | `AGENTS.snippet.md` or override snippet | Level 1 also installs eight `.codex/agents/*.toml` workers |
| `qwen` | `QWEN.snippet.md` | project rules |
| `hermes` | Level 1 project instruction snippet | keep the configured worker, provider and fallbacks |
| `grok` | manual instructions | rules travel with the prompt or the task brief |
| a chat app | `PASTE-INTO-YOUR-AGENT.md` | no files to load; paste into custom instructions |

`snippets/` are rendered with the chosen agent's name and rules file. Nothing here is appended to a file the user already has. `snippets/route-gate.mjs`, `snippets/subagent-context.mjs`, `snippets/route-metrics.mjs`, and `snippets/settings.hooks.snippet.json` are claude-code only: three hooks and the settings block that wires them, installed to `.claude/hooks/` and next to `CLAUDE.snippet.md`.

`claude-code/` and `agy/` both ship the same agent set: one per tier, plus `finding-verifier`, `done-verifier` and `reader`. Add an agent to one folder and its README, and the other.
