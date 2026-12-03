#!/usr/bin/env bash
# Nightly push of the hifz.my repo to GitHub (cron, 00:00 Asia/Kuala_Lumpur).
# Commits only when the tree is dirty and the staged set passes the guards,
# then pushes HEAD to origin master. Every log line starts with an ISO timestamp.
set -Eeuo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/home/ubuntu/hifz-full
LOCK=/tmp/hifz-nightly-push.lock
MAX_STAGED_DELETIONS=5
STEP=startup

cd "$REPO"

log() { printf '%s %s\n' "$(date -Is)" "$*"; }

# Timestamp every line of git output; pipefail keeps git's own exit status.
run() { "$@" 2>&1 | while IFS= read -r line; do log "    $line"; done; }

# Stdout goes to OUT; stderr is timestamped.
capture() {
  local out=$1
  shift
  "$@" > "$out" 2> >(while IFS= read -r line; do log "    $line"; done)
}

TMPD=$(mktemp -d)
STAGED_PENDING=0

on_error() { log "ERROR: ${STEP} failed (exit $1, line $2)"; }

on_exit() {
  local status=$?
  if [ "$STAGED_PENDING" -eq 1 ]; then
    if run git reset -q; then
      log "ABORT: ${STEP} did not finish, staged set unstaged, nothing committed"
    else
      log "ERROR: reset failed, staged files may remain"
    fi
  fi
  rm -rf "$TMPD"
  exit "$status"
}
trap 'on_error $? $LINENO' ERR
trap on_exit EXIT

# Lock: a second run while one is active exits cleanly.
STEP="lock"
exec 9>"$LOCK"
if ! flock -n 9; then
  log "SKIP: another nightly-push run holds $LOCK"
  exit 0
fi

# Merge, rebase or cherry-pick in progress: leave the repo alone.
STEP="state check"
for marker in MERGE_HEAD CHERRY_PICK_HEAD rebase-merge rebase-apply; do
  if [ -e "$(git rev-parse --git-path "$marker")" ]; then
    log "SKIP: $marker present, a merge, rebase or cherry-pick is in progress"
    exit 0
  fi
done

STEP="branch check"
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

# Content guard. Patterns are extended regexes; the [x] and [_] classes keep
# literal tokens out of this file so the guard never matches the script itself.
SECRET_PATTERNS=(
  'AKIA[0-9A-Z]{16}'
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'ghp_[A-Za-z0-9]{36}'
  'github_pat[_]'
  'sk-[A-Za-z0-9]{20,}'
  'xox[baprs]-'
  'GOCSP[X]-'
  'AIza[0-9A-Za-z_-]{35}'
  '[sr]k_live_[A-Za-z0-9]{16,}'
  '[sr]k_test_[A-Za-z0-9]{16,}'
  'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.'
)
# Case-insensitive: generic credential assignments such as api_key = "..." or password: '...'.
CI_PATTERNS=(
  "(api[_-]?key|secret|password|token)[\"']?[[:space:]]*[:=][[:space:]]*[\"'][^\"']{12,}"
)

# scan_diff GREP_FLAGS PATTERN...: returns 0 with HIT set on the first match,
# 1 when nothing matches. Any grep error other than "no match" fails closed.
scan_diff() {
  local gflag=$1 p rc
  shift
  for p in "$@"; do
    rc=0
    grep "$gflag" -e "$p" "$TMPD/diff" || rc=$?
    case $rc in
      0) HIT=$p; return 0 ;;
      1) ;;
      *) log "ERROR: guard: grep failed (exit $rc)"; exit 1 ;;
    esac
  done
  return 1
}

if [ -n "$(git status --porcelain)" ]; then
  STEP="git add"
  log "dirty tree: staging with git add -A"
  run git add -A
  STAGED_PENDING=1

  STEP="guard"
  capture "$TMPD/staged" git diff --cached --no-renames --name-only -z
  capture "$TMPD/diff" git diff --cached
  capture "$TMPD/deleted" git diff --cached --no-renames --name-only --diff-filter=D -z

  REASON=""
  while IFS= read -r -d '' f; do
    if is_sensitive_path "$f"; then
      REASON="sensitive path staged: $f"
      break
    fi
  done < "$TMPD/staged"

  if [ -z "$REASON" ] && scan_diff -qE "${SECRET_PATTERNS[@]}"; then
    REASON="staged diff matches secret pattern: $HIT"
  fi
  if [ -z "$REASON" ] && scan_diff -qiE "${CI_PATTERNS[@]}"; then
    REASON="staged diff matches credential assignment pattern: $HIT"
  fi

  if [ -z "$REASON" ]; then
    DEL=$(tr -cd '\0' < "$TMPD/deleted" | wc -c)
    if [ "$DEL" -gt "$MAX_STAGED_DELETIONS" ]; then
      REASON="$DEL files staged as deleted (limit $MAX_STAGED_DELETIONS)"
    fi
  fi

  if [ -n "$REASON" ]; then
    run git reset -q
    STAGED_PENDING=0
    log "ERROR: guard: $REASON. Staged set reset, nothing committed."
    exit 1
  fi

  STEP="commit"
  if git diff --cached --quiet; then
    log "nothing staged after add"
    STAGED_PENDING=0
  else
    run git commit -q -m "chore: nightly sync $(date +%F)"
    STAGED_PENDING=0
    log "committed $(git rev-parse --short HEAD)"
  fi
fi

STEP="fetch"
run git fetch origin master

STEP="compare"
BEHIND=$(git rev-list --count HEAD..origin/master)
AHEAD=$(git rev-list --count origin/master..HEAD)
if [ "$BEHIND" -gt 0 ]; then
  log "local is behind or diverged (behind=$BEHIND ahead=$AHEAD): pull --rebase origin master"
  STEP="pull --rebase"
  if ! run git pull --rebase origin master; then
    if [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; then
      STEP="rebase --abort"
      run git rebase --abort || log "ERROR: rebase --abort failed, repository may need manual cleanup"
    fi
    log "ERROR: pull --rebase failed"
    exit 1
  fi
fi

STEP="compare"
PENDING=$(git rev-list --count origin/master..HEAD)
if [ "$PENDING" -eq 0 ]; then
  log "no changes"
  exit 0
fi

OLD=$(git rev-parse --short origin/master)
NEW=$(git rev-parse --short HEAD)
STEP="push"
log "pushing $PENDING commit(s)"
run git push origin HEAD:master
log "pushed $OLD..$NEW to origin master"
