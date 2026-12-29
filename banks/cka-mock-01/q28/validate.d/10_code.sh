#!/usr/bin/env bash
# points: 3
# desc: /opt/course/28/error-code holds the code gateway printed before it stopped, alone
# expected: none — the code is new on every seed, so no committed document can
#           hold it.
set -uo pipefail
. /banks/_lib/checks.sh

f=/opt/course/28/error-code
[ -f "$f" ] || {
  echo "$f not found"
  show_why "The answer is a file on the instance, and nothing exists at that path."
  exit 1
}

seed=$(kubectl -n eridanus get secret gateway-boot -o json 2>/dev/null \
  | jq -r '.data.seed // "" | @base64d' 2>/dev/null)
[ -n "$seed" ] || {
  echo "the objects this question seeded are gone from Namespace eridanus"
  show_why "The question asks for nothing in the Namespace to be changed or deleted, and the code is checked against what was seeded there."
  exit 1
}

# The same line the init container of the Pod runs, see setup.sh.
code=GW-$(printf '%s' "$seed" | sha256sum | cut -c1-8 | tr a-f A-F)
got=$(file_text "$f")

crit 3 "holds the error code and nothing else" \
  "$f reads '$(printf '%s' "$got" | head -c 120)', which is not the error code on its own" \
  "gateway printed the code just before it failed. By default kubectl logs shows the container that is up now; --previous shows the one before it. The file takes the code alone, without the rest of the line." \
  -- [ "$got" = "$code" ]

crit_all_passed || {
  show_actual text "$(head -c 1000 "$f")"
  show_why "$(crit_why)"
}
report "error code recorded"
