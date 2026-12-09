#!/usr/bin/env bash
# Prints the contributor leaderboard as Markdown.
# A merged PR into develop scores the points of its "level:*" label.
#
# Usage: scripts/leaderboard.sh [prs.json]
#   With no argument the PR list is fetched with gh; a file can be passed to test.
# Env: EXCLUDE_USERS  comma-separated logins that are not ranked (maintainers)
# Requires: gh (authenticated), jq
set -euo pipefail

EXCLUDE_USERS="${EXCLUDE_USERS:-Sathufit,AuthnSapuarachchi,pawan-live}"

if [[ -n "${1:-}" ]]; then
  prs=$(cat "$1")
else
  prs=$(gh pr list --state merged --base develop --limit 1000 \
    --json number,url,author,labels,mergedAt)
fi

# Profile links are used instead of @mentions so updates do not notify people.
jq -r --arg exclude "$EXCLUDE_USERS" --arg today "$(date -u +%Y-%m-%d)" '
  {"level:starter": 5, "level:easy": 10, "level:intermediate": 20, "level:advanced": 40} as $points
  | ($exclude | ascii_downcase | gsub(" "; "") | split(",")) as $skip
  | [ .[]
      | select(.author.is_bot != true)
      | select((.author.login | ascii_downcase) as $a | $skip | index($a) | not)
      # One score per PR: the highest level label, if it has several.
      | . + {score: ([.labels[].name | $points[.] // empty] | max)}
      | select(.score != null) ]
  | group_by(.author.login)
  | map({
      who: .[0].author.login,
      total: (map(.score) | add),
      count: length,
      reached: (map(.mergedAt) | max),
      links: (sort_by(.mergedAt) | map("[#\(.number)](\(.url))") | join(" "))
    })
  # Highest points first; on a tie, whoever got there earlier.
  | sort_by([-.total, .reached])
  | "## Contributor leaderboard",
    "",
    (if length == 0 then
       "No scored contributions yet. Pick an open issue and claim the first spot!"
     else
       "| Rank | Contributor | Points | Merged PRs | Pull requests |",
       "|---|---|---|---|---|",
       (to_entries[]
         | "| \(.key + 1) | [\(.value.who)](https://github.com/\(.value.who)) | \(.value.total) | \(.value.count) | \(.value.links) |")
     end),
    "",
    "### How to score",
    "",
    "A pull request scores when it is merged into `develop`. The reviewer sets its level.",
    "",
    "| Level | Points |",
    "|---|---|",
    ($points | to_entries[] | "| `\(.key)` | \(.value) |"),
    "",
    "_Updated automatically. Last run: \($today) (UTC)._"
' <<<"$prs"
