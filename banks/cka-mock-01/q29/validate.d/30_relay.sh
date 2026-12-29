#!/usr/bin/env bash
# points: 2
# desc: the node carries site=edge and both Pods of relay run on it
# expected: none — where Pods run is written by the scheduler, and the one value
#           the candidate sets, a label, is named in the message.
set -uo pipefail
. /banks/_lib/checks.sh

AUX=/home/candidate/.kube/aux-join
NS=vulpecula
NODE=aux-join-worker

kaux() { kubectl --kubeconfig "$AUX" --request-timeout=5s "$@" 2>/dev/null; }

deploy=$(kaux -n "$NS" get deploy relay -o json \
  | jq -c '.spec.template.spec as $p
      | {replicas: .spec.replicas, nodeSelector: $p.nodeSelector, nodeName: $p.nodeName,
         tolerations: $p.tolerations, commands: [$p.containers[].command]}' 2>/dev/null)
label=$(kaux get node "$NODE" -o json | jq -r '.metadata.labels.site // ""' 2>/dev/null)
pods=$(kaux -n "$NS" get pod -l app=relay -o json \
  | jq -c '[ .items[]? | select(.metadata.deletionTimestamp == null)
             | {node: (.spec.nodeName // null), phase: .status.phase,
                ready: ([ .status.conditions[]? | select(.type == "Ready") | .status ] | join(""))} ]' 2>/dev/null)

evidence() {
  show_actual json "$(jq -n --arg n "$NODE" --arg l "$label" \
    --argjson d "${deploy:-null}" --argjson p "${pods:-null}" \
    '{("label site of " + $n): $l, "Deployment relay": $d, "Pods of relay": $p}')"
  show_why "$1"
}

[ -n "$deploy" ] || {
  echo "Deployment relay not found in Namespace ${NS} of aux-join"
  evidence "The task leaves the Deployment as it is. It is read from the aux-join cluster through ~/.kube/aux-join, so a cluster that does not answer ends here too."
  exit 1
}

# Each of these is a way to get the Pods running without the node the task asks for.
[ "$deploy" = '{"replicas":2,"nodeSelector":{"site":"edge"},"nodeName":null,"tolerations":null,"commands":[["sleep","infinity"]]}' ] || {
  echo "Deployment relay was changed: want 2 replicas, nodeSelector site=edge and nothing else about where it runs"
  evidence "The node is what has to fit here, not the Deployment. relay asks for a node with site=edge on purpose."
  exit 1
}

running=$(printf '%s' "${pods:-[]}" \
  | jq --arg n "$NODE" '[ .[] | select(.node == $n and .ready == "True") ] | length' 2>/dev/null)

crit 1 "the node has the label site=edge" \
  "label site of ${NODE} is '${label}', want 'edge'" \
  "kubectl label sets it on the Node object. The scheduler compares this label with the nodeSelector of the Pods." \
  -- [ "$label" = edge ]

crit 1 "both Pods of relay run on it" \
  "${running:-0} of 2 Pods of relay are Ready on ${NODE}" \
  "The Pods wait as Pending until a node with the label is Ready. A Pod that is there but not Ready is still starting: describe it to see on what." \
  -- [ "${running:-0}" = 2 ]

crit_all_passed || evidence "$(crit_why)"
report "relay runs on ${NODE}"
