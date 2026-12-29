#!/usr/bin/env bash
# points: 3
# desc: aux-join-worker is a Ready worker node of the aux-join cluster
# expected: none — a node's Ready condition is written by its kubelet and the
#           node object by the join, so there is no manifest of the candidate's
#           to compare with.
set -uo pipefail
. /banks/_lib/checks.sh

AUX=/home/candidate/.kube/aux-join
NODE=aux-join-worker

nodes=$(kubectl --kubeconfig "$AUX" --request-timeout=5s get nodes -o json 2>/dev/null \
  | jq '[ .items[]?
          | {name: .metadata.name,
             controlPlane: ((.metadata.labels // {}) | has("node-role.kubernetes.io/control-plane")),
             ready: ([ .status.conditions[]? | select(.type == "Ready") | .status ] | join("")),
             message: ([ .status.conditions[]? | select(.type == "Ready") | .message ] | join(""))} ]' 2>/dev/null)

evidence() {
  show_actual json "${nodes:-null}"
  show_why "$1"
}

[ -n "$nodes" ] && [ "$nodes" != "[]" ] || {
  echo "the aux-join cluster did not answer"
  evidence "This is read from the aux-join cluster through ~/.kube/aux-join, and no node came back. The cluster is down or was deleted, so nothing about the join can be judged. The task adds a machine to the cluster that is there and does not rebuild it."
  exit 1
}

node=$(printf '%s' "$nodes" | jq -c --arg n "$NODE" '.[] | select(.name == $n)' 2>/dev/null)
[ -n "$node" ] || {
  echo "aux-join has no node named ${NODE} (found: $(printf '%s' "$nodes" | jq -r '[.[].name] | join(", ")'))"
  evidence "A machine becomes a node when kubeadm join runs on it with a token of the cluster. Its kubelet then registers under the machine's own hostname, unless --node-name says otherwise."
  exit 1
}

ready() { [ "$(printf '%s' "$node" | jq -r .ready)" = True ]; }
worker() { [ "$(printf '%s' "$node" | jq -r .controlPlane)" = false ]; }

crit 2 "the node is Ready" \
  "${NODE} is registered but not Ready" \
  "The node is in the cluster, but its kubelet does not report it as healthy. The message of the Ready condition says why. A kubelet that is not running shows up here too, about 40 seconds after it stops." \
  -- ready

crit 1 "it joined as a worker" \
  "${NODE} has the control-plane role, want a worker" \
  "kubeadm join with --control-plane adds one more control plane. Without that flag the machine becomes a worker." \
  -- worker

crit_all_passed || evidence "$(crit_why)"
report "${NODE} joined aux-join"
