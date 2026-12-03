# Spec: Software factory v0

Status: APPROVED (revision 15)

**Agent: start with Setup and Build Instructions.**

## Problem Statement

I want coding agents to turn agreed specs into reviewable pull requests while I'm away from the keyboard, without losing control of quality, cost or security. Today every change needs me driving an agent turn by turn. My model quota via Antigravity is limited, especially for the premium Gemini and Claude models, so wasted runs are expensive. I want to learn how a software factory works by building the smallest one that works, then iterating.

## Solution

A serial, local-first factory on one project. Specs and tickets live as markdown in the repo; GitHub is used only as the git host (branches, PRs, reviews, CI). It combines Matt Pocock's skills, the Antigravity CLI (`agy`) and a small `factory` command-line tool:

1. I draft a spec with an agent, as local markdown, iterating until I approve it.
2. The spec is cut into tickets with blocking links, committed with the spec.
3. I mark tickets ready. That is the only gate.
4. The factory works ready tickets one at a time and opens one PR per ticket, only when checks pass.
5. I review PRs on GitHub with inline comments, and can have an agent fix unresolved review threads.
6. I merge or close. Failures stop the factory and tell me why.

Success is measured by PR approval rate and fix rounds per PR. Closing a bad PR is allowed and expected.

## Glossary

Terms follow Matt Pocock's `software-factory` skill. Use these terms, and only these, when discussing the factory.

- **Task**: a kind of work the factory performs, defined once and run many times. Here: implement, fix review threads. *Avoid*: job, workflow.
- **Trigger**: the event that starts a run. In v0 every trigger is me running a command.
- **Run**: one execution of a task, from trigger to finish. A run never waits for a human; it ends, and my later action triggers a new run. *Avoid*: session (when referring to factory runs).
- **Session**: an interactive human-and-agent conversation (e.g., grilling a spec or running `/implement` by hand), distinct from a headless factory run.
- **Runner**: where a run executes. Here: a local host, in a fresh isolated checkout per run.
- **Ticket**: a tracer-bullet slice of a spec, stored as a markdown file next to its spec.
- **Ticket tracker**: where tickets live. Here: the ticket files in the repo. *Avoid*: issue tracker.
- **Ticket state**: a ticket's position in the queue. Durable states (ready, done) are a `Status:` line in the committed ticket file; transient states (in progress, in review, blocked, waiting for quota) are derived or kept locally and never committed.
- **Git host**: where branches, PRs and reviews live. Here: GitHub.
- **Orchestrator**: receives triggers, starts runs, and records which are queued, in flight or finished. Here: the `factory` tool. *Avoid*: dispatcher, scheduler.
- **Observability platform**: where runs report what happened inside them. Here: local run logs and a live status. No third-party platform.
- **Brake**: a gate that slows the factory down: automated checks, automated review, human review.

## Slots

| Slot | v0 choice |
|---|---|
| Ticket tracker | Markdown ticket files in the repo |
| Ticket source | Me, via `/to-tickets` on an approved spec |
| Git host | GitHub |
| Orchestrator | The `factory` tool: durable ticket status in the ticket files, transient run state derived or kept locally |
| Runner | Local host, fresh isolated checkout per run |
| Observability | Local run logs and live status |

## Tasks

| Question | Implement | Fix review threads |
|---|---|---|
| What triggers it? | I start the factory | I invoke the fix skill |
| What does it read and write? | Agent reads the ticket, its spec and the repo, editing code and running checks inside a sandboxed checkout with no GitHub token. After the agent exits, the orchestrator runs `check` as a hard brake, marks the ticket `Status: done`, pushes the branch and opens the PR; writes local run notes and logs under `factory/` | Reads unresolved review threads on open factory PRs (`factory/` branch prefix). Writes fix commits (after `check` passes) and thread replies carrying an HTML comment marker (`<!-- factory-fix -->`) to count rounds; flags outdated threads via thread reply and CLI summary |
| What does it trigger next? | The next ready, unblocked ticket; CI on the PR | CI on the PR |
| Where does a human re-enter? | PR review: comment, merge or close | Resolving threads, merging or closing |
| What stops two runs doing the same work? | A single-instance lockfile; a ticket counts as in progress while its run is active; one run at a time; one branch per ticket | One invocation at a time; a two-round cap per thread counted via `<!-- factory-fix -->` markers |

## User Stories

