#!/usr/bin/env bash
# points: 3
# desc: ledger is back on the last revision that worked, with all 3 replicas ready on it
# expected: none — this grades a rollback, an event in the rollout history, and
#           whether the rollout of the live template has finished. Both are
#           readings of the cluster rather than a document the candidate wrote.
set -uo pipefail
. /banks/_lib/checks.sh

evidence() {
  show_actual text "$(kubectl -n carina rollout history deploy/ledger 2>/dev/null
    echo
    kubectl -n carina get deploy,rs,pod -o wide 2>/dev/null)"
  show_why "$1"
}

dep=$(kubectl -n carina get deploy ledger -o json 2>/dev/null) || dep=''
[ -n "$dep" ] || {
  echo "no Deployment named ledger in Namespace carina"
  show_actual text "$(kubectl -n carina get deploy 2>/dev/null)"
  show_why "The task is to roll this Deployment back. Deleting it takes the rollout history with it, and a new Deployment of the same name has no earlier revision to return to."
  exit 1
}

field() { printf '%s' "$dep" | jq -r "$1"; }
app='(.spec.template.spec.containers[] | select(.name == "app"))'
img=$(field "$app | .image")
port=$(field "$app | .readinessProbe.httpGet.port // \"none\"")
path=$(field "$app | .readinessProbe.httpGet.path // \"none\"")
want=$(field '.spec.replicas')
total=$(field '.status.replicas // 0')
updated=$(field '.status.updatedReplicas // 0')
ready=$(field '.status.readyReplicas // 0')
current=$(field '(.status.observedGeneration // 0) >= .metadata.generation')

# Revision 1 runs nginx:1.27-alpine and revision 2 nginx:1.29-alpine; revision 3
# differs from 2 only in the port its readiness probe asks.
restored() {
  [ "$img" = nginx:1.29-alpine ] && [ "$path" = / ] && { [ "$port" = 80 ] || [ "$port" = http ]; }
}

# An untouched environment also shows 3 ready replicas, the old ones, so the
# count alone says nothing: every Pod has to be on the live template.
rolled_out() {
  restored && [ "$current" = true ] && [ "$want" = 3 ] \
    && [ "$total" = 3 ] && [ "$updated" = 3 ] && [ "$ready" = 3 ]
}

crit 2 "the template is the one of the last revision that worked" \
  "container app has image '$img' and probes '$path' on port '$port', want nginx:1.29-alpine probing / on port 80" \
  "Revision 2 is the last one that worked: it runs nginx:1.29-alpine and probes port 80. Revision 1 also worked but runs the older nginx:1.27-alpine. Revision 3 has the right image and a readiness probe on a port where nothing listens." \
  -- restored

crit 1 "all 3 replicas run the live template and are ready" \
  "replicas=$want, Pods=$total, up to date=$updated, ready=$ready; want 3 of each on the template of revision 2" \
  "A hung rolling update can show 3 ready Pods that all belong to the release before. status.updatedReplicas counts the Pods made from the live template, and that is the number that has to reach 3." \
  -- rolled_out

crit_all_passed || evidence "$(crit_why)"
report "ledger is back on revision 2's template, 3/3 ready"
