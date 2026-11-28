# 07: Live acceptance verification and GLOSSARY.md promotion

Status: ready
Blocked by: 05 (Hard brakes — failure blocking, timeouts, quota retries, and factory unblock), 06 (Review-thread fix skill)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Execute the complete end-to-end live acceptance checklist from `.scratch/software-factory-v0/spec.md` (`## Testing Decisions`) against `no-more-css` before trusting away-from-keyboard runs, record verification evidence in the PR body, and promote the factory's Glossary from `.scratch/software-factory-v0/spec.md` into root `GLOSSARY.md` so the shared vocabulary outlives the disposable spec (matching `docs/agents/domain.md`).

## Code & files touched

- `GLOSSARY.md` — root glossary containing the Software Factory domain vocabulary (`task`, `trigger`, `run`, `session`, `runner`, `ticket`, `ticket tracker`, `ticket state`, `git host`, `orchestrator`, `observability platform`, `brake`) and terms to avoid.
- `.scratch/software-factory-v0/spec.md` — record live verification status / completion note.
- `.scratch/software-factory-v0/issues/07-live-acceptance-and-glossary.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] Verified live: one trivial ticket goes from `ready` to a green PR referencing it, and to `done` after merge.
- [ ] Verified live: a ticket with unfinished blockers (including an `in review` blocker) is skipped.
- [ ] Verified live: a ticket that can't pass `npm run check` ends `blocked` with a reason and a log, and opens no PR.
- [ ] Verified live: a run hitting the time limit stops cleanly and cleans up its worktree.
- [ ] Verified live: a closed, unmerged PR leaves its ticket `blocked`, and `factory unblock` returns it to `ready` without immediately re-blocking on the old closed PR.
- [ ] Verified live: rewording, rebasing, cherry-picking, or reverting a ticket's commits moves its `Status: done` with them.
- [ ] Verified live: ticket statuses are read from `origin/main` on GitHub regardless of which branch or worktree `factory` runs from.
- [ ] Verified live: a seeded review thread on a factory PR is fixed, replied to with `<!-- factory-fix -->`, and left unresolved; a third round is refused; an outdated thread is flagged via thread reply and CLI summary without editing code.
- [ ] Verified live: the factory's GitHub token cannot push directly to `main` or merge, and headless `implement` runs have no GitHub token in their environment.
- [ ] Root `GLOSSARY.md` is created with the factory Glossary vocabulary and `npm run check` passes.
- [ ] This ticket file is updated to `Status: done` in its own PR.