1. As the developer, I want to be grilled about a feature before any code is written, so that the agent and I are aligned.
2. As the developer, I want the spec drafted as a local markdown file, so that I can read and edit it in my editor.
3. As the developer, I want to iterate on the draft by chat or by inline notes in the file, so that refining it feels like plan mode.
4. As the developer, I want nothing committed until I say "approve", so that half-formed specs never reach the queue.
5. As the developer, I want the approved spec and its tickets committed together via one PR, so that the repo is the single source of truth for what to build.
6. As the developer, I want each ticket to be self-contained and to name the code it touches, so that a run starting from a fresh session can build it without the original conversation.
7. As the developer, I want to mark tickets ready myself in the ticket files, so that the agent never picks up a ticket I haven't read.
8. As the developer, I want the factory to pick the oldest ready ticket whose blockers are done, so that dependencies are respected without my scheduling.
9. As the developer, I want each ticket built in a fresh isolated checkout on its own branch, so that my working copy stays clean and nothing leaks between runs.
10. As the developer, I want one PR per ticket that references its ticket, so that diffs stay small and reviewable.
11. As the developer, I want a PR opened only when checks pass, so that I never review broken code.
12. As the developer, I want a failed run to stop the factory and record why in local status and logs, so that I can see what happened when I check in.
13. As the developer, I want a run that hits the quota limit to be retried on the next factory start, so that I don't have to investigate it.
14. As the developer, I want a time limit per ticket, so that a looping agent can't burn my quota window.
15. As the developer, I want each ticket's own PR to mark it done, and a ticket whose PR I close unmerged to show as blocked, so that its status lands together with the code and the queue stays accurate.
16. As the developer, I want a ticket's done status to follow its code when I reword, rebase, cherry-pick or revert, so that rewriting history never breaks or strands a ticket.
17. As the developer, I want one command that fixes all unresolved review threads across open factory PRs, so that addressing feedback is cheap.
18. As the developer, I want the agent to reply on each thread but never resolve it, so that resolving stays my verification step.
19. As the developer, I want the fix loop to stop after two rounds on a thread, so that a bad PR gets closed and re-ticketed instead of patched forever.
20. As the developer, I want outdated review threads flagged via a thread reply and CLI summary rather than fixed, so that the agent doesn't patch code that has moved.
21. As the developer, I want to see the queue, the current run and live agent activity, so that I know what the factory is doing.
22. As the developer, I want each repo to have one check command, CI on PRs and agent rules, so that agents get a trustworthy red/green signal.
23. As the developer, I want the factory unable to merge or push to the main branch (and headless implement runs given no GitHub token at all), so that permissions are enforced, not just requested.
24. As the developer, I want the factory's model choices changeable without code changes, so that I can follow Antigravity's model lineup as it changes.

## Implementation Decisions

**Stack and location.** Everything for the `factory` tool lives under `factory/`: committed TypeScript source, unit tests, and config (`factory/config.json`), written to run directly by Node with no build step and no runtime dependencies. Local transient data lives in gitignored `.`-prefixed subdirectories (`factory/.state/`, `factory/.logs/`, `factory/.worktrees/`). It moves to its own repo when a second project joins.

**Orchestrator behaviour.** The CLI provides `factory start`, `factory status`, and `factory unblock <ticket>`. A single-instance lockfile (with PID check) under `factory/.state/` prevents concurrent `factory start` invocations. On start and status, the orchestrator fetches from GitHub and reads durable ticket statuses from `origin/main` (scanning `.scratch/*/issues/*.md`), never from whichever branch or worktree it runs in, then works ready tickets serially until the queue is empty, quota runs out, or a run fails.

- **Ticket identity, ordering and branches.** Ticket files use a numeric filename prefix (`01-<slug>.md`, numbered from `01`). A ticket's identity is `<spec>/<NN>-<slug>`, its deterministic branch name is `factory/<spec>/<NN>-<slug>` (i.e. `factory/<ticket-id>`), and "oldest ready ticket" sorts deterministically by spec name and numeric prefix. The ticket parser accepts both `Status:` and `**Status:**` lines. A blocker whose PR is `in review` (open, not merged) still blocks dependent tickets until merged to `main`.
- **Hard check brake and git/GitHub ownership.** For each ready ticket, the orchestrator creates a fresh isolated git worktree under `factory/.worktrees/` from `origin/main`, runs headless `agy` inside the sandbox with **no GitHub token**, and enforces the configured time limit (graceful stop then kill). On failure, timeout, or quota exhaustion, the isolated worktree is cleaned up so retries always start fresh from `origin/main`. After a clean agent exit, the orchestrator runs the repo's `check` command as a hard brake. Only if `check` passes does the orchestrator set `Status: done` in the target ticket file (verifying no other ticket files were modified), commit, push the branch, and open a PR referencing the ticket using the factory's repo-scoped GitHub token.
- **Closed-unmerged PRs and unblocking.** On `factory status` and `factory start`, the orchestrator checks GitHub PRs for each ticket's deterministic branch, ignoring any closed PR numbers recorded as ignored in `factory/.state/`. An open PR maps to `in review`; an unignored closed-unmerged PR maps to `blocked`. Running `factory unblock <ticket>` clears the local `blocked` note and records those closed PR number(s) as ignored so the ticket returns to `ready` without immediately re-blocking; on retry, the branch is recreated from `origin/main` and pushed cleanly.

