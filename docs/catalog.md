# Catalog

Generated from `src/catalog.js`. Do not hand-edit; `npm run gen:catalog` rewrites it. Protocols shipped at every level: 10 (counted from `templates/common/protocols/`).

## Levels

| Level | Name | Tagline | Gives |
|---|---|---|---|
| 1 | Beginner | one LLM or agent, routed well | tiers, task classification, every protocol, one agent set up to follow them |
| 2 | Intermediate | several LLMs and agents, called through their CLIs | everything in Beginner plus cli-run, a delegation matrix and multi-engine research triage |
| 3 | Advanced | everything above, plus templates for your always-on Linux machine | everything in Intermediate plus a gateway config, a scheduled review job, dispatch guidance and configurable privacy gates |

## AIs

### `claude-code` · Claude Code (Anthropic)

- **Kind:** agent-cli · **Billing:** subscription · **Level:** 1+
- **What it is:** Anthropic's terminal coding agent; its subagents load the project rules file
- **Install:** `npm install -g @anthropic-ai/claude-code@2.1.285`
- **Sign in:** run `claude` once and sign in with your Anthropic account
- **Reads rules from:** `CLAUDE.md` · subagents in `.claude/agents/`
- **cli-run lane:** yes
- **Plans:**
  - Claude Pro (base headroom, checked 2026-12-14; tier models: unverified): https://claude.com/pricing
  - Claude Max (high headroom, checked 2026-12-14; tier models: unverified): https://claude.com/pricing
  - Claude Ultra (max headroom, checked 2026-12-14; tier models: unverified): https://claude.com/pricing
  - Claude Max 5x (legacy) (high headroom, checked 2026-09-12; tier models: unverified): https://claude.com/pricing
  - Claude Max 20x (legacy) (max headroom, checked 2026-09-12; tier models: unverified): https://claude.com/pricing
- **Built against:** 2.1.285 (the same number the npm pin uses)

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | Anthropic |
| `kind` | agent-cli |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | yes |
| `runsLocally` | no |
| `fanOut` | unverified |
| `contextWindow` | unverified |
| `loadsProjectRules` | yes |
| `agentDefinitions` | .claude/agents |

### `codex` · Codex CLI (OpenAI, ChatGPT plan)

- **Kind:** agent-cli · **Billing:** subscription · **Level:** 1+
- **What it is:** OpenAI's terminal coding agent on a ChatGPT plan; `--audit` runs it in a read-only filesystem sandbox
- **Install:** `npm install -g @openai/codex@0.153.4`
- **Sign in:** `codex login` (add `--device-auth` on a machine with no browser)
- **Reads rules from:** `AGENTS.md`
- **Level 1 workers:** `.codex/agents/`
- **cli-run lane:** yes
- **Plans:**
  - ChatGPT Plus (base headroom, checked 2026-12-14; tier models: unverified): https://learn.chatgpt.com/docs/pricing
  - ChatGPT Pro ($100/month) (high headroom, checked 2026-12-14; tier models: unverified): https://learn.chatgpt.com/docs/pricing
  - ChatGPT Pro ($200/month) (high headroom, checked 2026-12-14; tier models: unverified): https://learn.chatgpt.com/docs/pricing
  - ChatGPT Pro ($500/month) (max headroom, checked 2026-12-14; tier models: unverified): https://learn.chatgpt.com/docs/pricing
  - ChatGPT Pro 5x (legacy) (high headroom, checked 2026-09-12; tier models: unverified): https://learn.chatgpt.com/codex/pricing.md
  - ChatGPT Pro 20x (legacy) (max headroom, checked 2026-09-12; tier models: unverified): https://learn.chatgpt.com/codex/pricing.md
- **Built against:** 0.153.4 (the same number the npm pin uses)

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | OpenAI |
| `kind` | agent-cli |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | yes |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `agy` · Antigravity CLI `agy` (Google AI plan)

- **Kind:** agent-cli · **Billing:** subscription · **Level:** 1+
- **What it is:** Google's Antigravity terminal agent; one subagent call starts several children. fanOut: UNVERIFIED against a vendor doc; inherited from the 0.1.x catalog.
- **Install:** vendor script (read it first): `https://antigravity.google/cli/install.sh`
- **Sign in:** run `agy`; the first run opens a device-code sign-in with your Google account
- **Reads rules from:** `GEMINI.md` · subagents in `.agents/agents/`
- **cli-run lane:** yes
- **Plans:**
  - Google AI Pro (base headroom, checked 2026-12-14; tier models: unverified): https://gemini.google/subscriptions/
  - Google AI Ultra 5x (high headroom, checked 2026-12-14; tier models: unverified): https://gemini.google/subscriptions/
  - Google AI Ultra 20x (max headroom, checked 2026-12-14; tier models: unverified): https://gemini.google/subscriptions/
