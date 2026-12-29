#!/usr/bin/env bash
# points: 3
# desc: /opt/course/30/cpu-pod.txt names the tier=batch Pod that uses the most CPU
# expected: none — the name of the Pod is generated, and which one is busy is new
#           on every seed.
set -uo pipefail
. /banks/_lib/checks.sh

f=/opt/course/30/cpu-pod.txt
[ -f "$f" ] || {
  echo "$f not found"
  show_why "The answer is a file on the instance, and nothing exists at that path."
  exit 1
}

# What the seed made busy, as name.namespace, and the Pod it runs as now.
busy=$(kubectl -n circinus get secret load -o jsonpath='{.data.busy}' 2>/dev/null | base64 -d 2>/dev/null)
want=$(kubectl -n "${busy#*.}" get pod -l "app=${busy%.*},tier=batch" -o jsonpath='{.items[*].metadata.name}' 2>/dev/null)
[ -n "$busy" ] && [ -n "$want" ] || {
  echo "the batch Pods this question is about are gone"
  show_actual text "$(kubectl get pod -A -l tier=batch 2>/dev/null)"
  show_why "The answer is compared with the Pods in the cluster. The question asks for nothing to be changed or deleted."
  exit 1
}

got=$(file_text "$f")

crit 3 "the busiest Pod of the batch team" \
  "$f holds '$(printf '%s' "$got" | head -c 120)', which is not the name of the busiest tier=batch Pod" \
  "kubectl top pod shows what Pods use now. Look in every Namespace with -A, keep to the label with -l tier=batch, and sort with --sort-by=cpu. The file takes the name alone, without the Namespace or the numbers." \
  -- has_name "$want" "$got"

crit_all_passed || {
  show_actual text "$(printf 'in the file:\n%s\n\nmeasured now:\n%s' "$(head -c 500 "$f")" \
    "$(kubectl top pod -A -l tier=batch --sort-by=cpu --request-timeout=10s 2>&1)")"
  show_why "$(crit_why)"
}
report "busiest Pod found"