**Ticket states.**

| State | Meaning | Recorded as | Leaves when |
|---|---|---|---|
| ready | I've approved it for the factory | `Status: ready` in the ticket file, set by me (normal `/to-tickets` defaults to `Status: draft` until I flip it; Setup Step 7 bootstrap tickets start `ready` for Step 8 PR review) | A run starts |
| in progress | A run is building it | Derived from the active run | A PR opens, the run fails, or quota runs out |
| in review | Its PR is open | Derived from the open PR for the ticket's branch | The PR merges (done) or closes unmerged (blocked) |
| blocked | Needs me | A local note in `factory/.state/` with the reason and log, never committed | I run `factory unblock <ticket>` (clears the note and ignores the closed PR number if any) |
| waiting for quota | Quota ran out mid-run | A local note in `factory/.state/`, never committed | The next factory start retries it |
| done | Its work is on the main branch | `Status: done` in the ticket file, set by the orchestrator in the ticket's own PR | — |

Durable status travels with the work: the commit that delivers a ticket also marks it done, so cherry-picking, reverting or rebasing moves both together, and the main branch always shows truthfully what's done. Nothing is ever committed directly to the main branch for status alone. Transient state is keyed by ticket identity, never by commit, and lives only in `factory/.state/` on the host running the factory.

**Agent runs.** Each run is headless, in a fresh isolated worktree under `factory/.worktrees/` with no GitHub token, with a time limit (30 minutes to start, re-tuned from real durations), no automatic retries, and a log kept per run in `factory/.logs/`. Models, time limit, branch prefix, and `check` command come from `factory/config.json`.

**Model allocation.** Every handover between stages is a file (spec, ticket, PR) and every run starts fresh, so each stage's model is chosen independently. Models are never switched inside a session.

| Stage | Model | Fallback |
|---|---|---|
| Grilling, spec and tickets (one session) | Claude Sonnet 5.5 | Write the draft, then continue in a fresh Gemini 4 Neon session |
| Implement (factory runs) | Orchestrator (Neon) | The ticket waits for quota |
| Fix review threads | Gemini 4 Hydrogen | Re-run by hand on Orchestrator (Neon) |
| Feedback-loop setup, retros | Gemini 4 Neon | Claude Sonnet 5.5 |
| Building the factory itself | Orchestrator (Neon) | Gemini 4 Neon |

**Skills.** Matt Pocock's skills, adapted locally where needed:

