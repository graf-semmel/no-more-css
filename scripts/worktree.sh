#!/usr/bin/env bash
set -euo pipefail

branch="${1:-}"
base="${2:-main}"

if [[ -z "$branch" || "$branch" == "-h" || "$branch" == "--help" ]]; then
  echo "Usage: npm run worktree -- <branch-name> [base-ref]" >&2
  exit 1
fi

if [[ "$branch" == "main" || "$branch" == "master" ]]; then
  echo "Error: refusing to create a worktree on $branch." >&2
  exit 1
fi

git check-ref-format --branch "$branch" >/dev/null
root="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
slug="${branch//\//-}"
wt="$root/.worktrees/$slug"

if [[ -e "$wt" ]]; then
  echo "Error: worktree already exists at $wt" >&2
  exit 1
fi

for dir in "." "docs"; do
  if [[ ! -f "$root/$dir/node_modules/.package-lock.json" ]]; then
    echo "Error: missing $dir/node_modules in $root. Run \"npm run setup\" first." >&2
    exit 1
  fi
done

if git show-ref --verify --quiet "refs/heads/$branch"; then
  git worktree add "$wt" "$branch"
else
  git worktree add -b "$branch" "$wt" "$base"
fi

for dir in "." "docs"; do
  if ! cmp -s "$root/$dir/package-lock.json" "$wt/$dir/package-lock.json"; then
    echo "Error: $dir/package-lock.json differs from root. Run \"npm run setup\" inside $wt." >&2
    exit 1
  fi
  cp -c -R "$root/$dir/node_modules" "$wt/$dir/node_modules" 2>/dev/null \
    || cp -R "$root/$dir/node_modules" "$wt/$dir/node_modules"
done

echo "Created worktree $wt on branch $branch."
