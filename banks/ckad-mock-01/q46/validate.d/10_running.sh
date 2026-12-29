#!/usr/bin/env bash
# points: 3
# desc: both replicas of intake are Ready and run as user 10001
# expected: none — whether the Pods are Ready is written by the cluster, and the
#           one value asked for here, a user ID, is named in the message.
set -uo pipefail
. /banks/_lib/checks.sh

NS=ara

deploy=$(kubectl -n "$NS" get deploy intake -o json 2>/dev/null)
[ -n "$deploy" ] || {
  echo "Deployment intake not found in Namespace ${NS}"
  show_why "The Deployment is there from the start. The task changes it and does not replace it under another name."
  exit 1
}

users=$(printf '%s' "$deploy" | jq -c '.spec.template.spec as $p
  | [ (($p.initContainers // []) + $p.containers)[]
      | {name, runAsUser: (.securityContext.runAsUser // $p.securityContext.runAsUser // null)} ]' 2>/dev/null)
same=$(printf '%s' "$deploy" | jq -r '.spec.template.spec
  | [ (.initContainers // [] | .[] | "init", .name, .image, .command[]?),
      (.containers[] | .name, .image, .command[]?) ] | join("|")' 2>/dev/null)
want='init|prepare|busybox:1.37|sh|-c|echo ready > /work/state|intake|busybox:1.37|sh|-c|cat /work/state && exec sleep infinity'
replicas=$(printf '%s' "$deploy" | jq -r '.spec.replicas')
updated=$(printf '%s' "$deploy" | jq -r '.status.updatedReplicas // 0')
ready=$(printf '%s' "$deploy" | jq -r '.status.readyReplicas // 0')

# The last events, without those of a ReplicaSet that an edit has replaced.
events() {
  local old
  old=$(kubectl -n "$NS" get rs -o jsonpath='{.items[?(@.spec.replicas==0)].metadata.name}' 2>/dev/null)
  kubectl -n "$NS" get events -o json 2>/dev/null | jq -r --arg old "$old" '
    [ .items[] | select(.involvedObject.name as $n | $old | split(" ") | index($n) | not) ]
    | sort_by(.lastTimestamp // .eventTime) | .[-3:][]
    | "\(.involvedObject.kind) \(.involvedObject.name): \(.message)"' 2>/dev/null \
    | sed 's/), /),\n  /g; s/: allowPriv/:\n  allowPriv/'
}

evidence() {
  show_actual text "$(printf 'user IDs in the Deployment: %s\n\n' "$users"
    kubectl -n "$NS" get deploy,rs,pod 2>/dev/null
    printf '\n'
    events)"
  show_why "$1"
}

[ "$same" = "$want" ] || {
  echo "the containers of intake are not the ones the task started with"
  evidence "Names, images and commands were to stay as they are, the init container prepare included."
  exit 1
}

both_ready() { [ "$replicas" = 2 ] && [ "$updated" = 2 ] && [ "$ready" = 2 ]; }
all_10001() { [ "$(printf '%s' "$users" | jq 'all(.[]; .runAsUser == 10001)')" = true ]; }

why_ready="No Pods at all means they are still refused: the events of the ReplicaSet say by which rule. Pods in CreateContainerConfigError were let in and then not started, which is what happens when runAsNonRoot is true and the image starts as root."
[ "$replicas" = 2 ] || why_ready="The task asks for both replicas, and the Deployment now asks for ${replicas}. spec.replicas has to stay at 2."

crit 2 "both replicas are Ready" \
  "${ready} of ${replicas} replicas are Ready, want 2 of 2" \
  "$why_ready" \
  -- both_ready

crit 1 "every container runs as user 10001" \
  "not every container of intake runs as user 10001: ${users}" \
  "runAsUser in the securityContext of the Pod holds for all of its containers, the init container too. In the securityContext of one container it holds for that one only." \
  -- all_10001

crit_all_passed || evidence "$(crit_why)"
report "intake runs"
