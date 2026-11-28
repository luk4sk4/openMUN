#!/usr/bin/env bash
# Secrets anywhere in the git history and high or critical advisories in production dependencies.
#
#   scripts/security/scan-repo.sh
#
# Prints one line per check and PASS (exit 0), or what failed (exit 1). Secrets are never printed:
# gitleaks runs with --redact and only rule, file, commit and line are shown.
#
# Needs git, npm (with registry access) and Docker, or a gitleaks binary of the pinned version on PATH.
# Allowed findings: test fixtures and placeholders path by path in .gitleaks.toml; single reviewed
# findings by fingerprint (commit:file:rule:line, no value) in .gitleaksignore, each with its reason.
set -uo pipefail

GITLEAKS_VERSION=8.21.2
GITLEAKS_IMAGE=zricethezav/gitleaks:v8.21.2@sha256:0e99e8821643ea5b235718642b93bb32486af9c8162c8b8731f7cbdc951a7f46

root=$(git rev-parse --show-toplevel) || { echo "FAIL not inside the repository"; exit 2; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
fail() { echo "FAIL $*"; failures=$((failures + 1)); }

# 1. Every commit of every ref. A mirror clone holds all refs and works from a worktree too (whose
#    .git is a file pointing elsewhere, so it cannot be mounted on its own).
git clone --quiet --mirror "$root" "$work/repo.git" || { echo "FAIL cannot clone the repository"; exit 2; }
cp "$root/.gitleaks.toml" "$work/gitleaks.toml"
cp "$root/.gitleaksignore" "$work/gitleaksignore"
refs=$(git -C "$work/repo.git" for-each-ref | wc -l)
commits=$(git -C "$work/repo.git" rev-list --all | wc -l)
args=(detect --source /scan/repo.git --log-opts=--all --config /scan/gitleaks.toml --gitleaks-ignore-path /scan/gitleaksignore
  --redact --no-banner
  --report-format json --report-path /scan/leaks.json --exit-code 0)
if command -v gitleaks >/dev/null && gitleaks version 2>/dev/null | grep -q "$GITLEAKS_VERSION"; then
  (cd "$work" && gitleaks "${args[@]//\/scan/$work}" >/dev/null 2>"$work/gitleaks.err")
elif command -v docker >/dev/null; then
  # The mounted repository belongs to another user than the container's: tell git it is safe.
  docker run --rm --user "$(id -u):$(id -g)" -v "$work:/scan" \
    -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
    "$GITLEAKS_IMAGE" "${args[@]}" >/dev/null 2>"$work/gitleaks.err"
else
  echo "FAIL gitleaks: install Docker or gitleaks $GITLEAKS_VERSION"; exit 2
fi
if [ ! -s "$work/leaks.json" ]; then
  tail -5 "$work/gitleaks.err"
  fail "gitleaks did not run"
else
  leaks=$(node -e '
    const leaks = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const l of leaks) console.log(`  ${l.RuleID}  ${l.File}:${l.StartLine}  ${l.Date.slice(0, 10)}  fingerprint ${l.Fingerprint}`);
    process.exitCode = leaks.length ? 1 : 0;' "$work/leaks.json")
  if [ -n "$leaks" ]; then
    fail "secrets: $(echo "$leaks" | wc -l) unallowlisted findings in $commits commits of $refs refs (values redacted)"
    echo "$leaks" | sort | uniq
  else
    echo "ok   secrets: none outside the allowlist in $commits commits of $refs refs"
  fi
fi

# 2. Advisories of high or critical severity in what ships (devDependencies excluded).
for dir in . backend/luax; do
  if (cd "$root/$dir" && npm audit --omit=dev --audit-level=high >"$work/audit.txt" 2>&1); then
    echo "ok   npm audit $dir: no high or critical advisory"
  else
    fail "npm audit $dir: high or critical advisories"
    grep -E '^[^ ].*  |^Severity|^[0-9]+ vulnerabilit' "$work/audit.txt" | sed 's/^/  /'
  fi
done

if [ "$failures" -eq 0 ]; then echo PASS; else echo "$failures check(s) failed"; exit 1; fi
