# 01: Spike — Verify agy headless run assumptions

Status: ready
Blocked by: None (can start immediately)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Empirically verify every unconfirmed Antigravity CLI (`agy`) assumption listed in `.scratch/software-factory-v0/spec.md` (`## Further Notes`) on this local host runner before any orchestrator code depends on it. Record concrete, reproducible findings (exact flags, model IDs, exit codes, hook behavior, sandbox config, and error/quota signatures) directly in `.scratch/software-factory-v0/spec.md`.

Context from the spec:
- An implement **run** executes a **task** headlessly via `agy` in a fresh isolated worktree on this runner, with no interactive human input and no GitHub token in the agent's environment.
- The **orchestrator** (`factory`) triggers each run, monitors it via local logs/live status (the **observability platform**), and applies hard **brakes** (timeouts, quota detection, and `check` verification).
- Unlike an interactive **session**, a headless run must exit cleanly on completion, timeout, or failure.

## Code & files touched

- `.scratch/software-factory-v0/spec.md` — record verified CLI flags, model identifiers, hook vs. stdout-capture findings, sandbox/allowlist settings, and quota/failure signatures under `## Further Notes` (or a dedicated verified-findings subsection).
- `.agents/skills/implement/SKILL.md` — create a workspace override **only** if the spike proves the global `implement` skill fails to invoke its `tdd` or `code-review` sub-skills under `agy`.
- `.scratch/software-factory-v0/issues/01-spike-agy-headless-assumptions.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] Tested headless `agy` invocation flags, exit codes, and stdout/stderr streaming format; exact command shape recorded in `.scratch/software-factory-v0/spec.md`.
- [ ] Verified whether workspace hooks fire during headless `agy` runs and whether an env var (e.g., `FACTORY_RUN_ID`) can gate them; if hooks do not fire headlessly, documented the exact stdout/stream capture fallback for `factory/.logs/`.
- [ ] Verified whether `/implement` invokes its `tdd` and `code-review` sub-skills under `agy`; documented any workaround or created a minimal workspace override in `.agents/skills/implement/SKILL.md` only if needed.
- [ ] Verified exact CLI model identifiers corresponding to `Orchestrator (Neon)`, `Claude Sonnet 5.5`, `Gemini 4 Neon`, and `Gemini 4 Hydrogen` and recorded them in `.scratch/software-factory-v0/spec.md`.
- [ ] Verified sandbox mode and command allowlist configuration for headless runs (without skipping permission prompts wholesale) and confirmed headless runs execute cleanly with no `GITHUB_TOKEN` or `GH_TOKEN` in the environment.
- [ ] Documented how quota exhaustion vs. normal agent failure is signaled (exit code and stderr/output patterns) and how quota is split across Gemini models.
- [ ] This ticket file is updated to `Status: done` in its own PR.
