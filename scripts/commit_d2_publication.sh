#!/usr/bin/env bash
# Both writes run inside one DII workflow concurrency group. Rebase safely
# over other sports' commits, abort rather than clobber newer DII data.
set -euo pipefail
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add data/d2-men-2026-27.json data/d2-women-2026-27.json \
    data/d2-logo-artwork-palette-2026.json data/d2-publishing-audit.json
case "$1" in
  scores)
    message="Refresh verified DII men's and women's game scores" ;;
  archive)
    message="Backfill verified DII box scores, efficiency and player data"
    if test -d data/d2-boxscores; then git add -A -- data/d2-boxscores; fi
    if test -d data/d2-players; then git add -A -- data/d2-players; fi
    git add data/d2-player-photo-evidence-2026-27.json ;;
  *) exit 2 ;;
esac
if git diff --cached --quiet; then
    echo "changed=false" >> "$GITHUB_OUTPUT"
    exit 0
fi
git commit -m "$message"
for n in 1 2 3 4; do
    if git push origin HEAD:main; then
        echo "changed=true" >> "$GITHUB_OUTPUT"
        exit 0
    fi
    git fetch origin main
    if ! GIT_EDITOR=true git rebase origin/main; then
        git rebase --abort || true
        exit 1
    fi
    sleep "$((n * 2))"
done
exit 1
