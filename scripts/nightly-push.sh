#!/usr/bin/env bash
# Nightly push of the hifz.my repo to GitHub (cron, 00:00 Asia/Kuala_Lumpur).
# Commits only when the tree is dirty and the staged set passes the guards,
# then pushes HEAD to origin master. Every log line starts with an ISO timestamp.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/home/ubuntu/hifz-full
LOCK=/tmp/hifz-nightly-push.lock
MAX_STAGED_DELETIONS=5

cd "$REPO"

log() { printf '%s %s\n' "$(date -Is)" "$*"; }

# Timestamp every line of git output; pipefail keeps git's own exit status.
run() { "$@" 2>&1 | while IFS= read -r line; do log "    $line"; done; }

TMPD=$(mktemp -d)
STAGED_PENDING=0

on_error() { log "ERROR: failed at line $1"; }

on_exit() {
  local status=$?
  if [ "$STAGED_PENDING" -eq 1 ]; then
    git reset -q || true
    log "ABORT: staged set unstaged after failure, nothing committed"
  fi
  rm -rf "$TMPD"
  exit "$status"
}
trap 'on_error $LINENO' ERR
trap on_exit EXIT

# Lock: a second run while one is active exits cleanly.
exec 9>"$LOCK"
if ! flock -n 9; then
  log "SKIP: another nightly-push run holds $LOCK"
  exit 0
fi

# Merge, rebase or cherry-pick in progress: leave the repo alone.
for marker in MERGE_HEAD CHERRY_PICK_HEAD rebase-merge rebase-apply; do
  if [ -e "$(git rev-parse --git-path "$marker")" ]; then
    log "SKIP: $marker present, a merge, rebase or cherry-pick is in progress"
    exit 0
  fi
done

BRANCH=$(git symbolic-ref -q --short HEAD || true)
if [ "$BRANCH" != "master" ]; then
  log "SKIP: HEAD is detached or not on master (branch=${BRANCH:-DETACHED})"
  exit 0
fi

# Path guard: a staged path is sensitive if its basename or full path matches.
is_sensitive_path() {
  local f="$1" b="${1##*/}" pat
  for pat in '.env' '.env.*' '*.env' '*.pem' '*.key' 'id_rsa*' '*.sqlite' '*.db' '*.sqlite3' '*credentials*' '*secret*'; do
    case "$b" in $pat) return 0 ;; esac
    case "$f" in $pat) return 0 ;; esac
  done
  case "$f" in server/data/*) return 0 ;; esac
  return 1
}

# Content guard: extended regexes checked against the staged diff.
SECRET_PATTERNS=(
  'AKIA[0-9A-Z]{16}'
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'ghp_[A-Za-z0-9]{36}'
  'github_pat[_]'
  'sk-[A-Za-z0-9]{20,}'
  'xox[baprs]-'
  'GOCSP[X]-'
  'AIza[0-9A-Za-z_-]{35}'
)

if [ -n "$(git status --porcelain)" ]; then
  log "dirty tree: staging with git add -A"
  git add -A
  STAGED_PENDING=1

  git diff --cached --no-renames --name-only -z > "$TMPD/staged"
  git diff --cached > "$TMPD/diff"
  git diff --cached --no-renames --name-only --diff-filter=D -z > "$TMPD/deleted"

  REASON=""
  while IFS= read -r -d '' f; do
    if is_sensitive_path "$f"; then
      REASON="sensitive path staged: $f"
      break
    fi
  done < "$TMPD/staged"

  if [ -z "$REASON" ]; then
    for p in "${SECRET_PATTERNS[@]}"; do
      rc=0
      grep -qE -e "$p" "$TMPD/diff" || rc=$?
      if [ "$rc" -eq 0 ]; then
        REASON="staged diff matches secret pattern: $p"
        break
      fi
      if [ "$rc" -ne 1 ]; then
        REASON="secret guard error (grep exit $rc)"
        break
      fi
    done
  fi

  if [ -z "$REASON" ]; then
    DEL=$(tr -cd '\0' < "$TMPD/deleted" | wc -c)
    if [ "$DEL" -gt "$MAX_STAGED_DELETIONS" ]; then
      REASON="$DEL files staged as deleted (limit $MAX_STAGED_DELETIONS)"
    fi
  fi

  if [ -n "$REASON" ]; then
    git reset -q
    STAGED_PENDING=0
    log "ABORT: $REASON. Staged set reset, nothing committed."
    exit 1
  fi

  if git diff --cached --quiet; then
    log "nothing staged after add"
  else
    git commit -q -m "chore: nightly sync $(date +%F)"
    STAGED_PENDING=0
    log "committed $(git rev-parse --short HEAD)"
  fi
fi

run git fetch origin master

BEHIND=$(git rev-list --count HEAD..origin/master)
AHEAD=$(git rev-list --count origin/master..HEAD)
if [ "$BEHIND" -gt 0 ]; then
  log "local is behind or diverged (behind=$BEHIND ahead=$AHEAD): pull --rebase origin master"
  if ! run git pull --rebase origin master; then
    git rebase --abort 2>/dev/null || true
    log "ABORT: pull --rebase failed, rebase aborted"
    exit 1
  fi
fi

PENDING=$(git rev-list --count origin/master..HEAD)
if [ "$PENDING" -eq 0 ]; then
  log "no changes"
  exit 0
fi

OLD=$(git rev-parse --short origin/master)
NEW=$(git rev-parse --short HEAD)
log "pushing $PENDING commit(s)"
run git push origin HEAD:master
log "pushed $OLD..$NEW to origin master"
