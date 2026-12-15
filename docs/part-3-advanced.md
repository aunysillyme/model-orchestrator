# Part 3 · Advanced: templates for your always-on Linux machine

Level 3 gives configuration and setup scripts for a Linux machine you provision. The box owns the schedule; your laptop stays the interactive driver.

## 1. Keep provider keys in the gateway

One OpenAI-compatible gateway (LiteLLM) fronts your selected pay-per-token providers. Inject provider keys into the gateway and have jobs use its authenticated endpoint. Keep the gateway's access key in your secrets manager and supply it to authorized jobs. The supplied Compose ports bind to loopback; keep any private-network access within your authorized boundary.

Subscription CLIs keep their own sign-in state and use the access and quota included in your plan.

## 1b. Configure subscription access and API access separately

Choose metered API providers with `--apis` or the level 3 edit menu, separately from the CLIs you use. A Claude Code plan gives you `claude`; it does not give you an Anthropic API key. API-backed gateway lanes and their variable names in `vm/ENVIRONMENT.md` come from the selected API providers. Selecting Ollama adds the local alias separately. Level 3 always needs an explicit level choice.

## 2. Bind to aliases and configure job policies

Run `npx model-orchestrator --list` for model IDs, provider sources, review dates and announced rate changes. Selected providers and the optional local runtime get gateway aliases such as `bulk-cheap`, `standard`, `deep` and `local-small`. Update an alias's configured model when changing providers or models. The `live-fast` alias selects a model. Enable the appropriate search tool on the request for current information. Verify live access, rates and context limits with the selected provider before scheduling work. Treat missing gateway pricing as unknown.

After a provider change, check the preview for retained edits to `vm/gateway.config.yaml` and `vm/docker-compose.yml`. Reconcile the aliases with the variables passed by Compose before restarting services.

For jobs you add, configure an eligible lane, token limits, spending limits and any escalation policy. Define the checks that justify a retry or a stronger model and the authorization each step needs.

The supplied weekly audit uses the assigned review lane, falling back to the assigned bulk lane when review is unavailable. The installed stack table explains which capabilities and billing facts chose it. Each run calls that fixed lane through `cli-run` with a timeout. Its behavior is a single report request to that selected lane; token caps and escalation require your own job configuration. A bulk-lane fallback does not establish independent review.

### Choosing a model

