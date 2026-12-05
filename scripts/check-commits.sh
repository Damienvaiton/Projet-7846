#!/bin/sh
# Fails when a commit subject between two revisions is not a Conventional Commit.
# Usage: check-commits.sh <base> <head>
set -eu

base=$1
head=$2
pattern='^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: .+'

if git cat-file -e "$base^{commit}" 2>/dev/null; then
  subjects=$(git log --no-merges --format=%s "$base..$head")
else
  # New branch or rewritten history: only the last commit can be checked.
  subjects=$(git log -1 --format=%s "$head")
fi

invalid=$(printf '%s\n' "$subjects" | grep -Ev "$pattern" | grep -v '^$' || true)
if [ -n "$invalid" ]; then
  printf 'Not Conventional Commits:\n%s\n' "$invalid"
  exit 1
fi
echo "Commit messages are valid."
