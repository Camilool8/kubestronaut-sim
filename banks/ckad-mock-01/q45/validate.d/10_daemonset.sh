#!/usr/bin/env bash
# points: 4
# desc: DaemonSet node-agent runs one ready Pod on every node, with the stated container and labels
# expected: daemonset.json json
set -uo pipefail
. /banks/_lib/checks.sh

ds=$(kubectl -n musca get daemonset node-agent -o json 2>/dev/null)
nodes=$(kubectl get nodes -o json 2>/dev/null | jq -r '.items[].metadata.name' 2>/dev/null)
# One line per ready Pod the DaemonSet owns: the node it is on.
covered=$(kubectl -n musca get pods -o json 2>/dev/null | jq -r '.items[]?
  | select(any(.metadata.ownerReferences[]?; .kind == "DaemonSet" and .name == "node-agent"))
  | select(.metadata.deletionTimestamp == null)
  | select(any(.status.conditions[]?; .type == "Ready" and .status == "True"))
  | .spec.nodeName' 2>/dev/null)

snapshot() {
  jq -n -S --argjson ds "${ds:-null}" --arg nodes "$nodes" --arg covered "$covered" '
    ($covered | split("\n") | map(select(. != ""))) as $c
    | {
        readyPodsPerNode: ([$nodes | split("\n")[] | select(. != "") as $n
          | {key: $n, value: ([$c[] | select(. == $n)] | length)}] | from_entries),
        podLabels: (($ds.spec.template.metadata.labels // {}) | {app, tier}),
        containers: [$ds.spec.template.spec.containers[]? | {name, image}]
      }' 2>/dev/null
}

evidence() {
  show_pair json daemonset.json
  show_why "$1"
}

[ -n "$ds" ] || {
  echo "there is no DaemonSet node-agent in musca (deployments found: $(name_list "$(kubectl -n musca get deploy -o jsonpath='{.items[*].metadata.name}' 2>/dev/null)"))"
  show_actual text "$(kubectl -n musca get all -o wide 2>&1)"
  show_why "A DaemonSet keeps one Pod on each node and follows the list of nodes as it changes. A Deployment keeps a number of Pods wherever the scheduler puts them, so no replica count promises one per node."
  exit 1
}

# A template tied to host names covers the nodes of today and no node that joins
# later. Affinity terms are alternatives, so all of them have to name hosts.
pinned=$(printf '%s' "$ds" | jq -r '.spec.template.spec
  | def by_name: any((.matchExpressions[]?, .matchFields[]?);
      .operator == "In" and (.key == "kubernetes.io/hostname" or .key == "metadata.name"));
    ([.affinity.nodeAffinity.requiredDuringSchedulingIgnoredDuringExecution.nodeSelectorTerms[]?]) as $terms
  | (.nodeSelector // {} | has("kubernetes.io/hostname"))
    or (($terms | length) > 0 and all($terms[]; by_name))' 2>/dev/null)

everywhere() {
  [ "$pinned" != true ] && [ -n "$nodes" ] && [ "$(printf '%s\n' "$covered" | grep -v '^$' | sort)" = "$(printf '%s\n' "$nodes" | grep -v '^$' | sort)" ]
}
same_workload() {
  printf '%s' "$ds" | jq -e '.spec.template
    | (.metadata.labels.app == "node-agent")
      and (.metadata.labels.tier == "telemetry")
      and ((.spec.containers | length) == 1)
      and (.spec.containers | any(.name == "agent" and .image == "busybox:1.37"))' >/dev/null 2>&1
}

crit 3 "one ready Pod on every node" \
  "ready DaemonSet Pods are on: $(name_list "$covered"); nodes are: $(name_list "$nodes")$([ "$pinned" = true ] && echo "; the template names nodes by host name, so a new node gets no Pod")" \
  "The control-plane node carries a NoSchedule taint, so a Pod is placed there only if its template tolerates that taint. A DaemonSet does not add that toleration by itself. A Pod that exists but is not Ready does not count either." \
  -- everywhere

crit 1 "same container and labels" \
  "the Pod template does not have the labels app=node-agent and tier=telemetry and a single container agent running busybox:1.37" \
  "The agent is meant to be the same program under another controller. Its name, image and labels are what the rest of the Namespace knows it by." \
  -- same_workload

crit_all_passed || evidence "$(crit_why)"
report "one agent on every node"