- **Built against:** 1.1.27
- **Note:** Google retired Code Assist for individuals (including consumer sign-in), though enterprise and API-key access to Gemini CLI (`gemini`) continue. model-orchestrator supports `agy` for Google AI plans; do not install `gemini` for this stack.

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | Google |
| `kind` | agent-cli |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | yes (UNVERIFIED against a vendor doc; inherited from the 0.1.x catalog.) |
| `contextWindow` | unverified |
| `loadsProjectRules` | unverified |
| `agentDefinitions` | .agents/agents |

### `grok` · Grok Build CLI (xAI)

- **Kind:** agent-cli · **Billing:** subscription · **Level:** 1+
- **What it is:** xAI's terminal agent with X and web search tools. Usage depends on your plan. Third-party models are billed separately. liveWeb: UNVERIFIED against a vendor doc; inherited from the 0.1.x catalog.
- **Install:** vendor script (read it first): `https://x.ai/cli/install.sh`
- **Sign in:** `grok login` (add `--device-auth` on a headless machine)
- **cli-run lane:** yes
- **Plans:**
  - Grok Free (base headroom, checked 2026-12-14; tier models: unverified): https://grok.com/pricing
  - Grok Plus (base headroom, checked 2026-12-14; tier models: unverified): https://grok.com/pricing
  - Grok Premium (high headroom, checked 2026-12-14; tier models: unverified): https://grok.com/pricing
  - Grok Super (high headroom, checked 2026-12-14; tier models: unverified): https://grok.com/pricing
  - Grok Ultra (max headroom, checked 2026-12-14; tier models: unverified): https://grok.com/pricing
  - SuperGrok (legacy) (base headroom, checked 2026-09-12; tier models: unverified): https://x.ai/news/grok-build-cli
  - SuperGrok Plus (legacy) (high headroom, checked 2026-09-12; tier models: unverified): https://x.ai/pricing
  - X Premium Plus (legacy) (base headroom, checked 2026-09-12; tier models: unverified): https://x.ai/news/grok-build-cli
- **Built against:** 1.0.5

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | xAI |
| `kind` | agent-cli |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | yes (UNVERIFIED against a vendor doc; inherited from the 0.1.x catalog.) |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `hermes` · Hermes Agent (Nous Research)

- **Kind:** agent-cli · **Billing:** provider-dependent · **Level:** 1+
- **What it is:** A terminal agent that chains providers. Check the inference rate for each provider and fallback before dispatch.
- **Install:** https://github.com/NousResearch/hermes-agent
- **Sign in:** `hermes auth add <provider>` per provider; its own fallback chain handles outages
- **Level 1 rules:** existing project context or `HERMES.md`
- **cli-run lane:** yes
- **Built against:** 0.20.0

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | unverified |
| `kind` | agent-cli |
| `billing` | provider-dependent |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `qwen` · Qwen Code CLI (Alibaba, Node.js 22+)

- **Kind:** agent-cli · **Billing:** pay-per-token · **Level:** 2+
- **What it is:** A provider-agnostic terminal agent; you supply the API key, so its rate is your provider's rate
- **Install:** `npm install -g @qwen-code/qwen-code@0.22.3`
- **Sign in:** run `qwen` and use `/auth` to configure your provider
- **Reads rules from:** `QWEN.md`
- **cli-run lane:** yes
- **Built against:** 0.22.3 (the same number the npm pin uses)
- **Note:** Its own success flags lie on API failures. cli-run checks the two honest signals for you.

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | unverified |
| `kind` | agent-cli |
| `billing` | pay-per-token |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `ollama` · Ollama (local models)

- **Kind:** local-runtime · **Billing:** local · **Level:** 2+
- **What it is:** A local model runtime; work sent here stays on the machine
- **Install:** https://ollama.com/download (or `brew install ollama`)
- **Sign in:** none
- **Built against:** 0.40.22

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | unverified |
| `kind` | local-runtime |
| `billing` | local |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | no |
| `writesFiles` | no |
| `readOnlyMode` | no |
| `liveWeb` | no |
| `runsLocally` | yes |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `claude-app` · Claude app or claude.ai (chat only, no CLI)

- **Kind:** chat · **Billing:** subscription · **Level:** 1+
- **What it is:** A chat app; it reads pasted instructions, not files
- **Install:** https://claude.ai
- **Sign in:** sign in

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | Anthropic |
| `kind` | chat |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | no |
| `cliRun` | no |
| `writesFiles` | no |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `chatgpt-app` · ChatGPT (chat only, no CLI)

