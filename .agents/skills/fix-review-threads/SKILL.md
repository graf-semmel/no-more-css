---
name: fix-review-threads
description: Fix unresolved review threads across open factory PRs in isolated worktrees with a strict two-round brake, check gate before push/reply, outdated-thread flagging, and zero thread resolution.
disable-model-invocation: true
---

# Fix review threads

Address unresolved GitHub review threads on open factory PRs (head branch matching `branchPrefix` in `factory/config.json`, default `factory/`) using the zero-dependency helper `node factory/review-threads.ts`.

## Invariants

- **Single invocation**: Hold `factory/.state/review-threads.lock.json` for the entire run and release it before exiting, even on error.
- **Factory scope only**: Process only open PRs whose head branch starts with `branchPrefix` from `factory/config.json`; leave all other PRs untouched.
- **Clean working copy**: Edit code only inside each PR's isolated worktree (`factory/.worktrees/review-pr-<prNumber>`), never in the developer's main checkout.
- **Two-round brake**: Every reply carries `<!-- factory-fix -->` (enforced by `factory/review-threads.ts`). Refuse any thread with `>= 2` prior `<!-- factory-fix -->` replies — make no code edits and post no reply.
- **Flag outdated threads without editing**: Never patch code for outdated threads; post the `--outdated` reply and include them in the CLI summary.
- **Green check brake**: `npm run check` must pass inside the PR worktree before pushing commits or posting fix replies. Never weaken or skip checks.
- **Never resolve threads**: Post replies only; resolving threads remains the human's verification step.

## Procedure

### 1. Acquire the single-invocation lock

```bash
node factory/review-threads.ts lock-acquire --json
```

Record `runId` from the JSON output. If this fails because another `fix-review-threads` run is active, stop immediately and report the conflict without touching any PR, worktree, or thread.

### 2. List open factory PRs and classify unresolved threads

```bash
node factory/review-threads.ts list --json
```

The helper filters open PRs to `branchPrefix`, excludes already-resolved threads, and classifies every unresolved thread into:

- `actionable`: active thread with `< 2` prior `<!-- factory-fix -->` replies.
- `outdated`: unresolved outdated thread with `< 2` prior `<!-- factory-fix -->` replies.
- `capReached`: unresolved thread with `>= 2` prior `<!-- factory-fix -->` replies.

If no open factory PRs or no unresolved threads are returned, jump to Step 4.

### 3. Process each in-scope PR serially

For each PR report from Step 2:

1. **Refused threads (`capReached`)**: Take no code or GitHub action; record them for the final summary.
2. **Outdated threads (`outdated`)**: Do not edit code.
   - If `awaitingHuman` is `false`, post a short outdated reply (embeds `<!-- factory-fix -->`, leaves unresolved):
     ```bash
     node factory/review-threads.ts reply <threadId> --outdated
     ```
   - If `awaitingHuman` is `true` (the latest comment is already a `<!-- factory-fix -->` reply), do not post a duplicate reply.
   - Record all outdated threads in the final summary.
3. **Active threads (`actionable` with `awaitingHuman: false`)** — skip threads already awaiting human review, and only check out the PR when at least one active thread needs work:
   1. Check out the PR in an isolated worktree:
      ```bash
      node factory/review-threads.ts checkout <prNumber> --json
      ```
   2. Inside the returned `worktreePath`, inspect each actionable thread's comments and referenced files/lines and apply minimal, targeted fixes (updating or adding tests where appropriate).
   3. Run `npm run check` inside `worktreePath` and iterate until it exits green. If `npm run check` cannot be made green, do **not** push or post fix replies for this PR; clean up the worktree (`cleanup <prNumber>`) and record the failure in the final summary.
   4. Push the verified fixes through the hard check brake:
      ```bash
      node factory/review-threads.ts push <prNumber> --message "fix: address review feedback on PR #<prNumber>"
      ```
   5. After `push` succeeds, post a concise reply on each fixed thread (automatically appends `<!-- factory-fix -->` and leaves the thread unresolved):
      ```bash
      node factory/review-threads.ts reply <threadId> --body "<concise summary of what changed>"
      ```
   6. Remove the isolated worktree:
      ```bash
      node factory/review-threads.ts cleanup <prNumber>
      ```

### 4. Release lock and print CLI summary

Always release the lock acquired in Step 1 (even if Step 2 or Step 3 failed):

```bash
node factory/review-threads.ts lock-release --run-id <runId>
```

Print a final CLI summary grouped by PR covering:

- **Processed (fixed & replied)**: thread IDs, file locations, and brief fix notes.
- **Outdated (flagged, no code edits)**: thread IDs and file locations.
- **Cap reached (refused, >= 2 rounds)**: thread IDs, file locations, and round counts.
- **Failed / skipped PRs** (if any failed `npm run check`).

## Done when

- Every open factory PR's unresolved threads have been accounted for (fixed + pushed + replied, flagged outdated, or refused at the 2-round cap).
- All review threads remain unresolved.
- All temporary `factory/.worktrees/review-pr-*` worktrees are cleaned up.
- `factory/.state/review-threads.lock.json` is released and the CLI summary is printed.
