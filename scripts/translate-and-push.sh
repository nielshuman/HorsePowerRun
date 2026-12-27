#!/usr/bin/env bash
# Translate the newest version of the branch and push the result.
# Always starts from the branch tip, not from the commit that triggered the run,
# and copes with people pushing while the translation is running.
set -euo pipefail

if [ -z "${CI:-}" ]; then
  echo "This discards local changes, so it only runs in GitHub Actions." >&2
  echo "To translate locally, use: python scripts/translate.py" >&2
  exit 1
fi

main() {
  local branch="${1:-master}" python="${PYTHON:-python3}" status

  for attempt in 1 2 3; do
    git fetch origin "$branch"
    git checkout -q -B "$branch" "origin/$branch"
    git reset -q --hard "origin/$branch"

    # Pages that did succeed are still pushed when others fail.
    status=0
    "$python" scripts/translate.py || status=$?

    git add -A -- .
    if git diff --cached --quiet; then
      echo "Nothing to commit."
      exit "$status"
    fi
    git commit -q -m "Auto-translate"

    if git push origin "HEAD:$branch"; then
      exit "$status"
    fi

    echo "Someone pushed in the meantime; putting the translations on top."
    if git pull --rebase origin "$branch" && git push origin "HEAD:$branch"; then
      exit "$status"
    fi
    git rebase --abort 2>/dev/null || true
    echo "Attempt $attempt did not work; starting again from the newest version."
  done

  echo "::error::Could not push the translations after 3 attempts."
  exit 1
}

main "$@"