- **Kind:** chat · **Billing:** subscription · **Level:** 1+
- **What it is:** A chat app; it reads pasted instructions, not files
- **Install:** https://chatgpt.com
- **Sign in:** sign in

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | OpenAI |
| `kind` | chat |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | no |
| `cliRun` | no |
| `writesFiles` | no |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `gemini-app` · Gemini app (chat only, no CLI)

- **Kind:** chat · **Billing:** subscription · **Level:** 1+
- **What it is:** A chat app; it reads pasted instructions, not files
- **Install:** https://gemini.google.com
- **Sign in:** sign in

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | Google |
| `kind` | chat |
| `billing` | subscription |
| `pricing` | unverified |
| `headless` | no |
| `cliRun` | no |
| `writesFiles` | no |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | no |
| `fanOut` | no |
| `contextWindow` | unverified |
| `loadsProjectRules` | no |
| `agentDefinitions` | unverified |

### `opencode` · OpenCode

- **Kind:** agent-cli · **Billing:** provider-dependent · **Level:** 2+
- **What it is:** Opt-in coding agent. Choose a provider/model explicitly for cli-run. Check permissions and provider costs before dispatch.
- **Install:** https://github.com/anomalyco/opencode/releases/tag/v2.5.1
- **Sign in:** open `opencode` in the project, use `/connect` if needed and check `/models`
- **Reads rules from:** `AGENTS.md`
- **cli-run lane:** yes
- **Built against:** 2.5.1

**Capability facts.** An unverified value needs a current capability check before use. Role assignments come from the selected stack, using these facts.

| Fact | Value |
|---|---|
| `modelFamily` | unverified |
| `kind` | agent-cli |
| `billing` | provider-dependent |
| `pricing` | unverified |
| `headless` | yes |
| `cliRun` | yes |
| `writesFiles` | yes |
| `readOnlyMode` | no |
| `liveWeb` | unverified |
| `runsLocally` | unverified |
| `fanOut` | unverified |
| `contextWindow` | unverified |
| `loadsProjectRules` | unverified |
| `agentDefinitions` | unverified |

## Companion tools

Model-orchestrator project activation merges supported MCP entries for selected companions when activation is enabled. The vendor command auto-registration field below describes what the listed vendor command does when you run it yourself. Global client configuration remains manual.

### `codecalc` · codecalc (calculator, code runner, logic checker for your agent)

