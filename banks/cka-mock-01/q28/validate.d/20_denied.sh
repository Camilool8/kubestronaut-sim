#!/usr/bin/env bash
# points: 3
# desc: /opt/course/28/denied.log holds every DENIED line of container audit, and only those, in order
# expected: none — the lines carry a batch number that is new on every seed, so
#           no committed document can hold them.
set -uo pipefail
. /banks/_lib/checks.sh

f=/opt/course/28/denied.log
[ -f "$f" ] || {
  echo "$f not found"
  show_why "The answer is a file on the instance, and nothing exists at that path."
  exit 1
}

trim() { tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' | grep -v '^$'; }

want=$(kubectl -n eridanus logs deploy/settlement -c audit --request-timeout=10s 2>/dev/null \
  | grep -w DENIED | trim)
[ -n "$want" ] || {
  echo "container audit of Deployment settlement has no log to compare against"
  show_actual text "$(kubectl -n eridanus get deploy,pod 2>/dev/null)"
  show_why "The file is compared with what audit has logged. The question asks for nothing in the Namespace to be changed or deleted."
  exit 1
}

got=$(trim < "$f")

same_lines() { [ "$(printf '%s\n' "$got" | sort)" = "$(printf '%s\n' "$want" | sort)" ]; }
in_order() { [ "$got" = "$want" ]; }

crit 2 "every DENIED line, and no other" \
  "$f does not hold exactly the DENIED lines of container audit" \
  "The file takes the lines of audit that hold DENIED in capitals, as they were printed: no timestamps, no prefix, no line numbers. A search that ignores case also picks up a line that was allowed." \
  -- same_lines

crit 1 "in the order they were logged" \
  "$f does not hold those lines in the order audit logged them" \
  "A filter keeps the order of the log. The order is graded once the set of lines is right." \
  -- in_order

crit_all_passed || {
  show_actual text "$(head -c 2000 "$f")"
  show_why "$(crit_why)"
}
report "denied lines recorded"
