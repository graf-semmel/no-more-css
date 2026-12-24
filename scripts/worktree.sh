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

donor="$root"
if git show-ref --verify --quiet "refs/heads/$base"; then
  current_wt=""
  while IFS= read -r line; do
    if [[ "$line" == "worktree "* ]]; then
      current_wt="${line#worktree }"
    elif [[ "$line" == "branch refs/heads/$base" && -n "$current_wt" ]]; then
      if [[ -f "$current_wt/node_modules/.package-lock.json" && -f "$current_wt/docs/node_modules/.package-lock.json" ]]; then
        donor="$current_wt"
      fi
      break
    elif [[ -z "$line" ]]; then
      current_wt=""
    fi
  done < <(git worktree list --porcelain)
fi

for dir in "." "docs"; do
  if [[ ! -f "$donor/$dir/node_modules/.package-lock.json" ]]; then
    echo "Error: missing $dir/node_modules in $donor. Run \"npm run setup\" first." >&2
    exit 1
  fi
done

if git show-ref --verify --quiet "refs/heads/$branch"; then
  git worktree add "$wt" "$branch"
else
  git worktree add -b "$branch" "$wt" "$base"
fi

for dir in "." "docs"; do
  if ! cmp -s "$donor/$dir/package-lock.json" "$wt/$dir/package-lock.json"; then
    echo "Error: $dir/package-lock.json differs from $donor. Run \"npm run setup\" inside $wt." >&2
    exit 1
  fi
  cp -c -R "$donor/$dir/node_modules" "$wt/$dir/node_modules" 2>/dev/null \
    || cp -R "$donor/$dir/node_modules" "$wt/$dir/node_modules"
done

echo "Created worktree $wt on branch $branch (node_modules cloned from $donor)."
