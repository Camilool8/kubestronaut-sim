#!/usr/bin/env bash
# points: 3
# desc: /opt/course/30/memory-container.txt names the container of inventory that uses the most memory
# expected: none — which container holds the memory is new on every seed.
set -uo pipefail
. /banks/_lib/checks.sh

f=/opt/course/30/memory-container.txt
[ -f "$f" ] || {
  echo "$f not found"
  show_why "The answer is a file on the instance, and nothing exists at that path."
  exit 1
}

want=$(kubectl -n circinus get secret load -o jsonpath='{.data.big}' 2>/dev/null | base64 -d 2>/dev/null)
[ -n "$want" ] || {
  echo "the seeded data of this question is gone from Namespace circinus"
  show_why "The answer is compared with what the question started with. It asks for nothing to be changed or deleted."
  exit 1
}

got=$(file_text "$f")

crit 3 "the container that uses the most memory" \
  "$f holds '$(printf '%s' "$got" | head -c 120)', which is not the container of inventory that uses the most memory" \
  "kubectl top pod adds up the containers of a Pod. With --containers it lists each one by itself. The file takes the name of the container alone." \
  -- [ "$got" = "$want" ]

crit_all_passed || {
  show_actual text "$(printf 'in the file:\n%s\n\nmeasured now:\n%s' "$(head -c 500 "$f")" \
    "$(kubectl -n circinus top pod inventory --containers --request-timeout=10s 2>&1)")"
  show_why "$(crit_why)"
}
report "container found"
