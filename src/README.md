# src/

| File | Job |
|---|---|
| `level2.js` | Read selected worker pins, compare plans and describe coordinator and worker readiness without starting a worker. |
| `level2-verify.js` | Check Level 2 rules, generated files, roles and runner configuration. Compare a user-supplied worker report with the requested assignment. |
| `bounded-file.js` | shared regular-file reader for manifests and check configuration: no-follow/nonblocking open, identity checks and a fixed byte cap even if a file grows. Unsafe files are refused; callers decide how to handle missing or malformed data. |
| `catalog.js` | the single list of levels and AIs. Add an AI here and the prompts, docs tables, delegation matrix, gateway config and installer all pick it up. Nothing else lists AIs. Package pins, companion advisory metadata and image references also supply the repository's advisory inventory. |
| `markdown.js` | shared table-cell escaping for role tables and generated catalog facts. Preserves existing backslashes before escaping pipes and flattens line breaks. |
| `models.js` | opt-in current Claude model resolution from the official overview, candidate-specific family and price approvals, optional isolated alias probes and bounded offline checks of installed agent definitions. The installer reads validated snapshots without making resolver network requests. |
| `roles.js` | pure role assignment from selected catalog capability facts, billing and selection order. Renders the stack table and manifest roles, and infers the main agent from its supported surfaces. Unknown facts remain unverified; review requires a known different model family and private work requires local execution. |
| `gateway-guide.js` | provider aliases, endpoint guidance and selected local pull commands shared by the catalog and generated VM guide. |
| `opencode.js` | filters supplied or explicitly discovered OpenCode IDs and optional usage statistics. The CLI runner checks the selected ID again before dispatch. |
| `aunx.js` | command dispatch for briefs, context, checks, routing and runner calls. Route suggestions read manifest roles through a capped regular-file JSON reader; symlinks and malformed files are ignored. Route lookup executes no project code. Doctor reads the default project's selected lanes as data only; executing a project's runner requires explicit `--dir`. |
| `detect.js` | PATH lookup for a binary, plus the few places vendor installers drop binaries without touching PATH. No shell-outs. |
| `install.js` | stable public entry point re-exporting the installer API. Existing imports in commands, tests and generators keep their paths. |
| `install/shared.js` | package version, template and runner paths, activation size cap, hashes and table rendering. Paths resolve from the package root. |
| `install/selection.js` | catalog ID resolution for AI, API and companion selections. |
| `install/routing.js` | role-based routing variables, agent enumeration and shared delegation guidance. |
| `install/docs.js` | template variables, stack and installation tables, activation steps and verification instructions shared by the README and terminal. |
| `install/plan.js` | reads templates and plans generated documents, runtime files, subagents and manifest content without writes. |
| `install/paths.js` | quoting, global configuration refusal, canonical root resolution and read-only containment preflight. |
| `install/ownership.js` | generated-file classes, portable relative names and bounded manifest reads. |
| `install/backups.js` | atomic replacement and timestamped backups in the rules folder's gitignored `.backups/` directory. |
| `install/write.js` | transactional writes, ownership preservation, document/runtime upgrades, legacy brief migration and rollback. |
| `node-compat.d.ts` | permissive local Node declarations for the initial offline checkJs boundary; excluded from publication. |
| `apply-snippets.js` | validates the main agent's catalog-supported rules target and Claude Code hook settings before writes, builds a replaceable marked block and merges hook entries. `writeFiles` applies the entries with backups and rollback, and records ownership for uninstall. Interactive activation defaults on; headless `--yes` requires `--apply-snippets`, and `--no-apply` keeps activation manual. |
| `activation-ownership.js` | validates recorded project paths and rules, hook and MCP ownership before upgrades or uninstall. The shared `globalConfigProblem()` check in `install.js` refuses home-level agent configuration targets during installation and uninstall. |
| `apply-companions.js` | plans selected companion registration for the main agent's catalog-supported project MCP config, preserves existing server entries and emits remaining setup steps. Claude Code's `.mcp.json` is the supported automatic target; other hosts keep manual registration guidance. |
| `postinstall.js` | runs the local presence health check and checks sign-in only through reliable catalog-listed status commands. Live canaries and vendor login flows remain explicit user actions. |
| `uninstall.js` | validates manifest ownership and target paths before removing unedited managed files and unchanged applied rules, hooks or MCP entries; preserves user changes and backups. |
| `plugin.js` | the plan for the Claude Code plugin bundle in `plugin/`: `planPluginFiles()` renders the claude-code agents and the two read-only hooks from the same templates `install.js` uses, with plugin render vars (the installer's default rules paths, the setup hint for a project with no rules) instead of per-install ones. Pure; `scripts/gen-plugin.js` writes it and the marketplace listing and `test/plugin.test.js` checks the committed copy. |
| `prompt.js` | line-buffered questions for the interactive path; piped answers are queued, EOF mid-prompt aborts instead of confirming a write. |
| `render.js` | `{{KEY}}` substitution. Throws on an unknown key, so a template typo fails the test suite instead of shipping a literal placeholder. |

The opt-in coordinator lives in `coordination/`. The planner is pure. Only an explicit run dispatches the packaged runner, and only a frozen export influences ranking. See [deterministic routing](../docs/coordination.md).
