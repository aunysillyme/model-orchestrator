# Commands and lane runner

Plain Node executables with zero runtime dependencies.

| File | Command | What it gives you |
|---|---|---|
| `cli.js` | `npx model-orchestrator` | Select a setup and write routing files; print third-party setup commands for you to run |
| `aunx.js` | `aunx` | Run the installer, dispatch the lane runner, scaffold briefs and checks, summarize metrics or suggest a route |
| `cli-run.mjs` | `aunx cli-run` | Call an agent CLI and return nonzero when it produces no accepted result |

## Lane runner (`aunx cli-run`)

```bash
aunx cli-run --doctor
aunx cli-run codex --brief TASK_BRIEF.md --effort high
# Direct equivalents from the installed rules folder:
node bin/cli-run.mjs --doctor
node bin/cli-run.mjs codex --brief TASK_BRIEF.md --effort high
```

`aunx` uses the packaged runner by default. Pass `--dir PATH` to use that project's own installed runner under `PATH/bin/`; `aunx` then prints the runner path it is using on stderr. When `--dir` names a folder with no runner, the packaged copy runs instead. Arguments and exit status pass through. `--doctor --run` performs live checks using your own vendor sign-ins and quota.

| Exit | Meaning |
|---|---|
| 0 | Accepted result |
| 2 | Invalid usage |
| 10 | Empty result or unmet output contract |
| 11 | No output |
| 12 | Timeout |
| 13 | Unavailable tool |
| 14 | Authentication failure |
| 15 | Quota exhausted |
| 16 | Request rejected, including a prompt too large for the command line |
| 17 | Required tool action refused |
| 18 | Run cut short |
| 24 | A verify command failed after the lane returned output; that output stays on stdout |
| 130 / 143 | Interrupted by a signal on POSIX |

OpenCode takes the prompt on standard input. Other lanes receive one command-line argument. When it passes the platform cap (Linux: 128 KiB in one argument; Windows: 32,767 characters of command line), or spawning fails with `E2BIG`, the runner exits 16 with reason `prompt_too_large` and does not start the lane. Save a large brief to a file and pass a short prompt that names its path; `--brief` pastes the file into the command line, so it has the same cap.

The local log records requested model and effort, their source, fixed result classes and the vendor exit code. Its existing schema is preserved. It stores no prompt text or provider-supplied failure text. A verify run adds `verify`, `verify_log` and a bounded redacted `verify_output`. A quota walk adds `hops` (lane, reason, exit). Those fields are omitted when the feature did not run. Verify command output also goes to `~/.ai-orchestrator/cli-run-verify.log`.

`--verify CMD` repeats. `--verify-timeout SECS` bounds each command (default 600). A brief's verify section ends at the next heading or bold field, including inline fields. Verify processes are cleaned up on normal exit, timeout and catchable interruption; POSIX interruptions exit 130 or 143. Output is redacted before retaining a bounded tail.

OpenCode never participates in quota fallback. For other lanes, after exit 15, `fallbacks.json` in the rules folder names the next lane in a different billing pool. Agensi packs use `rules/fallbacks.json`; `CLI_RUN_FALLBACKS` selects an explicit file. `--no-fallback` and `CLI_RUN_NO_FALLBACK=1` disable that walk. Audit runs keep exit 15 without hopping, preserving Codex's read-only sandbox and effort floor. A missing file leaves the quota result unchanged. Each attempt writes one record, including its fallback skips when a walk runs. `aunx route --class frontier|fast|swarm` resolves one installed eligible lane from `classes.json`.

The regression tests for verify process cleanup on POSIX in `test/runner-audit-regressions.test.js` skip Windows: normal exit with a background sleep, SIGINT and SIGTERM require POSIX shell jobs and process-group signals. The two skip markers cover these three cases; `test/prose.test.js` requires this explanation. Stream-close output, redaction, routing and log-schema regressions run on every platform.

`cli-run.mjs` exports its output judges so `test/judges.test.js` can prove each rejects the failure shapes it exists to catch. Tests use fixture output and stub CLIs.

## OpenCode model suggestions

