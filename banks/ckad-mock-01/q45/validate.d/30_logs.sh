#!/usr/bin/env bash
# points: 2
# desc: the node's /var/log is visible at /host/log in every agent and mounted read only
# expected: logs.json json
set -uo pipefail
. /banks/_lib/checks.sh

# Lines of "<pod> <node> <uid>" for the ready Pods of the DaemonSet.
ready=$(kubectl -n musca get pods -o json 2>/dev/null | jq -r '.items[]?
  | select(any(.metadata.ownerReferences[]?; .kind == "DaemonSet" and .name == "node-agent"))
  | select(.metadata.deletionTimestamp == null)
  | select(any(.status.conditions[]?; .type == "Ready" and .status == "True"))
  | "\(.metadata.name) \(.spec.nodeName) \(.metadata.uid)"' 2>/dev/null)

# Runs inside the container and writes nothing. $1 is the name the kubelet
# gives this Pod's own log directory, which exists only under the /var/log of
# the node the Pod is on. The mount options come from the kernel: test -w in
# busybox answers yes to root even on a read-only mount.
# shellcheck disable=SC2016  # expanded by the shell in the container
#
# The options are those of the deepest mount that holds /host/log, so a wider
# directory of the node mounted above it counts too.
probe='opts=$(awk "\$2 != \"/\" && index(\"/host/log/\", \$2 \"/\") == 1 && length(\$2) >= n { n = length(\$2); o = \$4 } END { print o }" /proc/mounts)
seen=no
[ -n "$opts" ] && [ -d /host/log/containers ] && [ -d "/host/log/pods/$1" ] && seen=yes
case ",$opts," in *,ro,*) ro=yes ;; *) ro=no ;; esac
echo "$seen $ro"'

seen=''
hidden=''
writable=''
while read -r pod node uid; do
  [ -n "$pod" ] || continue
  out=$(timeout 10 kubectl --request-timeout=8s -n musca exec "$pod" -c agent -- \
    sh -c "$probe" sh "musca_${pod}_${uid}" 2>/dev/null </dev/null)
  read -r vis ro <<< "$out"
  seen="${seen}${node} ${vis:-no} ${ro:-no}
"
  [ "${vis:-no}" = yes ] || hidden="${hidden} ${node}"
  { [ "${vis:-no}" = yes ] && [ "${ro:-no}" = yes ]; } || writable="${writable} ${node}"
done <<< "$ready"

snapshot() {
  jq -n -S --arg seen "$seen" '{
    "/host/log inside the Pod on": ([$seen | split("\n")[] | select(. != "") | split(" ")
      | {key: .[0], value: {"is the /var/log of this node": (.[1] == "yes"),
                            "read only": (.[2] == "yes")}}] | from_entries)
  }' 2>/dev/null
}

evidence() {
  show_pair json logs.json
  show_why "$1"
}

[ -n "$ready" ] || {
  echo "no ready Pod of a DaemonSet node-agent to look inside"
  evidence "The mount is checked inside the running agents, so there has to be at least one Ready Pod of the DaemonSet."
  exit 1
}

visible() { [ -z "$hidden" ]; }
readonly_logs() { [ -z "$writable" ]; }

crit 1 "the node's /var/log is at /host/log" \
  "/host/log is not the node's /var/log in the agent on:${hidden}" \
  "A directory of the node reaches a container through a hostPath volume and a volumeMount that names it. The volume's path is the directory on the node, and mountPath is where the container sees it." \
  -- visible

crit 1 "and it is read only" \
  "the node's /var/log is missing or writable in the agent on:${writable}" \
  "readOnly: true on the volumeMount makes the kernel refuse writes. Without it a process running as root in the container can change or delete the node's logs." \
  -- readonly_logs

crit_all_passed || evidence "$(crit_why)"
report "node logs mounted read only"
