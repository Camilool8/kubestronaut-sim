#!/usr/bin/env bash
# points: 1
# desc: the Pod of ledger is Ready and writes to the claim ledger-data
# expected: none — the Deployment was given and stays as it is; what counts is
#           that its Pod runs.
set -uo pipefail
. /banks/_lib/checks.sh

NS=indus

dep=$(kubectl -n "$NS" get deploy ledger -o json 2>/dev/null)
[ -n "$dep" ] || {
  echo "no Deployment ledger in Namespace $NS"
  show_actual text "$(kubectl -n "$NS" get deploy,pod 2>&1)"
  show_why "The Deployment was there already and only waited for its volume."
  exit 1
}
ready=$(jq -r '.status.readyReplicas // 0' <<< "$dep")
unchanged() {
  jq -e '.spec.replicas == 1 and (.spec.template.spec
    | (.volumes == [{name: "data", persistentVolumeClaim: {claimName: "ledger-data"}}])
      and ([.containers[].volumeMounts[]? | select(.name == "data") | .mountPath] == ["/var/lib/ledger"])
      and ([.containers[].image] == ["busybox:1.37"])
      and (.containers[0].command[2] // "" | contains("/var/lib/ledger/entries")))' <<< "$dep" >/dev/null
}
vol=$(kubectl -n "$NS" get pvc ledger-data -o jsonpath='{.spec.volumeName}' 2>/dev/null)
prepared() { case "$vol" in indus-disk-a|indus-disk-b) true ;; *) false ;; esac; }
works() { unchanged && prepared && [ "$ready" = 1 ]; }
problem() {
  if ! unchanged; then
    echo "the Deployment ledger is not as it was: 1 replica, its image and command, and claim ledger-data at /var/lib/ledger"
  elif [ "$ready" != 1 ]; then
    echo "ledger has $ready Ready Pods, not 1"
  else
    echo "ledger runs on ${vol:-no volume}, which is not one of the prepared volumes"
  fi
}

crit 1 "ledger runs on its claim" \
  "$(problem)" \
  "The Pod starts by itself once its claim is bound. If you scaled the Deployment down on the way, scale it back to 1." \
  -- works

crit_all_passed || {
  show_actual text "$(kubectl -n "$NS" get deploy,pod,pvc 2>&1; echo; kubectl -n "$NS" get events --field-selector type=Warning --sort-by=.lastTimestamp 2>/dev/null | tail -5)"
  show_why "$(crit_why)"
}
report "ledger is Ready"
