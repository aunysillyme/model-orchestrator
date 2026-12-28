# Coordinate a task and verify the result

Use this branch from a checkout with Node 18 or later. Ordinary route suggestions and cli-run keep their previous behavior. No vendor calls happen during preview. Run the offline comparison first if you only want to test the branch.

## Compare with the original branch

From the repository root, create a detached copy of the original revision once. The baseline option imports the classifier from that checkout, so use a trusted revision.

```sh
git worktree add --detach ../before e8c115b656ee4ae9065a7c324921fd32c9f559a6
node proof/scripts/compare.js --baseline ../before > plans.json
node proof/scripts/compare.js --baseline ../before > repeat.json
node -e "require('node:assert/strict').deepEqual(require('./plans.json'),require('./repeat.json'))"
node --test test/compare.test.js test/coordination.test.js
```

The default report compares five strategies on identical inputs. It shows the strongest tier, cheapest tier, original rules, new planner and new planner with escalation. It counts changed first choices. Every case is a generated, single-turn JSON exercise. Ten templates cover editing, reading, debugging, features, review, planning, tests, docs, workflows and risky changes. Twenty variations per template exercise the grader. Every fifth variation is held out. These cases do not establish real repository quality or cost savings. The CLI integration tests exercise verification and cross-client handoffs separately using fake workers.

Use `--suite development` or `--suite held-out` to split the cases. Use `--suite original` for the six existing proof tasks. Repeated trials rotate the execution order. Without `--baseline`, the old arm uses this checkout's unmodified suggestRoute function.

**Optional paid test.** Preview the maximum call count before adding `--live`. This runs Claude CLI with tools disabled in fresh temporary directories, using the same prompts in all arms. It requires access to all three Claude tier aliases. The local grader checks each answer and retries a failed answer only in the escalation arm. An operational CLI failure stops the comparison. Save the report separately from published proof figures.

```sh
node proof/scripts/compare.js --baseline ../before --suite original --limit 6 --trials 2
node proof/scripts/compare.js --baseline ../before --suite original --limit 6 --trials 2 --live > comparison.json
```

Compare final and first passes, regressions relative to the original rules, tasks requiring attention, elapsed milliseconds, tokens, escalations and reported USD per pass. Totals include failed calls. Missing price data makes the cost comparison unknown. Provider state, aliases and outputs can change across trials. Repeat on real tasks with identical working trees and independently maintained tests before drawing conclusions about a deployment.

## Prepare a team policy

Install Level 2 with the clients you intend to use. Copy [the example policy](coordination.example.json) to a file you review and version with your team. Replace all example model IDs, family names, effort, tool permissions, billing pools, estimated token counts and microdollar estimates with approved values. Do not store credentials. One dollar equals one million microdollars.

```sh
node bin/aunx.js route --explain --policy policy.json --write --session demo "Fix a typo in the README"
node bin/aunx.js optimize --subscriptions --policy policy.json --write "Fix a typo in the README"
```

Review the ordered attempts, reviewers, reasons for exclusions and planId. The default data class is private. Use `--data public` only for public work. Add `--write` for changes. Configure the actual client permissions separately. The policy intersects the installed classes.json eligibility lists and enabled lanes in bin/lanes.json. Use `--dir` for a different Level 2 directory. Default pins must agree with policy entries. A worker must be installed and have a matching role. Unknown tasks need an explicit unknown role. The coordinator runs the packaged runner.

- Supply scope with `--files 5 --tools files,tests --depth 1`. The role comes from the existing classifier. Large changes, concurrency issues and production work can raise the minimum tier. A retry always increases the tier.
- Use `--context-file facts.txt` for up to 8192 bytes of verified context shared with each worker and reviewer. Use `--context N` for additional estimated tokens. `--current ID --cached N` discounts reusable context for the same worker in the estimate. A CLI dispatch is a new call. These hints do not restore a vendor session or guarantee cache hits.
- The session name groups budgets for this working directory. A pool limits the number of calls for the session, including reviewers. Pool capacities and subscription coverage are user supplied. The subscription filter permits local and subscription workers and excludes metered ones. Estimates govern admission. They cannot cap a provider's actual invoice.
- A policy can require independent review with a different model and declared family. Check the family labels yourself. The reviewer receives the task and up to 4000 characters of the result. A review instruction cannot enforce read-only access. Configure the review client accordingly.
- For a saved third-party recommendation, use `--advice FILE`. Supported JSON shapes include a Not Diamond providers array with provider and model, an OpenRouter model string in the model field, or a custom worker ID in the worker field. Match one approved worker. No remote router receives the task. Existing client proxies still run underneath and can change the actual model.
- History never changes ranking automatically. Export a snapshot and add `--adaptive --snapshot frozen.json` to both preview and run. A matching policy and at least five checked outcomes per role, difficulty and worker enable observed failure frequency and mean duration. The score order appears in each plan. Policy order resolves ties. The current session ledger always applies to budgets.

## Run a checked job

Use an isolated checkout with trusted commands. Replace the example check with one that proves your task. A check has your shell permissions. Use the same task and routing flags as the preview. Pass its planId to reject a changed plan. Add `--retry-safe` to both commands only when running the job again is safe. Edits persist between attempts. The coordinator never rolls them back.

```sh
node bin/aunx.js coordinate --policy policy.json --write --session demo --require-plan PLAN_ID --verify "npm test" "Fix a typo in the README"
```

Repeat `--verify` for several checks. Add `--expect-file PATH` for a changed nonempty file, `--expect-json` for parseable JSON or `--expect-answer FILE` for exact JSON object equality. Keep trusted expected answers outside worker write access. A required reviewer must return only an approved boolean set to true in a JSON object. Checks run again after reviewer output. Only completed, checked output goes to standard output. Failure exits include 13 for no eligible worker and 24 for a failed check, answer mismatch or review veto. Empty results, failed checks and quota failures may escalate when enabled. Quota retries require a different pool. Authentication failures, refusals and interruptions stop the job.

## Inspect local outcomes

```sh
node bin/aunx.js learn --summary
node bin/aunx.js learn --recommend
node bin/aunx.js learn --export > frozen.json
node bin/aunx.js dashboard > report.html
```

Open report.html locally. The new ledger under ~/.ai-orchestrator uses a hash of the working directory. It records each task ID, worker, requested model, effort, budget estimates, timing, status and available Claude usage. Unknown observations stay null. The ledger omits prompts, commands and answers. Existing runner and verification logs remain separate. Exported metadata may still be sensitive.

The ledger has a 16 MiB limit. An exclusive lock serializes runs. After a crash, confirm the PID in the matching .lock file is no longer running before removing that lock. Pending calls still consume budget. Export before using `aunx learn --reset --yes`, which clears this directory's outcomes and session accounting.