- **Repo:** https://github.com/The-40-Thieves/codecalc
- **Gives:** exact arithmetic, code execution in 31 languages, SMT logic checks, complexity and equivalence proofs; offline, no key, no telemetry
- **Install:** `uvx 'codecalc[full]==0.5.0' setup --write` (needs uv (https://docs.astral.sh/uv/) and Python 3.10+)
- **Vendor command auto-registration:** Claude Code, Claude Desktop, Cursor, VS Code, Zed; snippets for the rest are written to `mcp/`
- **Default:** not selected

### `reliquary-tc` · reliquary-tc (governed memory: an agent-ready MCP server over an Obsidian vault)

- **Repo:** https://github.com/The-40-Thieves/reliquary-tc
- **Gives:** durable memory and record for your agents: hybrid retrieval (BM25 + dense + link graph), backlinks, compare-and-swap writes with a confirmation gate, folder ACLs, a poison scan on inferred writes; 163 tools, local by default
- **Install:** `npm install -g reliquary-tc@1.34.0 && reliquary-tc /path/to/your/vault` (needs an Obsidian vault folder (the Obsidian app itself is only needed for live plugin bridges); Node 24+ or Bun 1.1+ (stricter than this installer); Ollama with `nomic-embed-text` for local embeddings, or a cloud embeddings key; the Local REST API plugin only for bridge tools)
- **Vendor command auto-registration:** Cursor, VS Code; snippets for the rest are written to `mcp/`
- **Default:** not selected

### `context7` · Context7 (Upstash: version-aware docs for the libraries your agent calls)

- **Repo:** https://github.com/upstash/context7
- **Gives:** up-to-date, version-specific documentation and code examples for libraries, SDKs, APIs and CLIs, pulled into the prompt; tells the agent what the code is SUPPOSED to do. Paired with codecalc, which runs the code and proves what it actually does: docs never stand as proof, and where they disagree the run wins
- **Install:** `npx -y @upstash/context7-mcp@4.1.1` (needs Node.js 20.18.1+ for the pinned local server. A free CONTEXT7_API_KEY is optional for higher rate limits.)
- **Vendor command auto-registration:** none; use project activation or merge the supplied snippets in `mcp/` using the tool guide
- **Default:** not selected


## Level 3 gateway models

Choose the provider with `--apis` or select Ollama in `--ais`. The setup uses only the providers you select. Consult each linked source for live rates and availability.

| Alias | Model and source | Endpoint | Use |
| --- | --- | --- | --- |
| `local-small` | [`ollama/llama3.2:3b`](https://ollama.com/library/llama3.2:3b) | `/v1/chat/completions` | Default local model for short summaries. |
| `local-tiny` | [`ollama/gemma3:1b`](https://ollama.com/library/gemma3:1b) | `/v1/chat/completions` | Simple local text labels. Pull manually first. |
| `local-compact` | [`ollama/gemma4:e2b`](https://ollama.com/library/gemma4:e2b) | `/v1/chat/completions` | Local document questions. Pull manually first. |
| `standard` | [`anthropic/claude-sonnet-5-5`](https://platform.claude.com/docs/en/models/sonnet-5-5/overview) | `/v1/chat/completions` | Routine code changes and reviews. |
| `deep` | [`anthropic/claude-opus-5-5`](https://platform.claude.com/docs/en/models/opus-5-5/overview) | `/v1/chat/completions` | Architecture decisions and complex refactors. |
| `second-opinion` | [`openai/gpt-6.2-sol`](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | `/v1/responses` | Cross-check a design or code review. |
| `openai-vision` | [`openai/gpt-6.1-terra`](https://developers.openai.com/api/docs/models/gpt-6.1-terra) | `/v1/responses` | Inspect screenshots and reason about UI issues. |
| `openai-fast` | [`openai/gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna) | `/v1/chat/completions` | Classify or extract short text at volume. |
| `openai-astra` | [`openai/gpt-6.3-astra`](https://developers.openai.com/api/docs/models/gpt-6.3-astra) | `/v1/responses` | Difficult reasoning and coding. Check pricing separately when gateway rates are missing. |
| `long-context` | [`gemini/gemini-4-carbon`](https://aistudio.google.com/docs/models/gemini-4-carbon) | `/v1/chat/completions` | Verify details across large documents or codebases. |
| `google-fast` | [`gemini/gemini-3.8-flash`](https://aistudio.google.com/docs/models/gemini-3.8-flash) | `/v1/chat/completions` | Quick multimodal summaries and extraction. |
| `google-neon` | [`gemini/gemini-4-neon`](https://aistudio.google.com/docs/models/gemini-4-neon) | `/v1/chat/completions` | Interactive coding and debugging across files. |
| `google-embed` | [`gemini/gemini-embedding-2`](https://aistudio.google.com/docs/models/gemini-embedding-2) | `/v1/embeddings` | Index text for retrieval. Use the native API for multimodal inputs. |
| `google-embed-text` | [`gemini/gemini-embedding-001`](https://aistudio.google.com/docs/models/gemini-embedding-001) | `/v1/embeddings` | Search text indexes built with this same model and dimension. |
| `live-fast` | [`xai/grok-4.3`](https://docs.grok.com/developers/models/grok-4.3) | `/v1/chat/completions` | Quick lookups. Enable a search tool for current facts. |
| `bulk-cheap` | [`openrouter/qwen/qwen3.7-flash`](https://openrouter.ai/qwen/qwen3.7-flash) | `/v1/chat/completions` | Batch labeling and extraction through OpenRouter. |

Setup pulls only `local-small`. To use another local model, run the matching command from the Compose folder.

`local-tiny` → `docker compose exec ollama ollama pull gemma3:1b`

`local-compact` → `docker compose exec ollama ollama pull gemma4:e2b`

Use embedding aliases only for vectors. Keep one model and dimension per index. Re-embed all documents when either changes.

Use Responses for tool calls on Astra, Sol and Terra. Choose Astra explicitly and check rates before sending long inputs.

- Anthropic API · checked 2026-12-14 · review by 2027-01-13
- OpenAI API · checked 2026-12-14 · review by 2027-01-13
- Google Gemini API · checked 2026-12-14 · review by 2026-12-31
  - Standard google-fast input and output rates double on January 1, 2027. Review your budget before then. [See pricing](https://aistudio.google.com/docs/pricing#gemini-3.8-flash)
- xAI API · checked 2026-12-14 · review by 2027-01-13
- OpenRouter (many cheap models, one key) · checked 2026-12-14 · review by 2027-01-13
- Ollama (local models) · checked 2026-12-14 · review by 2027-01-13