The [catalog](catalog.md#level-3-gateway-models) maps each alias to its provider ID and endpoint. Your generated `vm/ENVIRONMENT.md` lists the selected subset. Compare it with the actual YAML if you kept edits during an upgrade.

- With `--apis google`, choose `google-neon` for interactive debugging and `long-context` for extended checks across documents. See [Google’s comparison](https://aistudio.google.com/docs/choosing-a-model).
- With `--apis openai`, keep `second-opinion` for routine cross-checks. Use `openai-astra` explicitly for difficult analysis or coding. [Astra’s standard short-context input and output rates](https://developers.openai.com/api/docs/pricing) are four times those of Sol. Over 272,000 input tokens, long-context rates apply to the whole request. Treat missing or zero gateway rates as unknown. Use [Responses for tool calls](https://developers.openai.com/api/docs/guides/deployment-checklist) on Astra, Sol and Terra.

### Vector search

Run `aunx route "generate embeddings for document search"` for a suggestion. With Google selected, use `/v1/embeddings` and an explicit alias. A vector represents an input for comparison. Store the results in your index, retrieve matching documents for each query, then supply those documents to a generation model if you want an answer.

| Alias | When to choose it | Input |
|---|---|---|
| `google-embed` | New retrieval index | Up to 8,192 tokens per input. Use Google's native API for supported images, audio, PDFs or video. |
| `google-embed-text` | Existing text-only index on the older model | Up to 2,048 tokens per input. |

Example request body for a text query against an index made with the same model and default dimensions:

```json
{"model":"google-embed","input":["task: search result | query: which documents describe the release process?"]}
```

For that model, format indexed text as `title: {title} | text: {content}`. Follow [Google’s retrieval and migration guidance](https://aistudio.google.com/docs/embeddings) for other tasks. Re-embed the full index before changing model or dimension. Keep private inputs on a local backend unless you have permission to send them to Google. The installer leaves existing vector stores and schedules alone.

### Optional local models

Selecting Ollama keeps the `local-small` setup check. For short labels and extracting a field, try `local-tiny`. Try `local-compact` for short document questions. Use the [manual pull command](catalog.md#level-3-gateway-models) for the alias from your installation’s `vm/` directory. Each download needs additional disk space. Use a sample with a known answer and reject empty or malformed output before scaling up. For strict JSON, request a structured response and validate it.

## 3. Dispatch on the box

Use `vm/box-CLAUDE.md` as the starting policy for your main agent:

1. When the task is obvious, use the routing table or `aunx route` suggestion, then verify tools and scope.
2. When judgment is needed, apply `ROUTING.md` and `DELEGATION_MATRIX.md` and record the choice with a reason.
3. When a cheaper eligible lane can satisfy the acceptance checks, select it. When checks fail, diagnose and choose an authorized fallback.
4. When an unattended action exceeds the existing authorization, preserve the result and request approval through your configured channel.
5. When recording shared state, keep one writer and have other workers propose updates.

## 4. The weekly gap analysis becomes a job

The timer runs a script that collects gateway alias IDs, the user timer listing and version strings for CLIs found on its `PATH`. It passes those observations, `DELEGATION_MATRIX.md` and the gap-analysis protocol to the fixed CLI lane. The lane drafts a report comparing the supplied observations with the intended configuration and names what it could not assess. Failed probes are marked `UNVERIFIED`.

Successful output replaces the dated report; a failed run preserves the previous report and keeps partial output separately. Nothing watches the weekly job until you configure a notifier and record it in `vm/jobs/README.md`.

## 5. What runs where

| Surface | Role |
|---|---|
| the orchestrator CLI | interactive driver over SSH; dispatch brain for jobs |
| `cli-run` lanes | supported agent CLIs, headless, using their vendor sign-ins |
| the gateway | selected pay-per-token providers behind one endpoint |
| a local runtime | the privacy lane |
| user-level systemd timers | the schedule |

Review `vm/setup-vm.sh` before running it: that separately invoked deployment script installs system dependencies, including a keyring, and selected npm vendor CLIs. Complete vendor sign-ins inside `tmux` and inject the names in `vm/ENVIRONMENT.md`. Then, from `vm/`, run `bash setup-vm.sh --start-services`. It starts Compose; when Ollama is selected, it pulls the configured model inside that service and verifies a completion through `local-small`.

Before enabling the timer, check `command -v node` and the selected CLI on the box. The service supplies `Environment="PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"`; add their actual absolute directories there when needed. The script resolves `node` and vendor CLIs through that `PATH`. systemd does not expand `$PATH`, `$HOME` or `~` in this setting. Follow `vm/jobs/README.md` to configure the unit and verify a manual run.

## 6. Set spending and privacy boundaries

- Configure spending and token limits before scheduling a compute job. Include a check that stops for approval when a job would exceed its approved budget.
- Choose local or hosted execution from capacity, privacy and the approved budget.
- Fill in `vm/PRIVACY_GATES.md`: classify the data and name the allowed and barred lanes. Confidential data needs explicitly approved processors or a local runtime; personal data needs explicitly authorized processing with the required privacy boundary. Keep protected data out of unapproved bulk lanes.
- Nothing binds to `0.0.0.0`.
- A secret is never printed, never in argv, never in a file in the repo.

## 7. Every self-running thing gets one document

What and why · trigger · invocation chain · dependencies · reads · writes · **the closed loop (what watches it)** · failure modes · run-and-verify by hand · source of truth. A cold reader must be able to run it, verify it ran, and know who to tell when it breaks, from that one file. An unverified section says UNVERIFIED, never nothing.

## 8. codecalc on the box

If selected and separately installed, codecalc runs as a stdio MCP server next to the orchestrator CLI: offline, no key, nothing to bind. For jobs that need arithmetic, configure calculation through codecalc or an available calculator or runtime and supply the inputs to verify. The weekly audit collects the observations listed above and asks its selected lane to compare them with the delegation matrix. See [codecalc](https://github.com/The-40-Thieves/codecalc).

## 9. reliquary-tc on the box

If selected, use stdio next to the orchestrator, or the upstream Docker service against a bind-mounted vault. Without it, use a searchable notes folder with one writer. For local embeddings, configure the box’s Ollama endpoint and confirm which model the index uses. Cloud embedding requests send their input to the chosen provider. HTTP transport stays off unless every caller is on the private mesh and auth is on.

## 10. Context7 on the box

If selected, Context7 retrieves documentation over the network, including when its MCP server runs locally. Keep private source and secrets out of query text. Without it, read current official docs or upstream source. Then test the API shape with your local runtime before release.

## What the installer gives you at this level

Everything from Parts 1 and 2, plus `vm/README.md` · `vm/setup-vm.sh` · `vm/docker-compose.yml` · `vm/gateway.config.yaml` (aliases for each selected provider, keys by name only) · `vm/ENVIRONMENT.md` · `vm/box-CLAUDE.md` · `vm/PRIVACY_GATES.md` · `vm/jobs/` (a weekly audit timer + service, and an index that names what watches each job).