Use `--discover` to ask your installed [OpenCode v2](https://opencode.ai/docs/cli/commands/) for its current list. The helper runs `opencode models --standalone` once and ignores standard input. Without `--discover`, it reads one `provider/model` ID per line from a pipe and launches no vendor command.

```bash
aunx opencode --discover
aunx opencode --discover --prefer-local
aunx opencode --discover --provider opencode --free-label --json
opencode models | aunx opencode
```

Each filter works with either input. When combined, all must match.

- `--prefer-local` shows only listed `ollama/` candidates. It excludes IDs containing `cloud`, `hosted` or `remote`, ignoring case. No hosted fallback is added. Check that the server and model run locally before sharing private data.
- `--provider ID` matches the exact, case-sensitive provider before the first slash. Nested model names stay intact.
- `--free-label` matches names ending in `-free` or `:free`, ignoring case. Check the provider's current rates and allowance before use. A label cannot establish the price.
- `--used FILE` keeps exact provider and model matches with at least one recorded step, regardless of variant. A step can include a failed call.

To use `--used`, save statistics outside your repository in a private file. This shell example creates a temporary directory.

```bash
stats_dir=$(mktemp -d) &&
  opencode stats --all --models --limit 1000 --json > "$stats_dir/usage.json" &&
  opencode models | aunx opencode --used "$stats_dir/usage.json" --json
```

Delete the temporary file when finished. The listing and statistics must each be UTF-8 and at most 1 MiB. The statistics must be a regular file.

Results preserve listing order and remove duplicates. An empty intersection returns an empty list and exit 0. Invalid input, failed discovery or an unreadable export exits 2. Check the listing and the export separately if a model is missing.

Choose manually in OpenCode with `/models`. This helper sends no prompt and never changes your selection. Role hints come from names alone. Confirm capabilities, provider terms and the actual model family independently before using a model for review. The `non-chat` and `unknown` labels leave the decision open.

## Send a task to OpenCode

Choose OpenCode explicitly during a Level 2 or 3 install. Use the exact provider and model ID from the current list in the same project. To run one task after checking the provider's terms and price, replace the placeholder below.

```bash
aunx cli-run opencode --model '<provider>/<model-id>' --brief TASK_BRIEF.md
```

A per-call `--model` wins over `defaults.opencode.model` in `bin/lanes.json`. Without either, the runner exits 2. Omit `--effort`, `--provider`, `--safe-mode` and `--audit`. A pin is a plain provider/model ID, with nested names supported. Do not append a variant.

Before forwarding the prompt, the runner checks `opencode models --standalone` for an exact match. A failed listing or missing model exits 13. Discovery has a 30-second limit within the overall call timeout. The runner sends the prompt over stdin to `opencode run --standalone --format json` with the selected model and a fixed title, then checks the final step for non-empty text and a normal stop. Tool output and unfinished steps cannot satisfy the answer contract.

The CLI uses your existing configuration, tools and permissions. It may store the archived session locally. The runner does not pass `--auto`, sign you in, or authorize a fallback. Check your own provider, plugins, secondary models, session sharing and agent settings before sending data. A local-looking ID alone cannot establish private execution. Use `--doctor` for a passive check. The optional `--doctor --run` reports a problem and skips OpenCode when there is no pin.

## Acceptance-check runner (`aunx checks run`)

Scaffold with `aunx checks ACCEPTANCE_CHECKS.json`, then fill each command and its expected property. `aunx checks run ACCEPTANCE_CHECKS.json` executes the commands and reports PASS or FAIL. Any failure exits 1. These are shell commands with your permissions: run only a reviewed check file. Gate a later action by running it only after exit 0.

## Briefs, context and metrics

`aunx brief` prints the template; `aunx brief new TASK_BRIEF.md` writes a new file. `aunx context CONTEXT.md` scaffolds shared facts. `aunx route-metrics --summary` reports local routing activity. `aunx route "design the auth system"` prints an explained keyword-based suggestion and launches no worker.

## Operation and verification

- **What and why:** one command exposes the installer and the tools an agent uses to prepare, route and verify work.
- **Trigger:** a user or agent invokes a command explicitly. The wrapper registers no background service.
- **Invocation chain:** npm bin link -> `bin/aunx.js` -> `src/aunx.js` -> the selected Node entry point or local scaffold/check handler.
- **Dependencies:** Node as declared in `package.json`; a vendor CLI and its sign-in only when calling that vendor. Scaffolds and route suggestions work without companions.
- **Reads:** package templates, an explicitly selected check file, the project's installed runner, and the existing metrics log for summaries.
- **Writes:** scaffold files use exclusive creation. Check commands can write whatever their reviewed code requests. The delegated runner and metrics hook retain their documented local logs.
- **Closed loop:** callers inspect the exit code and the check report. Nothing watches the wrapper as a service; the repository test workflow watches committed changes. Gate a later action on exit 0 when using acceptance checks.
- **Failure modes:** invalid arguments or check format return 2, failed checks return 1, and dispatched Node commands retain their exit codes. An existing scaffold path is preserved. Without `--dir` the packaged runner always runs; `--doctor` reads `./ai-orchestrator/bin/lanes.json` when present as data only. With `--dir`, a missing project runner falls back to the packaged copy.
- **Run and verify:** `node bin/aunx.js --help`, `node bin/aunx.js route "rename this file"`, and `node --test test/aunx.test.js`. For a real vendor, use the doctor command above with your own authorization and quota.
- **Source of truth:** `src/aunx.js`, the templates it loads, and the dispatch and exit-code tests in `test/aunx.test.js`.