- `to-spec` drafts locally and iterates until I approve, instead of publishing to a tracker.
- `to-tickets` writes self-contained ticket files with numeric filename prefixes (`01-...`, under `.scratch/<spec>/issues/`), blockers, and `Status: draft` by default (flipped to `ready` by the human; following Matt's local-tracker convention), committed with the spec.
- `implement` is adjusted only if its sub-skills don't run under agy.
- A feedback-loop setup skill already exists (full text in the appendix) and is installed as-is, not rebuilt. It gives each repo one check command, CI on PRs and agent rules, and proves each check can fail. Running it on the project is a prerequisite for the first factory run, since every run depends on its check command.
- A new skill fixes unresolved review threads on open factory PRs (`factory/` branch prefix), checks out each PR cleanly and runs `check` before pushing fixes and replying, embeds an HTML comment marker (`<!-- factory-fix -->`) in every reply to count rounds across fresh runs (stopping after two rounds per thread), never resolves threads, and flags outdated threads via both a thread reply and CLI summary without editing code.

**Observability.** Workspace hooks record each run's activity to `factory/.logs/` and live status, gated on an orchestrator env var (e.g., `FACTORY_RUN_ID`) so interactive sessions are unaffected. If the spike finds workspace hooks do not fire in headless `agy` runs, the orchestrator falls back to capturing `agy`'s stdout/stream directly.

**Permissions and safety.**

- Headless `implement` agent runs receive **no GitHub token** and no other secrets in their environment.
- The factory's GitHub token (used by the orchestrator for pushing/PR creation and by the fix-review-threads task) covers this repo only, with `Contents` and `Pull requests` access and nothing else.
- Branch protection on `main` requires a PR and passing `check` status, **with administrator bypass disabled** ("Do not allow bypassing the above settings" / ruleset enforcement) so even a repo-owner-issued PAT cannot push to `main` or merge directly.
- `agy` runs sandboxed, with an allowlist of commands. Permission prompts are never skipped wholesale.
- Paid overage credits are off.

**Brakes.** Automated checks, automated review inside each run, and my review of every PR. Every loop is capped before it reaches me: two fix rounds, one attempt per ticket.

**Improvement.** I run retros by hand and review run logs every 10 merged PRs.

## Setup and Build Instructions

These instructions are for the coding agent building this factory. Follow them in order. Stop and ask me where a step says so. Never sign in to anything, create credentials or change repository settings yourself; ask me instead.

I start this session on Claude Sonnet 5.5. I start each ticket's build session (step 10) on Orchestrator (Neon).

1. **Check prerequisites.** Confirm the machine has a Node version that runs TypeScript natively, the GitHub CLI signed in, and the Antigravity CLI. Report anything missing and ask me to fix sign-ins.
2. **Install Matt Pocock's skills** globally (e.g., `~/.gemini/config/skills/`, using `npx --ignore-scripts -y skills@1.9.0 add mattpocock/skills -g -a antigravity --copy`) for any skills not already present.
3. **Configure them** by reading and following the `setup-matt-pocock-skills` skill. Choose the local markdown tracker. Ask me anything else it needs.
4. **Move this spec** to `.scratch/software-factory-v0/spec.md`. Make sure `.scratch/` is not git-ignored (tickets and their status belong in git), and plan for `factory/.*/` (local `.`-prefixed subdirectories under `factory/`) to be gitignored when `factory/` is added.
5. **Install the feedback-loop skill** by copying the appendix verbatim to `.agents/skills/setup-feedback-loops/SKILL.md`. Note that this repo tracks lowercase `agents.md` — keep the existing tracked filename casing when running `setup-feedback-loops`.
6. **Check the spec stands alone.** Read it in full and list anything you'd need answered before slicing it into tickets. Stop and ask me, then write the answers into this spec.
7. **Cut tickets** with `to-tickets`, in this same session. Each ticket is self-contained, names the code it touches, lists its blockers, uses a numeric filename prefix (`01-...`, under `.scratch/software-factory-v0/issues/`), and for these bootstrap tickets starts as `Status: ready` because Step 8 stops for my review before committing (normal `/to-tickets` defaults to `Status: draft`). Order:
   - a spike that checks the assumptions in Further Notes and records the findings in this spec;
   - running the feedback-loop skill on this repo, because every later ticket depends on its check command (include the Step 9 reminder to create the factory's repo-only PAT and enable branch protection with administrator bypass disabled in this ticket's hand-off criteria so it survives context clearing between sessions);
   - a tracer bullet where the factory takes one ticket all the way to a real PR;
   - the remaining behaviour, one slice at a time.
8. **Stop for my review.** Once I approve the tickets, commit the spec, tickets and installed skills on a branch and open one PR.
9. **After the feedback-loop work merges, remind me** to create the factory's repo-only GitHub token and turn on branch protection requiring a PR and a passing check with administrator bypass disabled.
10. **Build one ticket per session** with `/implement`, starting with the spike, with context cleared between tickets. The factory does not build itself.

## Testing Decisions

Tests check observable behaviour: ticket state, PRs, thread replies and logs. The orchestrator's decision logic (which ticket runs next, which state changes are allowed, what a merged or closed PR means) is unit-tested without touching git, GitHub or agy.

Before trusting runs while I'm away, these must be shown on the repo:

- One trivial ticket goes from ready to a green PR referencing it, and to done after merge.
- A ticket with unfinished blockers is skipped.
- A ticket that can't pass checks ends blocked, with a reason and a log, and no PR.
- A run that hits the time limit stops cleanly.
- A closed, unmerged PR leaves its ticket blocked, and `factory unblock` returns it to `ready` without immediately re-blocking on the old closed PR.
- Rewording, rebasing, cherry-picking or reverting a ticket's commits moves its done status with them.
- Ticket statuses are read from the main branch on GitHub, whichever branch or worktree the factory runs from.
- A seeded review thread on a factory PR is fixed, replied to with a `<!-- factory-fix -->` marker and left unresolved; a third round is refused; an outdated thread is flagged via thread reply and CLI summary without editing code.
- The factory's token can't push to the main branch or merge, and headless implement runs have no GitHub token.

## Out of Scope

- GitHub Issues or any hosted ticket tracker
- Off-the-shelf repo-native trackers such as Beads (a possible upgrade path)
- Remote or disposable runners
- Parallel runs and `/implement-spec`
- Different models per ticket
- Automatic retros, automatic retries, scheduled or push-triggered runs
- Failure notifications (deferred; use `factory status` in v0)
- Blocking an agent from finishing while checks are red
- A factory-review skill (security analysis, allowlist suggestions)
- Packaging as an agy plugin
- Third-party observability, Herdr, Remote Control
- Auto-merge
- Any work repository

## Further Notes

- **Assumptions to verify first.** Several agy behaviours are unconfirmed: whether hooks fire in headless runs (if not, the orchestrator falls back to capturing `agy`'s stdout/stream directly), whether `implement` runs its sub-skills under agy, the exact model names, the sandbox settings, how quota exhaustion and failures are reported, and how quota is split across Gemini models. The first ticket is a spike that checks them before anything depends on them. (Verified in Ticket 01 below; keep `config.json` / fallback strategy aligned with these findings.)
- **Open question: how failures reach me.** The factory runs on a headless host reached over SSH, so desktop notifications won't be seen. Failure notifications are deferred past v0; until then, `factory status` is the source of truth.
- Specs are disposable once shipped; when this one ships, move its Glossary into `GLOSSARY.md` so the vocabulary outlives it.
- After about five runs, record per ticket: quota used, duration, check failures and review findings. These decide the time limit and whether models need to change.
- Graduate to a git-host tracker if anyone else ever needs to file tickets.

### Verified agy Spike Findings (Ticket 01)

Verified on this host against `agy` CLI and official `antigravity.google/docs` markdown sources (`cli/headless.md`, `cli/reference.md`, `cli/modes.md`, `hooks.md`, `permissions.md`, `sandbox.md`, `skills.md`, `models.md`, `plans.md`, `usage.md`, `changelog.md`).

#### 1. Headless `agy` Invocation & Output Stream

- **Command shape** for sandboxed headless implement runs (no `--dangerously-skip-permissions`):
  ```bash
  FACTORY_RUN_ID="<run-id>" env -u GITHUB_TOKEN -u GH_TOKEN agy \
    -p "<prompt>" \
    --model gemini-pro-orchestrator-neon \
    --mode accept-edits \
    --sandbox \
    --output-format stream-json \
    --print-timeout 30m \
    --settings '{"enableTerminalSandbox":true,"toolPermission":"proceed-in-sandbox","trustedWorkspaces":["<realpath-worktree>"],"permissions":{"allow":["write_file(<realpath-worktree>)"]}}'
  ```
- **Output formats** (`--output-format`):
  - `text` (default): plain response on `stdout`, diagnostics/errors on `stderr`.
  - `json`: single JSON envelope on `stdout` (`conversation_id`, `status`, `response`, `error`, `duration_seconds`, `num_turns`, `usage`, optional `denied_actions`, optional `finished_reason`).
  - `stream-json`: NDJSON lines on `stdout` suitable for live observability and `factory/.logs/`:
    - `{"event":"init","conversation_id":"...","init":{"model":"...","cwd":"...","tools":[...],"permission_mode":"...","expanded_commands":[...]}}`
    - `{"event":"step_update","step_update":{"conversation_id":"...","step_index":N,"state":"ACTIVE"|"DONE","step_type":"user_input"|"agent_response"|"tool"|"checkpoint","tool_name":"...","text_delta":"...","duration_seconds":...,"usage":{...},"tool_info":{...}}}`
    - `{"event":"result","result":{...}}` (same terminal shape as `--output-format json`).
- **Exit codes**:
  - `0`: Turn completed (`status: "SUCCESS"`). **Important**: if a tool permission is missing in headless mode, `agy` soft-denies it, prints a notice to `stderr`, records `denied_actions` (e.g. `[{"action":"write_file","display_name":"Edit"}]`) in the `result` JSON, and still exits `0`. The orchestrator must inspect `denied_actions` in addition to exit code.
  - `1`: CLI startup/validation error (e.g., unknown `--model` -> JSON `status: "ERROR"`, `finished_reason: "error"`).
  - `2`: Unsupported slash-command / streaming control input (per docs, e.g., `/usage` under `GEMINI_API_KEY`).
  - `3`: Turn/API/timeout failure (`--print-timeout` exceeded -> `finished_reason: "print_timeout"`, stderr `AGY_ERROR: {"short_error":...,"status":"DEADLINE_EXCEEDED","retryable":false,"reason":"print_timeout"}`; model/API/quota errors -> `finished_reason: "error"` and `AGY_ERROR: {...}` on `stderr`).

#### 2. Workspace Hooks vs. `stream-json` Fallback

- **Hooks fire headlessly**: All 6 `hooks.json` lifecycle events (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, `Stop`) fired in order during `agy -p` runs when configured in `<workspace>/.agents/hooks.json`.
- **Env var gating works**: Hook child processes inherit the orchestrator environment (`FACTORY_RUN_ID` was observed in every hook invocation). Interactive sessions where `FACTORY_RUN_ID` is unset can short-circuit cleanly (returning `{}` for `SessionStart`/`PreInvocation`/`PostInvocation`/`PostToolUse`, `{"decision":"allow"}` for `PreToolUse`, `{"decision":"stop"}` for `Stop`).
- **Stdout/`stream-json` fallback**: `--output-format stream-json` already streams `init`, every `step_update` (`tool_name`, `tool_info`, `text_delta`, per-step `usage`), and `result` as NDJSON on `stdout` without requiring repo-committed hook files. The orchestrator should always capture `stream-json` stdout + `stderr` into `factory/.logs/<run-id>.jsonl` / `.stderr.log`, and may treat workspace hooks as optional/supplemental.

#### 3. `/implement` Sub-Skills Under `agy`

- **No `Skill` tool exists in `agy`**: Verified from `init.tools` in `stream-json`.
- **Sub-skills still load automatically**: Running `agy -p "/implement ..."` expands `implement` (`expanded_commands: [{"name":"implement","type":"skill"}]`), and Antigravity injects all discovered skill names, descriptions, and `SKILL.md` paths (`tdd`, `code-review`, `codebase-design`, etc.) into context. Despite `~/.gemini/config/skills/implement/SKILL.md` referencing `Call the Skill tool with "tdd"` and `"code-review"`, the agent resolved and read `~/.gemini/config/skills/tdd/SKILL.md` and `~/.gemini/config/skills/code-review/SKILL.md` via `read_file` without errors. No `.agents/skills/implement/SKILL.md` override is needed.
- **Headless prompt adjustments**:
  - `tdd/SKILL.md` instructs the agent to confirm seams with the user before writing tests; in headless `-p` runs, the orchestrator prompt must instruct the agent to choose and state seams autonomously rather than pausing for confirmation.
  - `implement/SKILL.md` ends with `Commit your work to the current branch.`; the orchestrator runs in an isolated `factory/<ticket-id>` worktree and still runs `check` and updates `Status: done` after the agent exits.

#### 4. Exact CLI Model Identifiers (`agy models`)

| Spec Display Name | Exact CLI `--model` Slug(s) | Notes |
|---|---|---|
| `Orchestrator (Neon)` | `gemini-pro-orchestrator-neon` | Fixed reasoning budget; `--effort` does not apply |
| `Claude Sonnet 5.5` | `claude-sonnet-5-5-low`, `claude-sonnet-5-5-medium`, `claude-sonnet-5-5-high` | Effort encoded in slug (or `--effort`) |
| `Gemini 4 Neon` | `gemini-4-neon-low`, `gemini-4-neon-medium`, `gemini-4-neon-high`, `gemini-4-neon-xhigh` | Supports `low`, `medium`, `high`, `xhigh` |
| `Gemini 4 Hydrogen` | `gemini-4-hydrogen-low`, `gemini-4-hydrogen-medium`, `gemini-4-hydrogen-high`, `gemini-4-hydrogen-xhigh` | Supports `low`, `medium`, `high`, `xhigh` |

*(Also observed in `agy models`: `gemini-pro-orchestrator` (`Orchestrator (Carbon)`), `gemini-pro-orchestrator-argon` (`Orchestrator (Argon)`), `gemini-4-carbon-*`, `gemini-4-argon-*`, `gemini-3.8-flash-*`, `claude-opus-5-5-*`, `gpt-oss-120b-medium`; per docs, Argon, 3.8 Flash, GPT-OSS-120b, and Claude 4.6 leave Nov 30, 2026.)*

#### 5. Sandbox, Allowlists & Zero-Token Environment

- **`--mode auto` is unavailable on this account**: Passing `--mode auto` emits `warning: --mode auto is not available for this account; continuing in the default mode.` and falls back to `request-review`.
- **Headless sandboxed permissions without `--dangerously-skip-permissions`**:
  - Use `--mode accept-edits --sandbox` combined with `--settings` setting `"enableTerminalSandbox": true`, `"toolPermission": "proceed-in-sandbox"`, `"trustedWorkspaces": ["<realpath-worktree>"]`, and `"permissions": {"allow": ["write_file(<realpath-worktree>)"]}`.
  - **Path/glob gotchas verified**:
    - Resolve symlinks (`realpath`) for `write_file(...)` and `trustedWorkspaces` (e.g., `/private/tmp/...` rather than `/tmp/...` on macOS).
    - `write_file(<dir>)` grants recursive read/write access; **do not** append `/*` (`write_file(.../*)` triggers `sandbox configuration error: readwrite .../*: globs not supported`).
    - Under `proceed-in-sandbox`, commands inside the sandbox execute without prompting; any command that must run outside the sandbox requires an explicit `command(...)` (or `unsandboxed(...)` on business/enterprise accounts) allow rule, or it is soft-denied.
- **Zero-token & network isolation**:
  - `env -u GITHUB_TOKEN -u GH_TOKEN agy ...` executes cleanly.
  - Inside `--sandbox` (macOS `sandbox-exec` Seatbelt), outbound network is blocked (`curl` failed) and `~/.config` (including `~/.config/gh/config.yml`: `operation not permitted`) and `~/.git-credentials` are blocked by default, preventing `gh` or `git` from reading host GitHub credentials.

#### 6. Quota Exhaustion vs. Failure & Gemini Quota Split

- **Gemini quota split** (verified via `agy -p /usage --output-format json`, which runs at zero token/quota cost):
  - **`Gemini Models` pool** (shared 5-hour and weekly limits): `Gemini 4 Neon`, `Gemini 4 Carbon`, `Gemini 4 Argon`, `Gemini 4 Hydrogen`, `Orchestrator (Neon)`, `Orchestrator (Carbon)`, `Orchestrator (Argon)`, `Gemini 3.8 Flash`. Quota is consumed proportionally to token cost, so `Orchestrator (Neon)` uses fewer Gemini quota units than pure `Gemini 4 Neon`, **but** exhausting `Gemini Models` blocks *all* Gemini models (including `Gemini 4 Hydrogen` and `Gemini 4 Neon`) until `reset_time`.
  - **`Claude and GPT models` pool** (separate shared 5-hour and weekly limits): `Claude Opus 5.5`, `Claude Sonnet 5.5`, `GPT-OSS 120B`.
- **Quota vs. failure signaling**:
  - Transient per-minute `429`/capacity delays are retried in-process by `agy` (up to 4 minutes); individual 5-hour/weekly quota exhaustion and insufficient AI credits (`"Your AI credits balance is too low to continue."`) terminate immediately.
  - Headless turn errors exit with code **`3`**, set JSON `status: "ERROR"` and `finished_reason: "error"` (or `"print_timeout"` for timeouts), and print a structured `AGY_ERROR: {...}` JSON line on `stderr` (carrying `status`, HTTP/gRPC code such as `RESOURCE_EXHAUSTED` / `429`, `retryable`, `short_error`).
  - **Recommended orchestrator check**: On exit code `3` (or `status: "ERROR"`), treat the run as `waiting for quota` if `AGY_ERROR` / `error` reports `RESOURCE_EXHAUSTED` / `429` / quota / credits exhaustion, or if a zero-cost `agy -p /usage --output-format json` probe shows `remaining_fraction <= 0` in the active model group's `5h` or `weekly` bucket; treat all other failures (including `print_timeout` and non-empty `denied_actions`) as `blocked` / run failure.

### Live Acceptance Verification (Ticket 07)

All 9 live `Testing Decisions` scenarios (plus live quota exhaustion & auto-retry) were verified against `graf-semmel/no-more-css`:

1. **Ready → Green PR → Done after merge:** `acceptance-smoke/01-trivial-smoke` ran via `factory start` (`2026-12-03T11-49-44-368Z-8811fa`), passed `npm run check`, opened green PR #10 (`Check/check` passed in 17s), and transitioned to `[done]` on `main` (`8c33b06`) after merge.
2. **Blocker gating (`in review`):** While PR #10 was `in review`, `02-blocked-by-01` and `03-check-fail-smoke` were skipped by both `factory start` and `factory status`.
3. **Check brake failure → `blocked` with log and no PR:** `03-check-fail-smoke` (`2026-12-03T12-24-14-000Z-001b00`) tripped `npm run check` (exit `1`), cleaned up its worktree, opened zero PRs, halted the factory, and recorded `[blocked]` with `.check.stderr.log`.
4. **Time-limit termination & worktree cleanup:** `02-blocked-by-01` with `timeLimitMinutes: 0.05` (`2026-12-03T12-33-31-971Z-9ebf4b`) terminated via `SIGTERM`, cleaned up `factory/.worktrees/`, opened no PR, and recorded `[blocked]`.
5. **Closed-unmerged PR → `blocked` → `factory unblock`:** Closing PR #11 unmerged marked `02-blocked-by-01` `[blocked]`; `factory unblock` recorded PR `#11` in `factory/.state/ignored-prs.json` and returned the ticket to `[ready]`.
6. **Git history rewrites:** `git revert`, `git cherry-pick`, `git commit --amend`, and `git rebase` on `06-fix-review-threads-skill.md` moved `Status: done` alongside the code.
7. **`origin/main` isolation:** `factory status` run inside a detached worktree with local edits and an uncommitted fake ticket read strictly from `origin/main`.
8. **`fix-review-threads`:** Fixed active thread `PRRT_kwDOLO_k886_IkPn` on PR #10 across Rounds 1–2 (`npm run check` passed, pushed, replied with `<!-- factory-fix -->`, left unresolved), refused Round 3 (`exit 1` at 2-round cap), and flagged outdated thread `PRRT_kwDOLO_k886_IuAe` via `--outdated` reply without code edits.
9. **Permission enforcement:** Headless `agy` env confirmed `GITHUB_TOKEN`, `GH_TOKEN`, and `FACTORY_GITHUB_TOKEN` all `null`; direct push to `main` and `gh pr merge` with `FACTORY_GITHUB_TOKEN` were both rejected by GitHub branch protection.
10. **Bonus — live quota brake & auto-retry:** Run `2026-12-01T13-14-17-672Z-3c449d` caught real `RESOURCE_EXHAUSTED (code 429)`, cleaned up its worktree, recorded `[waiting for quota]`, and automatically cleared and retried cleanly on the next `factory start`.

The factory Glossary has been promoted to root `GLOSSARY.md`.

## Appendix: setup-feedback-loops skill

Install this verbatim as `.agents/skills/setup-feedback-loops/SKILL.md`. Once installed, the installed file is the source of truth; this copy only carries it into the repo.

````markdown
---
name: setup-feedback-loops
description: Audit and set up a repo's feedback loops (typecheck, lint, unit tests, CI on pull requests) so coding agents get a fast, trustworthy red/green signal. Run once per repo when adding it to the software factory, before the first /implement or AFK run, or when PRs keep failing review for things a check should have caught.
disable-model-invocation: true
---

# Setup feedback loops

Agents are only as good as the checks they can run. This skill gives the repo one command that answers "red or green?", makes CI run that same command on every PR, and tells every agent (via AGENTS.md) to use it.

Scope is the minimum viable set. Do not add e2e suites, coverage thresholds, mutation testing, or new frameworks unless the user asks. Those are later improvements, surfaced by /retro.

## 1. Detect

Identify languages, package manager and existing tooling from manifests (package.json, pyproject.toml, go.mod, Cargo.toml, etc.), tool config files, and existing workflows in `.github/workflows/`. Read AGENTS.md / CLAUDE.md if present.

## 2. Audit

For each loop, find the existing command, run it, and record the result and wall-clock time:

| Loop | Why it matters |
|---|---|
| Typecheck / compile | Catches whole classes of errors before tests run |
| Lint + format check | Enforces conventions mechanically so review doesn't have to |
| Unit tests | Gives /tdd its red-green signal |
| CI on `pull_request` | Gives the human red/green before reviewing |

Show the audit as a table (loop, command, status: passing / failing / missing, duration). Stop and show it before changing anything.

## 3. Decide

For each gap, recommend the stack's conventional default and ask the user one question at a time. Prefer a tool already partly in use over introducing a new one.

If an existing check fails, ask whether to fix the causes now or file them as a ticket. Never disable, skip, or loosen a check to get green.

## 4. Implement

- **One aggregate command named `check`** (`npm run check`, `make check`, `just check`, ...). It runs typecheck, lint and unit tests, and exits non-zero on any failure. Aim for under ~3 minutes locally; if slower, tell the user which step dominates.
- **`.github/workflows/check.yml`**, triggered on `pull_request` and on pushes to the default branch, running exactly the same `check` command. Pin action versions. Use no secrets.
- **A `## Feedback loops` section in AGENTS.md**, under ~15 lines, containing:
  - the `check` command and what it runs
  - Rule: run `check` before every commit. Do not open a PR, push a fix, or reply on a review thread while `check` is red.
  - Rule: never delete, skip, or weaken a test or check to make it pass. If a check looks wrong, stop and explain why.

## 5. Prove each loop can fail

A check that never goes red is worthless. On a local scratch branch, introduce one deliberate failure per loop (a type error, a lint violation, a failing assertion), confirm `check` goes red with a readable message, then discard the branch. Never push it.

## 6. Hand off

Commit on `chore/feedback-loops` and open a PR. The body includes the before/after audit table and the results of step 5. If a `pr` skill is installed, follow its body shape.

Do not merge. Tell the user to enable branch protection requiring the `check` job; that's a repo settings change they make themselves.

## Done when

- `check` exists, passes on the default branch, and has been shown to fail for each loop
- CI runs `check` on every PR
- AGENTS.md documents the command and both rules
- The PR is open for the user to review
````
