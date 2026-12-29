#!/usr/bin/env bash
# points: 2
# desc: the volume that ledger-data uses is kept when the claim is deleted
# expected: none — one field on a volume that was there already, and the message
#           names the value it has now.
set -uo pipefail
. /banks/_lib/checks.sh

NS=indus

vol=$(kubectl -n "$NS" get pvc ledger-data -o jsonpath='{.spec.volumeName}' 2>/dev/null)
phase=$(kubectl -n "$NS" get pvc ledger-data -o jsonpath='{.status.phase}' 2>/dev/null)
prepared() { [ "$phase" = Bound ] && case "$vol" in indus-disk-a|indus-disk-b) true ;; *) false ;; esac; }
prepared || {
  echo "ledger-data uses none of the two prepared volumes"
  show_actual text "$(kubectl get pv 2>/dev/null; kubectl -n "$NS" get pvc 2>&1)"
  show_why "This check looks at the volume behind the claim, so the claim has to be bound to one of the prepared volumes first."
  exit 1
}
policy=$(kubectl get pv "$vol" -o jsonpath='{.spec.persistentVolumeReclaimPolicy}' 2>/dev/null)

crit 2 "the volume outlives its claim" \
  "$vol has the reclaim policy ${policy:-unknown}" \
  "The reclaim policy of the volume decides what happens after its claim is gone. Delete tells the cluster to remove the volume and the storage behind it. Retain keeps both. It can be changed on a volume that is in use." \
  -- [ "$policy" = Retain ]

crit_all_passed || {
  show_actual text "$(kubectl get pv 2>/dev/null)"
  show_why "$(crit_why)"
}
report "$vol stays when its claim is deleted"
