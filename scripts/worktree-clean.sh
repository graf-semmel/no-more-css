#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: npm run worktree:clean -- [--dry-run] [--fetch] [--base <ref>] [--force] [<branch-or-path>...]

Remove obsolete git worktrees and prune stale worktree metadata.

In sweep mode (no targets), prunes stale entries and removes clean worktrees
whose branch is merged, squash-merged, or has a [gone] upstream.

In targeted mode (one or more <branch-or-path> arguments), removes the matching
worktrees if safe and deletes their branch when obsolete or with --force.

Options:
  -n, --dry-run      Preview actions without removing or pruning anything
      --fetch        Run "git fetch --prune origin" before checking worktrees
      --base <ref>   Override base ref for merge/squash detection
  -f, --force        Allow removing dirty worktrees and unmerged target branches
  -h, --help         Show this help message
EOF
}

dry_run=0
do_fetch=0
base_override=""
force=0
targets=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    -n|--dry-run)
      dry_run=1
      shift
      ;;
    --fetch)
      do_fetch=1
      shift
      ;;
    --base)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: --base requires a ref argument." >&2
        exit 1
      fi
      base_override="$2"
      shift 2
      ;;
    -f|--force)
      force=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    --)
      shift
      while [[ $# -gt 0 ]]; do
        targets+=("$1")
        shift
      done
      ;;
    -*)
      echo "Error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      targets+=("$1")
      shift
      ;;
  esac
done

git_common_dir="$(cd "$(git rev-parse --git-common-dir)" && pwd -P)"
root="$(cd "$git_common_dir/.." && pwd -P)"
current_wt="$(cd "$(git rev-parse --show-toplevel)" && pwd -P)"

assert_worktree_metadata_writable() {
  local wt_meta="$git_common_dir/worktrees"
  if [[ ! -d "$wt_meta" ]]; then
    return 0
  fi
  local probe="$wt_meta/.worktree-clean-probe-$$"
  if ! ( : > "$probe" ) 2>/dev/null; then
    echo "Error: cannot write git worktree metadata in '$wt_meta' (read-only or sandboxed); refusing to remove worktrees partially." >&2
    exit 1
  fi
  rm -f "$probe"
}

if [[ "$do_fetch" -eq 1 ]]; then
  if [[ "$dry_run" -eq 1 ]]; then
    echo "[dry-run] Would run: git fetch --prune origin"
  else
    git fetch --prune origin
  fi
fi

base_refs=()
if [[ -n "$base_override" ]]; then
  if ! git rev-parse --verify --quiet "$base_override^{commit}" >/dev/null; then
    echo "Error: base ref '$base_override' does not exist." >&2
    exit 1
  fi
  base_refs+=("$base_override")
else
  for candidate in refs/heads/main refs/remotes/origin/main; do
    if git rev-parse --verify --quiet "$candidate^{commit}" >/dev/null; then
      base_refs+=("$candidate")
    fi
  done
  if [[ "${#base_refs[@]}" -eq 0 ]]; then
    for candidate in refs/heads/master refs/remotes/origin/master; do
      if git rev-parse --verify --quiet "$candidate^{commit}" >/dev/null; then
        base_refs+=("$candidate")
      fi
    done
  fi
fi

display_path() {
  local p="$1"
  if [[ "$p" == "$root/"* ]]; then
    printf '%s' "${p#"$root"/}"
  else
    printf '%s' "$p"
  fi
}

real_path_if_exists() {
  local p="$1"
  if [[ -d "$p" ]]; then
    (cd "$p" && pwd -P)
  else
    printf '%s' "$p"
  fi
}

detect_obsolete_reason() {
  local branch="$1"
  local ref="refs/heads/$branch"

  if ! git show-ref --verify --quiet "$ref"; then
    return 1
  fi

  local base_ref
  if [[ "${#base_refs[@]}" -gt 0 ]]; then
    for base_ref in "${base_refs[@]}"; do
      if git merge-base --is-ancestor "$ref" "$base_ref" 2>/dev/null; then
        printf '%s' "merged"
        return 0
      fi
    done

    local merge_base tree squash_commit cherry_out
    for base_ref in "${base_refs[@]}"; do
      merge_base="$(git merge-base "$base_ref" "$ref" 2>/dev/null || true)"
      if [[ -z "$merge_base" ]]; then
        continue
      fi
      tree="$(git rev-parse "$ref^{tree}" 2>/dev/null || true)"
      if [[ -z "$tree" ]]; then
        continue
      fi
      squash_commit="$(git commit-tree "$tree" -p "$merge_base" -m "_" 2>/dev/null || true)"
      if [[ -z "$squash_commit" ]]; then
        continue
      fi
      cherry_out="$(git cherry "$base_ref" "$squash_commit" 2>/dev/null || true)"
      if [[ "$cherry_out" == "- "* ]]; then
        printf '%s' "squash-merged"
        return 0
      fi
    done
  fi

  local track
  track="$(git for-each-ref --format='%(upstream:track)' "$ref" 2>/dev/null || true)"
  if [[ "$track" == "[gone]" ]]; then
    printf '%s' "remote gone"
    return 0
  fi

  return 1
}

wt_paths=()
wt_branches=()
wt_detacheds=()
wt_lockeds=()
wt_prunables=()

cur_path=""
cur_branch=""
cur_detached=0
cur_locked=0
cur_prunable=0

flush_record() {
  if [[ -n "$cur_path" ]]; then
    wt_paths+=("$cur_path")
    wt_branches+=("$cur_branch")
    wt_detacheds+=("$cur_detached")
    wt_lockeds+=("$cur_locked")
    wt_prunables+=("$cur_prunable")
  fi
  cur_path=""
  cur_branch=""
  cur_detached=0
  cur_locked=0
  cur_prunable=0
}

while IFS= read -r line || [[ -n "$line" ]]; do
  if [[ -z "$line" ]]; then
    flush_record
  elif [[ "$line" == "worktree "* ]]; then
    cur_path="${line#worktree }"
  elif [[ "$line" == "branch "* ]]; then
    cur_branch="${line#branch refs/heads/}"
  elif [[ "$line" == "detached" ]]; then
    cur_detached=1
  elif [[ "$line" == "locked"* ]]; then
    cur_locked=1
  elif [[ "$line" == "prunable"* ]]; then
    cur_prunable=1
  fi
done < <(git worktree list --porcelain)
flush_record

remove_worktree_entry() {
  local wt_path="$1"
  local wt_branch="$2"
  local wt_detached="$3"
  local reason="$4"
  local is_targeted="$5"
  local is_prunable="${6:-0}"
  local label
  local shown
  shown="$(display_path "$wt_path")"

  if [[ "$wt_detached" -eq 1 || -z "$wt_branch" ]]; then
    label="detached HEAD"
  else
    label="$wt_branch"
  fi

  local reason_suffix=""
  if [[ -n "$reason" ]]; then
    reason_suffix=" [$reason]"
  fi

  local use_safe_delete=0
  if [[ "$wt_detached" -eq 0 && -n "$wt_branch" && "$reason" == "merged" && "$force" -eq 0 ]]; then
    if git merge-base --is-ancestor "refs/heads/$wt_branch" HEAD 2>/dev/null; then
      use_safe_delete=1
    fi
  fi

  if [[ "$dry_run" -eq 1 ]]; then
    if [[ "$is_prunable" -eq 1 ]]; then
      echo "[dry-run] Would prune stale worktree $shown ($label)$reason_suffix"
    else
      echo "[dry-run] Would remove worktree $shown ($label)$reason_suffix"
    fi
    if [[ "$wt_detached" -eq 0 && -n "$wt_branch" ]]; then
      if [[ "$use_safe_delete" -eq 1 ]]; then
        echo "[dry-run] Would delete branch $wt_branch (-d)"
      elif [[ "$reason" == "merged" || "$reason" == "squash-merged" || "$reason" == "remote gone" || "$force" -eq 1 ]]; then
        echo "[dry-run] Would delete branch $wt_branch (-D)"
      else
        echo "[dry-run] Would keep unmerged branch $wt_branch (pass --force to delete)"
      fi
    fi
    return 0
  fi

  assert_worktree_metadata_writable

  if [[ "$is_prunable" -eq 1 ]]; then
    git worktree prune
    echo "Pruned stale worktree $shown ($label)$reason_suffix"
  else
    if [[ "$force" -eq 1 ]]; then
      git worktree remove --force "$wt_path"
    else
      git worktree remove "$wt_path"
    fi
    echo "Removed worktree $shown ($label)$reason_suffix"
  fi

  if [[ "$wt_detached" -eq 0 && -n "$wt_branch" ]]; then
    if [[ "$use_safe_delete" -eq 1 ]]; then
      git branch -d "$wt_branch" >/dev/null
      echo "Deleted branch $wt_branch"
    elif [[ "$reason" == "merged" || "$reason" == "squash-merged" || "$reason" == "remote gone" || "$force" -eq 1 ]]; then
      git branch -D "$wt_branch" >/dev/null
      echo "Deleted branch $wt_branch"
    elif [[ "$is_targeted" -eq 1 ]]; then
      if git branch -d "$wt_branch" >/dev/null 2>&1; then
        echo "Deleted branch $wt_branch"
      else
        echo "Kept unmerged branch $wt_branch (pass --force or run \"git branch -D $wt_branch\" to delete)"
      fi
    fi
  fi
}

if [[ "${#targets[@]}" -eq 0 ]]; then
  # Sweep mode
  acted=0

  if [[ "$dry_run" -eq 1 ]]; then
    prune_out="$(git worktree prune --dry-run -v 2>&1 || true)"
    if [[ -n "$prune_out" ]]; then
      while IFS= read -r line; do
        echo "[dry-run] $line"
      done <<< "$prune_out"
      acted=1
    fi
  else
    prune_out="$(git worktree prune -v 2>&1 || true)"
    if [[ -n "$prune_out" ]]; then
      echo "$prune_out"
      acted=1
    fi
  fi

  i=0
  while [[ "$i" -lt "${#wt_paths[@]}" ]]; do
    wt_path="${wt_paths[$i]}"
    wt_branch="${wt_branches[$i]}"
    wt_detached="${wt_detacheds[$i]}"
    wt_locked="${wt_lockeds[$i]}"
    wt_prunable="${wt_prunables[$i]}"
    i=$((i + 1))

    if [[ "$wt_prunable" -eq 1 || ! -d "$wt_path" ]]; then
      continue
    fi

    wt_real="$(real_path_if_exists "$wt_path")"
    if [[ "$wt_real" == "$root" || "$wt_real" == "$current_wt" ]]; then
      continue
    fi

    if [[ "$wt_branch" == "main" || "$wt_branch" == "master" ]]; then
      continue
    fi

    shown="$(display_path "$wt_path")"
    if [[ "$wt_locked" -eq 1 ]]; then
      if [[ "$wt_detached" -eq 1 || -z "$wt_branch" ]]; then
        echo "Skipped $shown (detached HEAD): locked"
      else
        echo "Skipped $shown ($wt_branch): locked"
      fi
      acted=1
      continue
    fi

    if [[ "$wt_detached" -eq 1 || -z "$wt_branch" ]]; then
      echo "Skipped $shown (detached HEAD): pass path explicitly to remove"
      acted=1
      continue
    fi

    reason="$(detect_obsolete_reason "$wt_branch" || true)"
    if [[ -z "$reason" ]]; then
      continue
    fi

    dirty="$(git -C "$wt_path" status --porcelain)"
    if [[ -n "$dirty" && "$force" -eq 0 ]]; then
      echo "Skipped $shown ($wt_branch) [$reason]: dirty working tree (use --force to discard)"
      acted=1
      continue
    fi

    remove_worktree_entry "$wt_path" "$wt_branch" "$wt_detached" "$reason" 0
    acted=1
  done

  if [[ "$acted" -eq 0 ]]; then
    echo "No obsolete worktrees found."
  fi
else
  # Targeted mode
  for target in "${targets[@]}"; do
    target_real="$(real_path_if_exists "$target")"
    slug_path="$root/.worktrees/${target//\//-}"
    slug_real="$(real_path_if_exists "$slug_path")"

    match_idx=-1
    i=0
    while [[ "$i" -lt "${#wt_paths[@]}" ]]; do
      wt_path="${wt_paths[$i]}"
      wt_branch="${wt_branches[$i]}"
      wt_real="$(real_path_if_exists "$wt_path")"

      if [[ "$target" == "$wt_branch" || "$target_real" == "$wt_real" || ( -d "$slug_path" && "$slug_real" == "$wt_real" ) ]]; then
        match_idx="$i"
        break
      fi
      i=$((i + 1))
    done

    if [[ "$match_idx" -lt 0 ]]; then
      echo "Error: no worktree matches '$target'." >&2
      exit 1
    fi

    wt_path="${wt_paths[$match_idx]}"
    wt_branch="${wt_branches[$match_idx]}"
    wt_detached="${wt_detacheds[$match_idx]}"
    wt_locked="${wt_lockeds[$match_idx]}"
    wt_prunable="${wt_prunables[$match_idx]}"
    wt_real="$(real_path_if_exists "$wt_path")"
    shown="$(display_path "$wt_path")"

    if [[ "$wt_real" == "$root" ]]; then
      echo "Error: refusing to remove main worktree '$shown'." >&2
      exit 1
    fi
    if [[ "$wt_real" == "$current_wt" ]]; then
      echo "Error: refusing to remove current worktree '$shown'." >&2
      exit 1
    fi
    if [[ "$wt_branch" == "main" || "$wt_branch" == "master" ]]; then
      echo "Error: refusing to remove protected branch '$wt_branch'." >&2
      exit 1
    fi
    if [[ "$wt_locked" -eq 1 ]]; then
      echo "Error: refusing to remove locked worktree '$shown'." >&2
      exit 1
    fi

    is_prunable=0
    if [[ "$wt_prunable" -eq 1 || ! -d "$wt_path" ]]; then
      is_prunable=1
    else
      dirty="$(git -C "$wt_path" status --porcelain)"
      if [[ -n "$dirty" && "$force" -eq 0 ]]; then
        echo "Error: refusing to remove dirty worktree '$shown' (use --force to discard)." >&2
        exit 1
      fi
    fi

    reason=""
    if [[ "$wt_detached" -eq 0 && -n "$wt_branch" ]]; then
      reason="$(detect_obsolete_reason "$wt_branch" || true)"
    fi

    remove_worktree_entry "$wt_path" "$wt_branch" "$wt_detached" "$reason" 1 "$is_prunable"
  done
fi
