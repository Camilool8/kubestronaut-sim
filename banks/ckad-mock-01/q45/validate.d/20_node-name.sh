#!/usr/bin/env bash
# points: 2
# desc: every agent has NODE_NAME set to its own node, taken from the Pod's fields
# expected: node-name.json json
set -uo pipefail
. /banks/_lib/checks.sh

ds=$(kubectl -n musca get daemonset node-agent -o json 2>/dev/null)
# Lines of "<pod> <node>" for the ready Pods of the DaemonSet.
ready=$(kubectl -n musca get pods -o json 2>/dev/null | jq -r '.items[]?
  | select(any(.metadata.ownerReferences[]?; .kind == "DaemonSet" and .name == "node-agent"))
  | select(.metadata.deletionTimestamp == null)
  | select(any(.status.conditions[]?; .type == "Ready" and .status == "True"))
  | "\(.metadata.name) \(.spec.nodeName)"' 2>/dev/null)

field=$(printf '%s' "$ds" | jq -r 'first(.spec.template.spec.containers[]?
  | select(.name == "agent") | .env[]? | select(.name == "NODE_NAME")
  | .valueFrom.fieldRef.fieldPath) // ""' 2>/dev/null)

seen=''
wrong=''
while read -r pod node; do
  [ -n "$pod" ] || continue
  value=$(timeout 10 kubectl --request-timeout=8s -n musca exec "$pod" -c agent -- \
    printenv NODE_NAME 2>/dev/null </dev/null | tr -d '[:space:]')
  seen="${seen}${node} ${value}
"
  [ "$value" = "$node" ] || wrong="${wrong} on ${node} it reads '${value}';"
done <<< "$ready"

snapshot() {
  jq -n -S --arg field "$field" --arg seen "$seen" '{
    "NODE_NAME taken from field": (if $field == "" then null else $field end),
    "NODE_NAME inside the Pod on": ([$seen | split("\n")[] | select(. != "") | split(" ")
      | {key: .[0], value: (.[1] // "")}] | from_entries)
  }' 2>/dev/null
}

evidence() {
  show_pair json node-name.json
  show_why "$1"
}

[ -n "$ready" ] || {
  echo "no ready Pod of a DaemonSet node-agent to read NODE_NAME in"
  evidence "The value is read inside the running agents, so there has to be at least one Ready Pod of the DaemonSet."
  exit 1
}

own_node() { [ "$field" = "spec.nodeName" ] && [ -z "$wrong" ]; }

crit 2 "NODE_NAME is the Pod's own node" \
  "NODE_NAME comes from field '${field:-none}', want spec.nodeName;${wrong:- the values read match}" \
  "Every Pod of a DaemonSet is made from one template, so a typed node name is the same on all of them. env[].valueFrom.fieldRef with fieldPath spec.nodeName is filled in for each Pod." \
  -- own_node

crit_all_passed || evidence "$(crit_why)"
report "each agent knows its node"
